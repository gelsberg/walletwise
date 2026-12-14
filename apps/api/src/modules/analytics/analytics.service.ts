import { BadRequestException, Injectable } from '@nestjs/common';
import { formatINR, money, percent, sum, toMoneyString, ZERO } from '../../common/utils/money';
import {
  addMonths,
  compareYearMonth,
  daysInMonth,
  formatDateOnly,
  monthLabel,
  monthRangeWhere,
  monthsBetween,
  PeriodPreset,
  resolvePeriod,
  todayInZone,
  yearMonthOf,
  YearMonth,
} from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { NetWorthService } from '../net-worth/net-worth.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { PeriodQuery } from './analytics.dto';
import { buildInsights, CategorySpend, nextDueOn, UpcomingPayment } from './dashboard-insights';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portfolio: PortfolioService,
    private readonly goals: SavingsGoalsService,
    private readonly netWorth: NetWorthService,
  ) {}

  async resolve(userId: string, q: PeriodQuery): Promise<{ from: YearMonth; to: YearMonth; today: Date }> {
    const pref = await this.prisma.userPreference.findUnique({ where: { userId }, select: { timezone: true } });
    const today = todayInZone(pref?.timezone);
    const parse = (v?: string) => (v ? { year: Number(v.slice(0, 4)), month: Number(v.slice(5, 7)) } : undefined);
    try {
      const range = resolvePeriod(q.period as PeriodPreset, today, { from: parse(q.from), to: parse(q.to) });
      if (monthsBetween(range.from, range.to).length > 60) throw new Error('Choose a range of at most 60 months');
      return { ...range, today };
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  /** Totals for a period plus a comparison with the equally long period before it. */
  async summary(userId: string, q: PeriodQuery) {
    const { from, to } = await this.resolve(userId, q);
    const length = monthsBetween(from, to).length;
    const [current, previous] = await Promise.all([
      this.portfolio.monthlySeries(userId, from, to),
      this.portfolio.monthlySeries(userId, addMonths(from, -length), addMonths(from, -1)),
    ]);
    const totals = (rows: typeof current) => {
      const income = sum(rows.map((r) => r.income));
      const expenses = sum(rows.map((r) => r.actualExpenses));
      const savings = sum(rows.map((r) => r.actualSavings));
      const investments = sum(rows.map((r) => r.actualInvestments));
      return {
        income,
        expenses,
        savings,
        investments,
        plannedExpenses: sum(rows.map((r) => r.plannedExpenses)),
        leftInAccount: income.minus(expenses).minus(savings).minus(investments),
      };
    };
    const now = totals(current);
    const activeMonths = current.filter((r) => r.incomeRecorded || Number(r.actualExpenses) !== 0).length;
    const before = totals(previous);
    const change = (a: ReturnType<typeof money>, b: ReturnType<typeof money>) =>
      b.isZero() ? null : { amount: toMoneyString(a.minus(b)), percent: percent(a.minus(b), b) };
    return {
      from,
      to,
      label: compareYearMonth(from, to) === 0 ? monthLabel(from) : `${monthLabel(from, true)} – ${monthLabel(to, true)}`,
      months: length,
      totals: {
        income: toMoneyString(now.income),
        expenses: toMoneyString(now.expenses),
        plannedExpenses: toMoneyString(now.plannedExpenses),
        savings: toMoneyString(now.savings),
        investments: toMoneyString(now.investments),
        leftInAccount: toMoneyString(now.leftInAccount),
        savingsRatePercent: percent(now.savings.plus(now.investments), now.income),
        // Average only over months with any recorded activity, so empty months don't dilute it.
        averageMonthlyExpenses: toMoneyString(activeMonths ? now.expenses.dividedBy(activeMonths) : 0),
        monthsWithData: activeMonths,
      },
      comparison: {
        previousLabel: `${monthLabel(addMonths(from, -length), true)} – ${monthLabel(addMonths(from, -1), true)}`,
        income: change(now.income, before.income),
        expenses: change(now.expenses, before.expenses),
        savings: change(now.savings, before.savings),
        investments: change(now.investments, before.investments),
      },
    };
  }

  /** Spending by category over a period (expenses net of refunds), with planned amounts. */
  async categories(userId: string, q: PeriodQuery) {
    const { from, to } = await this.resolve(userId, q);
    return this.categoryBreakdown(userId, from, to);
  }

  async categoryBreakdown(userId: string, from: YearMonth, to: YearMonth) {
    const where = monthRangeWhere(from, to);
    const [grouped, plans, categories] = await Promise.all([
      this.prisma.transaction.groupBy({
        by: ['categoryId', 'type'],
        where: { userId, deletedAt: null, ...where },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.budgetPlan.findMany({
        where: { userId, ...where, approvedVersionId: { not: null } },
        include: { approvedVersion: { include: { allocations: { where: { isSelected: true, kind: 'EXPENSE' } } } } },
      }),
      this.prisma.category.findMany({ where: { OR: [{ userId: null }, { userId }] } }),
    ]);
    const actual = new Map<string, { amount: ReturnType<typeof money>; count: number }>();
    for (const g of grouped) {
      const entry = actual.get(g.categoryId) ?? { amount: ZERO, count: 0 };
      const amount = money(g._sum.amount);
      entry.amount = g.type === 'REFUND' ? entry.amount.minus(amount) : entry.amount.plus(amount);
      entry.count += g._count;
      actual.set(g.categoryId, entry);
    }
    const planned = new Map<string, ReturnType<typeof money>>();
    for (const p of plans) {
      for (const a of p.approvedVersion?.allocations ?? []) planned.set(a.categoryId, (planned.get(a.categoryId) ?? ZERO).plus(a.amount));
    }
    const total = sum([...actual.values()].map((v) => v.amount));
    const items = [...new Set([...actual.keys(), ...planned.keys()])]
      .map((id) => {
        const c = categories.find((x) => x.id === id);
        const a = actual.get(id)?.amount ?? ZERO;
        const p = planned.get(id) ?? ZERO;
        return {
          categoryId: id,
          name: c?.name ?? 'Unknown',
          icon: c?.icon ?? 'circle',
          color: c?.color ?? '#64748b',
          actual: toMoneyString(a),
          planned: toMoneyString(p),
          difference: toMoneyString(p.minus(a)),
          sharePercent: percent(a, total),
          transactionCount: actual.get(id)?.count ?? 0,
        };
      })
      .sort((x, y) => Number(y.actual) - Number(x.actual));
    return { from, to, total: toMoneyString(total), items };
  }

  async trends(userId: string, q: PeriodQuery) {
    const { from, to } = await this.resolve(userId, q);
    // A single month is not a trend: widen to the 6 months ending at `to`.
    const start = compareYearMonth(from, to) === 0 ? addMonths(to, -5) : from;
    return { from: start, to, months: await this.portfolio.monthlySeries(userId, start, to) };
  }

  yearly(userId: string, year: number, basis?: 'CALENDAR' | 'INDIAN_FY') {
    return this.portfolio.annual(userId, year, basis);
  }

  /** Everything the dashboard needs in one round trip. */
  async dashboard(userId: string, year?: number, month?: number) {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId },
      select: { timezone: true, currency: true, dashboardOrder: true, dashboardHidden: true },
    });
    const today = todayInZone(pref?.timezone);
    const ym = year && month ? { year, month } : yearMonthOf(today);
    const [snapshot, trend, goals, recent, categories, counts, guidance, netWorth] = await Promise.all([
      this.portfolio.monthSnapshot(userId, ym.year, ym.month),
      this.portfolio.monthlySeries(userId, addMonths(ym, -5), ym),
      this.goals.list(userId, 'ACTIVE'),
      this.prisma.transaction.findMany({
        where: { userId, deletedAt: null },
        include: { category: true },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 6,
      }),
      this.categoryBreakdown(userId, ym, ym),
      Promise.all([
        this.prisma.salaryRecord.count({ where: { userId } }),
        this.prisma.transaction.count({ where: { userId, deletedAt: null } }),
        this.prisma.budgetPlan.count({ where: { userId } }),
      ]),
      this.guidance(userId, ym, today, pref?.currency ?? 'INR'),
      this.netWorth.summary(userId),
    ]);
    const [salaryCount, transactionCount, budgetCount] = counts;
    const { insightInput, ...extras } = guidance;
    return {
      period: { ...ym, label: monthLabel(ym) },
      isNewUser: salaryCount === 0 && transactionCount === 0 && budgetCount === 0,
      snapshot,
      trend,
      categories: categories.items.filter((c) => Number(c.actual) > 0),
      goals: goals.items.slice(0, 4),
      goalTotals: goals.totals,
      netWorth,
      layout: { order: pref?.dashboardOrder ?? [], hidden: pref?.dashboardHidden ?? [] },
      ...extras,
      insights: buildInsights(
        {
          ...insightInput,
          goals: goals.items
            .filter((g) => g.status === 'ACTIVE')
            .map((g) => ({ id: g.id, name: g.name, progressPercent: g.progressPercent, onTrack: g.onTrack, remaining: Number(g.remainingAmount) })),
          unplanned: snapshot.categories.filter((c) => c.status === 'unplanned').map((c) => ({ categoryId: c.categoryId, name: c.name, actual: Number(c.actual) })),
          hasBudget: snapshot.budget.status === 'APPROVED',
        },
        (v) => formatINR(v, pref?.currency ?? 'INR'),
      ),
      recentTransactions: recent.map((t) => ({
        id: t.id,
        description: t.description,
        amount: toMoneyString(t.amount),
        type: t.type,
        date: t.date.toISOString().slice(0, 10),
        paymentMethod: t.paymentMethod,
        category: { id: t.category.id, name: t.category.name, icon: t.category.icon, color: t.category.color },
      })),
    };
  }

  /**
   * Inputs for dashboard insights (spending per category this month so far and last month up to the
   * same day), payments due in the next 14 days, and — early in a month — a review of last month.
   */
  private async guidance(userId: string, ym: YearMonth, today: Date, currency: string) {
    const current = yearMonthOf(today);
    const isCurrentMonth = compareYearMonth(ym, current) === 0;
    const prev = addMonths(ym, -1);
    const asOfDay = isCurrentMonth ? today.getUTCDate() : daysInMonth(ym.year, ym.month);
    const prevDay = isCurrentMonth ? Math.min(asOfDay, daysInMonth(prev.year, prev.month)) : daysInMonth(prev.year, prev.month);

    const rows = await this.prisma.transaction.findMany({
      where: { userId, deletedAt: null, type: { in: ['EXPENSE', 'REFUND'] }, ...monthRangeWhere(prev, ym) },
      select: { categoryId: true, amount: true, type: true, date: true, year: true, month: true, category: { select: { name: true, kind: true } } },
    });
    const byCategory = new Map<string, CategorySpend>();
    for (const t of rows) {
      if (t.category.kind !== 'EXPENSE') continue;
      const inCurrent = t.year === ym.year && t.month === ym.month;
      const limit = inCurrent ? asOfDay : prevDay;
      if (t.date.getUTCDate() > limit) continue;
      const entry = byCategory.get(t.categoryId) ?? { categoryId: t.categoryId, name: t.category.name, current: 0, previous: 0 };
      const value = Number(t.amount) * (t.type === 'REFUND' ? -1 : 1);
      if (inCurrent) entry.current += value;
      else entry.previous += value;
      byCategory.set(t.categoryId, entry);
    }

    const upcoming: (UpcomingPayment & { amountText: string })[] = [];
    if (isCurrentMonth) {
      const horizon = new Date(today.getTime() + 14 * 86400000);
      const [recurring, commitments] = await Promise.all([
        this.prisma.recurringTransaction.findMany({ where: { userId, active: true, nextDueDate: { lte: horizon } }, orderBy: { nextDueDate: 'asc' } }),
        this.prisma.commitment.findMany({ where: { userId, archivedAt: null, kind: 'FIXED', frequency: 'MONTHLY', dueDay: { not: null }, OR: [{ endDate: null }, { endDate: { gte: today } }] } }),
      ]);
      for (const r of recurring) {
        upcoming.push({ id: r.id, name: r.description, amount: Number(r.amount), dueDate: formatDateOnly(r.nextDueDate), source: 'recurring', amountText: formatINR(r.amount, currency) });
      }
      const names = new Set(upcoming.map((u) => u.name.trim().toLowerCase()));
      for (const c of commitments) {
        const due = nextDueOn(c.dueDay!, today);
        if (due > horizon || names.has(c.name.trim().toLowerCase())) continue;
        upcoming.push({ id: c.id, name: c.name, amount: Number(c.amount), dueDate: formatDateOnly(due), source: 'commitment', amountText: formatINR(c.amount, currency) });
      }
      upcoming.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }

    // In the first week of a month, look back at the one that just ended.
    let lastMonth: null | {
      label: string;
      year: number;
      month: number;
      income: string;
      spent: string;
      planned: string;
      saved: string;
      savingsRatePercent: number;
      healthLabel: string;
      overCategories: string[];
    } = null;
    if (isCurrentMonth && today.getUTCDate() <= 7) {
      const p = await this.portfolio.monthSnapshot(userId, prev.year, prev.month);
      if (p.income.recorded || p.totals.transactionCount > 0) {
        lastMonth = {
          label: monthLabel(prev),
          ...prev,
          income: p.income.total,
          spent: p.totals.actualExpenses,
          planned: p.totals.plannedExpenses,
          saved: toMoneyString(money(p.totals.actualSavings).plus(p.totals.actualInvestments)),
          savingsRatePercent: p.totals.savingsRatePercent,
          healthLabel: p.health.label,
          overCategories: p.categories.filter((c) => c.status === 'over').map((c) => c.name),
        };
      }
    }

    return {
      insightInput: {
        monthLabel: monthLabel(ym),
        previousLabel: monthLabel(prev),
        asOfDay,
        isCurrentMonth,
        categories: [...byCategory.values()],
      },
      upcoming: upcoming.slice(0, 6),
      lastMonth,
    };
  }
}
