import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationSeverity, NotificationType, Prisma, UserPreference } from '@prisma/client';
import { AppConfig } from '../../config/app-config.service';
import { formatINR } from '../../common/utils/money';
import { addMonths, daysInMonth, formatDateOnly, monthLabel, todayInZone, yearMonthOf } from '../../common/utils/period';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { computeGoalProgress } from '../savings-goals/goal-progress';

interface NewNotification {
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  body: string;
  link?: string;
  dedupeKey: string;
}

/**
 * In-app notifications. Every alert has a dedupe key, so evaluation is idempotent and can run
 * after each write, on page load and from the daily scheduler without spamming the user.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly portfolio: PortfolioService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  async list(userId: string, unreadOnly = false, limit = 50) {
    await this.evaluateReminders(userId).catch((e: Error) => this.logger.warn(`Reminder evaluation failed: ${e.message}`));
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take: Math.min(limit, 100),
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unreadCount: unread };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  async remove(userId: string, id: string) {
    await this.prisma.notification.deleteMany({ where: { id, userId } });
  }

  // ───────────────────────── evaluators ─────────────────────────

  /** Category threshold and overspending alerts for one month. */
  async evaluateBudgetAlerts(userId: string, year: number, month: number): Promise<void> {
    const pref = await this.preferences(userId);
    if (!pref.notifyBudgetThreshold && !pref.notifyOverspending) return;
    const snapshot = await this.portfolio.monthSnapshot(userId, year, month);
    if (snapshot.budget.status !== 'APPROVED') return;
    const period = `${year}-${month}`;
    const label = monthLabel({ year, month });
    const items: NewNotification[] = [];
    const money = (v: string | number) => formatINR(v, pref.currency);
    const levels = [...(pref.budgetAlertLevels?.length ? pref.budgetAlertLevels : [pref.budgetThresholdPercent])].sort((a, b) => a - b);
    const today = todayInZone(pref.timezone);
    const current = yearMonthOf(today);
    const daysLeft = current.year === year && current.month === month ? daysInMonth(year, month) - today.getUTCDate() + 1 : 0;
    // Where an overspend could be covered from: flexible categories with money left, most first.
    const flexibleWithRoom = snapshot.categories
      .filter((c) => ['other', 'shopping', 'entertainment', 'dining'].includes(c.slug) && Number(c.remaining) > 0)
      .sort((a, b) => Number(b.remaining) - Number(a.remaining));
    for (const row of snapshot.categories) {
      if (row.status === 'over' && pref.notifyOverspending) {
        const cover = flexibleWithRoom.find((c) => c.categoryId !== row.categoryId);
        items.push({
          type: 'OVERSPENDING',
          severity: 'CRITICAL',
          title: `${row.name} is over budget`,
          body:
            `You've spent ${money(row.actual)} on ${row.name} in ${label}, ${money(Math.abs(Number(row.remaining)))} more than planned.` +
            (cover ? ` You could cover it from ${cover.name}, which has ${money(cover.remaining)} left.` : ' Easing off optional spending for the rest of the month will balance it out.'),
          link: `/budget?year=${year}&month=${month}`,
          dedupeKey: `over:${period}:${row.categoryId}`,
        });
        continue;
      }
      if (!pref.notifyBudgetThreshold || row.percentUsed === null || Number(row.planned) <= 0) continue;
      // Only the highest level reached alerts, once per level per month.
      const level = [...levels].reverse().find((l) => row.percentUsed! >= l);
      if (!level) continue;
      const perDay = daysLeft > 0 ? Math.floor(Number(row.remaining) / daysLeft / 10) * 10 : 0;
      items.push({
        type: 'BUDGET_THRESHOLD',
        severity: level >= 90 ? 'WARNING' : 'INFO',
        title: `${level}% of your ${row.name} budget used`,
        body:
          `${money(row.remaining)} left of ${money(row.planned)} for ${label}.` +
          (perDay > 0 ? ` That's about ${money(perDay)} a day for the next ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}.` : ''),
        link: `/budget?year=${year}&month=${month}`,
        dedupeKey: `threshold:${period}:${row.categoryId}:${level}`,
      });
    }
    if (pref.notifyOverspending && Number(snapshot.totals.remainingExpenseBudget) < 0) {
      items.push({
        type: 'OVERSPENDING',
        severity: 'CRITICAL',
        title: `Spending is over budget for ${label}`,
        body: `Expenses of ${money(snapshot.totals.actualExpenses)} are above your planned ${money(snapshot.totals.plannedExpenses)}. Your budget planner shows where it went and what's still flexible.`,
        link: `/budget?year=${year}&month=${month}`,
        dedupeKey: `over-total:${period}`,
      });
    }
    await this.createMany(userId, pref, items);
  }

  /** Goal, recurring, month-end and missing-budget reminders for "today". */
  async evaluateReminders(userId: string, now = new Date()): Promise<void> {
    const pref = await this.preferences(userId);
    const today = todayInZone(pref.timezone, now);
    const { year, month } = yearMonthOf(today);
    const day = today.getUTCDate();
    const dim = daysInMonth(year, month);
    const period = `${year}-${month}`;
    const items: NewNotification[] = [];

    if (pref.notifyMissingBudget) {
      const [salary, plan] = await Promise.all([
        this.prisma.salaryRecord.findUnique({ where: { userId_year_month: { userId, year, month } } }),
        this.prisma.budgetPlan.findUnique({ where: { userId_year_month: { userId, year, month } } }),
      ]);
      if (!salary && day >= 3) {
        items.push({
          type: 'MISSING_BUDGET',
          severity: 'INFO',
          title: `Add your ${monthLabel({ year, month })} salary`,
          body: 'Record this month’s income so Walletwise can plan your budget.',
          link: '/salary',
          dedupeKey: `missing-salary:${period}`,
        });
      } else if (salary && !plan?.approvedVersionId && day >= 3) {
        items.push({
          type: 'MISSING_BUDGET',
          severity: 'WARNING',
          title: `No approved budget for ${monthLabel({ year, month })}`,
          body: 'Generate and approve a budget to start tracking planned versus actual spending.',
          link: '/budget',
          dedupeKey: `missing-budget:${period}`,
        });
      }
    }

    if (pref.notifyGoalReminders && day >= 20) {
      const goals = await this.prisma.savingsGoal.findMany({
        where: { userId, status: 'ACTIVE' },
        include: { contributions: true },
      });
      for (const goal of goals) {
        const progress = computeGoalProgress({
          targetAmount: goal.targetAmount,
          monthlyTarget: goal.monthlyTarget,
          targetDate: goal.targetDate,
          contributions: goal.contributions,
          today,
        });
        const thisMonth = goal.contributions.some((c) => c.type === 'CONTRIBUTION' && c.year === year && c.month === month);
        if (!progress.targetReached && progress.monthlyContributionTarget && !thisMonth) {
          items.push({
            type: 'GOAL_REMINDER',
            severity: 'INFO',
            title: `Contribute to “${goal.name}”`,
            body: `You planned ${formatINR(progress.monthlyContributionTarget)} this month and haven't recorded a contribution yet.`,
            link: `/goals/${goal.id}`,
            dedupeKey: `goal:${period}:${goal.id}`,
          });
        }
      }
    }

    if (pref.notifyRecurringDue) {
      const soon = new Date(today);
      soon.setUTCDate(soon.getUTCDate() + 2);
      const due = await this.prisma.recurringTransaction.findMany({
        where: { userId, active: true, nextDueDate: { lte: soon } },
      });
      for (const r of due) {
        const overdue = r.nextDueDate < today;
        items.push({
          type: 'RECURRING_DUE',
          severity: overdue ? 'WARNING' : 'INFO',
          title: `${r.description} ${overdue ? 'was due' : 'is due'} on ${new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(r.nextDueDate)}`,
          body: `${formatINR(r.amount)} — tap “Log payment” on the Expenses page once it’s paid.`,
          link: '/transactions',
          dedupeKey: `recurring:${r.id}:${formatDateOnly(r.nextDueDate)}`,
        });
      }
    }

    if (pref.notifyMonthEndReview) {
      if (day >= dim - 1) {
        items.push({
          type: 'MONTH_END_REVIEW',
          severity: 'INFO',
          title: `Review ${monthLabel({ year, month })}`,
          body: 'The month is ending. Review planned versus actual spending and plan next month.',
          link: `/reports?year=${year}&month=${month}`,
          dedupeKey: `month-end:${period}`,
        });
      } else if (day <= 5) {
        const prev = addMonths({ year, month }, -1);
        const hadBudget = await this.prisma.budgetPlan.findFirst({
          where: { userId, year: prev.year, month: prev.month, approvedVersionId: { not: null } },
        });
        if (hadBudget) {
          items.push({
            type: 'MONTH_END_REVIEW',
            severity: 'INFO',
            title: `Your ${monthLabel(prev)} report is ready`,
            body: 'See how last month went against your plan before setting this month’s budget.',
            link: `/reports?year=${prev.year}&month=${prev.month}`,
            dedupeKey: `month-review:${prev.year}-${prev.month}`,
          });
        }
      }
    }
    await this.createMany(userId, pref, items);
  }

  /** Daily at 09:00 IST: reminders for every user (needed for email delivery). */
  @Cron('0 30 3 * * *', { name: 'daily-reminders', timeZone: 'UTC' })
  async runDailyReminders(): Promise<void> {
    if (this.config.get('NODE_ENV') === 'test') return;
    let cursor: string | undefined;
    let processed = 0;
    for (;;) {
      const users = await this.prisma.user.findMany({
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 200,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (!users.length) break;
      for (const u of users) {
        await this.evaluateReminders(u.id).catch((e: Error) => this.logger.warn(`Reminders failed for a user: ${e.message}`));
      }
      processed += users.length;
      cursor = users[users.length - 1].id;
    }
    await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    this.logger.log(`Daily reminders evaluated for ${processed} users`);
  }

  // ───────────────────────── helpers ─────────────────────────

  private async createMany(userId: string, pref: UserPreference, items: NewNotification[]): Promise<void> {
    if (!items.length) return;
    const existing = new Set(
      (
        await this.prisma.notification.findMany({
          where: { userId, dedupeKey: { in: items.map((i) => i.dedupeKey) } },
          select: { dedupeKey: true },
        })
      ).map((n) => n.dedupeKey),
    );
    const fresh = items.filter((i) => !existing.has(i.dedupeKey));
    if (!fresh.length) return;
    await this.prisma.notification.createMany({
      data: fresh.map((i) => ({ ...i, userId })) as Prisma.NotificationCreateManyInput[],
      skipDuplicates: true,
    });
    if (pref.emailNotifications && this.mail.isConfigured) {
      const important = fresh.filter((i) => i.severity !== 'INFO');
      if (important.length) {
        const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
        if (user) {
          await this.mail.send({
            to: user.email,
            subject: important.length === 1 ? `Walletwise: ${important[0].title}` : `Walletwise: ${important.length} budget alerts`,
            text: `${important.map((i) => `• ${i.title}\n  ${i.body}`).join('\n\n')}\n\nOpen Walletwise: ${this.config.get('WEB_APP_URL')}/notifications\n\nYou can turn these emails off in Settings › Notifications.`,
          });
        }
      }
    }
  }

  private async preferences(userId: string): Promise<UserPreference> {
    return this.prisma.userPreference.upsert({ where: { userId }, create: { userId }, update: {} });
  }
}
