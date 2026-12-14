import { BadRequestException, Injectable } from '@nestjs/common';
import { money, percent, sum, toMoneyString, ZERO } from '../../common/utils/money';
import {
  addMonths,
  compareYearMonth,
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
import { PortfolioService } from '../portfolio/portfolio.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { PeriodQuery } from './analytics.dto';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portfolio: PortfolioService,
    private readonly goals: SavingsGoalsService,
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
    const pref = await this.prisma.userPreference.findUnique({ where: { userId }, select: { timezone: true } });
    const today = todayInZone(pref?.timezone);
    const ym = year && month ? { year, month } : yearMonthOf(today);
    const [snapshot, trend, goals, recent, categories, counts] = await Promise.all([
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
    ]);
    const [salaryCount, transactionCount, budgetCount] = counts;
    return {
      period: { ...ym, label: monthLabel(ym) },
      isNewUser: salaryCount === 0 && transactionCount === 0 && budgetCount === 0,
      snapshot,
      trend,
      categories: categories.items.filter((c) => Number(c.actual) > 0),
      goals: goals.items.slice(0, 4),
      goalTotals: goals.totals,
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
}
