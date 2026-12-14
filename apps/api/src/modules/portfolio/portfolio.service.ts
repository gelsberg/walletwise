import { Injectable } from '@nestjs/common';
import { Category } from '@prisma/client';
import { Decimal, money, percent, sum, toMoneyString, ZERO } from '../../common/utils/money';
import {
  daysInMonth,
  financialYearLabel,
  financialYearRange,
  monthLabel,
  monthRangeWhere,
  monthsBetween,
  todayInZone,
  yearMonthOf,
  YearMonth,
} from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { BudgetService } from '../budget/budget.service';
import { SalaryService } from '../salary/salary.service';
import { BudgetHealth, computeBudgetHealth } from './budget-health';

export interface CategoryRow {
  categoryId: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  planned: string;
  actual: string;
  remaining: string;
  percentUsed: number | null;
  status: 'ok' | 'warning' | 'over' | 'unplanned' | 'unused';
  transactionCount: number;
}

export interface SavingsRow {
  key: string;
  label: string;
  goalId: string | null;
  planned: string;
  actual: string;
  remaining: string;
}

/**
 * Reconciliation rules (documented in docs/ARCHITECTURE.md → "Money flows"):
 *  - Expenses come only from Transactions (EXPENSE minus REFUND).
 *  - Savings come only from confirmed GoalContributions (contributions minus withdrawals).
 *  - Investments come only from InvestmentContributions.
 *  - Unspent budget is NEVER counted as savings; it shows up as "left in account".
 *  - Planned figures come only from the APPROVED budget version.
 */
@Injectable()
export class PortfolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salary: SalaryService,
    private readonly budgets: BudgetService,
  ) {}

  async monthSnapshot(userId: string, year: number, month: number) {
    const [income, approved, plan, transactions, contributions, investments, categories, pref] = await Promise.all([
      this.salary.getMonthlyIncome(userId, year, month),
      this.budgets.approvedForMonth(userId, year, month),
      this.prisma.budgetPlan.findUnique({
        where: { userId_year_month: { userId, year, month } },
        include: { versions: { where: { status: 'DRAFT' }, select: { id: true, versionNumber: true } } },
      }),
      this.prisma.transaction.findMany({ where: { userId, year, month, deletedAt: null } }),
      this.prisma.goalContribution.findMany({
        where: { userId, year, month },
        include: { goal: { select: { id: true, name: true, type: true } } },
      }),
      this.prisma.investmentContribution.findMany({ where: { userId, year, month, deletedAt: null } }),
      this.prisma.category.findMany({ where: { OR: [{ userId: null }, { userId }] } }),
      this.prisma.userPreference.findUnique({ where: { userId } }),
    ]);
    const categoryById = new Map<string, Category>(categories.map((c) => [c.id, c]));
    const allocations = (approved?.allocations ?? []).filter((a) => a.isSelected);

    // ── Expenses by category ──
    const actualByCategory = new Map<string, { amount: Decimal; count: number }>();
    for (const t of transactions) {
      const entry = actualByCategory.get(t.categoryId) ?? { amount: ZERO, count: 0 };
      entry.amount = t.type === 'REFUND' ? entry.amount.minus(t.amount) : entry.amount.plus(t.amount);
      entry.count += 1;
      actualByCategory.set(t.categoryId, entry);
    }
    const plannedByCategory = new Map<string, Decimal>();
    for (const a of allocations.filter((x) => x.kind === 'EXPENSE')) {
      plannedByCategory.set(a.categoryId, (plannedByCategory.get(a.categoryId) ?? ZERO).plus(a.amount));
    }
    const threshold = pref?.budgetThresholdPercent ?? 80;
    const categoryRows: CategoryRow[] = [...new Set([...plannedByCategory.keys(), ...actualByCategory.keys()])]
      .map((categoryId) => {
        const c = categoryById.get(categoryId);
        const planned = plannedByCategory.get(categoryId) ?? ZERO;
        const actual = actualByCategory.get(categoryId)?.amount ?? ZERO;
        const used = planned.isZero() ? null : percent(actual, planned);
        let status: CategoryRow['status'] = 'ok';
        if (planned.isZero()) status = actual.greaterThan(0) ? 'unplanned' : 'unused';
        else if (actual.greaterThan(planned)) status = 'over';
        else if ((used ?? 0) >= threshold) status = 'warning';
        else if (actual.isZero()) status = 'unused';
        return {
          categoryId,
          name: c?.name ?? 'Unknown',
          slug: c?.slug ?? 'unknown',
          icon: c?.icon ?? 'circle',
          color: c?.color ?? '#64748b',
          planned: toMoneyString(planned),
          actual: toMoneyString(actual),
          remaining: toMoneyString(planned.minus(actual)),
          percentUsed: used,
          status,
          transactionCount: actualByCategory.get(categoryId)?.count ?? 0,
        };
      })
      .sort((a, b) => (categoryById.get(a.categoryId)?.sortOrder ?? 999) - (categoryById.get(b.categoryId)?.sortOrder ?? 999));

    // ── Savings by goal ──
    const netByGoal = new Map<string, Decimal>();
    const goalInfo = new Map<string, { name: string; type: string }>();
    // Opening balances are money saved before tracking began — never this month's savings.
    for (const c of contributions.filter((x) => x.type !== 'OPENING_BALANCE')) {
      goalInfo.set(c.goalId, { name: c.goal.name, type: c.goal.type });
      const signed = c.type === 'WITHDRAWAL' ? money(c.amount).negated() : money(c.amount);
      netByGoal.set(c.goalId, (netByGoal.get(c.goalId) ?? ZERO).plus(signed));
    }
    const claimed = new Set<string>();
    const savingsRows: SavingsRow[] = [];
    for (const a of allocations.filter((x) => x.kind === 'SAVINGS')) {
      let actual = ZERO;
      if (a.savingsGoalId) {
        actual = netByGoal.get(a.savingsGoalId) ?? ZERO;
        claimed.add(a.savingsGoalId);
      } else if (categoryById.get(a.categoryId)?.slug === 'emergency_fund') {
        for (const [goalId, amount] of netByGoal) {
          if (goalInfo.get(goalId)?.type === 'EMERGENCY_FUND' && !claimed.has(goalId)) {
            actual = actual.plus(amount);
            claimed.add(goalId);
          }
        }
      }
      savingsRows.push({
        key: a.id,
        label: a.label,
        goalId: a.savingsGoalId,
        planned: toMoneyString(a.amount),
        actual: toMoneyString(actual),
        remaining: toMoneyString(money(a.amount).minus(actual)),
      });
    }
    for (const [goalId, amount] of netByGoal) {
      if (claimed.has(goalId)) continue;
      savingsRows.push({
        key: `unplanned:${goalId}`,
        label: goalInfo.get(goalId)?.name ?? 'Savings',
        goalId,
        planned: '0.00',
        actual: toMoneyString(amount),
        remaining: toMoneyString(amount.negated()),
      });
    }

    // ── Totals ──
    const plannedExpenses = sum(allocations.filter((a) => a.kind === 'EXPENSE').map((a) => a.amount));
    const plannedSavings = sum(allocations.filter((a) => a.kind === 'SAVINGS').map((a) => a.amount));
    const plannedInvestments = sum(allocations.filter((a) => a.kind === 'INVESTMENT').map((a) => a.amount));
    const actualExpenses = sum(categoryRows.map((r) => r.actual));
    const actualSavings = sum([...netByGoal.values()]);
    const actualInvestments = sum(investments.map((i) => i.amount));
    const leftInAccount = income.total.minus(actualExpenses).minus(actualSavings).minus(actualInvestments);

    const today = todayInZone(pref?.timezone);
    const elapsed = elapsedFraction({ year, month }, today);
    const health: BudgetHealth = computeBudgetHealth({
      hasApprovedBudget: Boolean(approved),
      income: income.total,
      plannedExpenses,
      actualExpenses,
      plannedSavingsAndInvestments: plannedSavings.plus(plannedInvestments),
      actualSavingsAndInvestments: actualSavings.plus(actualInvestments),
      overspentCategories: categoryRows.filter((r) => r.status === 'over').map((r) => r.name),
      elapsedFraction: elapsed,
    });

    return {
      year,
      month,
      label: monthLabel({ year, month }),
      currency: income.currency,
      elapsedFraction: elapsed,
      income: {
        recorded: income.hasSalaryRecord,
        salaryRecordId: income.salaryRecordId,
        takeHome: toMoneyString(income.takeHome),
        additional: toMoneyString(income.additional),
        total: toMoneyString(income.total),
      },
      budget: {
        status: approved ? 'APPROVED' : plan?.versions.length ? 'DRAFT' : 'NONE',
        planId: plan?.id ?? null,
        approvedVersionId: approved?.id ?? null,
        approvedVersionNumber: approved?.versionNumber ?? null,
        approvedAt: approved?.approvedAt ?? null,
        hasDraft: Boolean(plan?.versions.length),
        totalIncomeAtApproval: approved ? toMoneyString(approved.totalIncome) : null,
        unallocated: approved ? toMoneyString(approved.unallocated) : null,
      },
      totals: {
        plannedTotal: toMoneyString(plannedExpenses.plus(plannedSavings).plus(plannedInvestments)),
        plannedExpenses: toMoneyString(plannedExpenses),
        actualExpenses: toMoneyString(actualExpenses),
        remainingExpenseBudget: toMoneyString(plannedExpenses.minus(actualExpenses)),
        plannedSavings: toMoneyString(plannedSavings),
        actualSavings: toMoneyString(actualSavings),
        plannedInvestments: toMoneyString(plannedInvestments),
        actualInvestments: toMoneyString(actualInvestments),
        leftInAccount: toMoneyString(leftInAccount),
        savingsRatePercent: percent(actualSavings.plus(actualInvestments), income.total),
        transactionCount: transactions.length,
      },
      categories: categoryRows,
      savings: savingsRows,
      investments: investments.map((i) => ({ id: i.id, name: i.name, instrument: i.instrument, amount: toMoneyString(i.amount) })),
      health,
    };
  }

  /** One row per month for a calendar year or Indian financial year. */
  async annual(userId: string, year: number, basis: 'CALENDAR' | 'INDIAN_FY' = 'CALENDAR') {
    const range = basis === 'INDIAN_FY' ? financialYearRange(year) : { from: { year, month: 1 }, to: { year, month: 12 } };
    const rows = await this.monthlySeries(userId, range.from, range.to);
    const totals = {
      income: toMoneyString(sum(rows.map((r) => r.income))),
      plannedExpenses: toMoneyString(sum(rows.map((r) => r.plannedExpenses))),
      actualExpenses: toMoneyString(sum(rows.map((r) => r.actualExpenses))),
      plannedSavings: toMoneyString(sum(rows.map((r) => r.plannedSavings))),
      actualSavings: toMoneyString(sum(rows.map((r) => r.actualSavings))),
      plannedInvestments: toMoneyString(sum(rows.map((r) => r.plannedInvestments))),
      actualInvestments: toMoneyString(sum(rows.map((r) => r.actualInvestments))),
      leftInAccount: toMoneyString(sum(rows.map((r) => r.leftInAccount))),
    };
    return {
      year,
      basis,
      label: basis === 'INDIAN_FY' ? financialYearLabel(year) : String(year),
      months: rows,
      totals: { ...totals, savingsRatePercent: percent(money(totals.actualSavings).plus(totals.actualInvestments), totals.income) },
      monthsWithBudget: rows.filter((r) => r.budgetStatus === 'APPROVED').length,
    };
  }

  /** Efficient month-by-month aggregates (a handful of grouped queries, not one per month). */
  async monthlySeries(userId: string, from: YearMonth, to: YearMonth) {
    const where = monthRangeWhere(from, to);
    const [income, plans, expenses, contributions, investments] = await Promise.all([
      this.salary.incomeByMonth(userId, from, to),
      this.prisma.budgetPlan.findMany({
        where: { userId, ...where },
        include: { approvedVersion: { include: { allocations: { where: { isSelected: true } } } } },
      }),
      this.prisma.transaction.groupBy({
        by: ['year', 'month', 'type'],
        where: { userId, deletedAt: null, ...where },
        _sum: { amount: true },
      }),
      this.prisma.goalContribution.groupBy({ by: ['year', 'month', 'type'], where: { userId, ...where }, _sum: { amount: true } }),
      this.prisma.investmentContribution.groupBy({
        by: ['year', 'month'],
        where: { userId, deletedAt: null, ...where },
        _sum: { amount: true },
      }),
    ]);
    const key = (y: number, m: number) => `${y}-${m}`;
    const planByKey = new Map(plans.map((p) => [key(p.year, p.month), p]));
    return monthsBetween(from, to).map((ym) => {
      const k = key(ym.year, ym.month);
      const plan = planByKey.get(k);
      const allocations = plan?.approvedVersion?.allocations ?? [];
      const of = (kind: string) => sum(allocations.filter((a) => a.kind === kind).map((a) => a.amount));
      const exp = (type: string) => money(expenses.find((e) => key(e.year, e.month) === k && e.type === type)?._sum.amount);
      const con = (type: string) => money(contributions.find((c) => key(c.year, c.month) === k && c.type === type)?._sum.amount);
      const inc = income.get(k) ?? ZERO;
      const actualExpenses = exp('EXPENSE').minus(exp('REFUND'));
      const actualSavings = con('CONTRIBUTION').minus(con('WITHDRAWAL'));
      const actualInvestments = money(investments.find((i) => key(i.year, i.month) === k)?._sum.amount);
      return {
        year: ym.year,
        month: ym.month,
        label: monthLabel(ym, true),
        incomeRecorded: income.has(k),
        income: toMoneyString(inc),
        budgetStatus: plan?.approvedVersion ? 'APPROVED' : plan ? 'DRAFT' : 'NONE',
        plannedExpenses: toMoneyString(of('EXPENSE')),
        actualExpenses: toMoneyString(actualExpenses),
        plannedSavings: toMoneyString(of('SAVINGS')),
        actualSavings: toMoneyString(actualSavings),
        plannedInvestments: toMoneyString(of('INVESTMENT')),
        actualInvestments: toMoneyString(actualInvestments),
        leftInAccount: toMoneyString(inc.minus(actualExpenses).minus(actualSavings).minus(actualInvestments)),
      };
    });
  }
}

export function elapsedFraction(ym: YearMonth, today: Date): number {
  const current = yearMonthOf(today);
  const diff = ym.year * 12 + ym.month - (current.year * 12 + current.month);
  if (diff < 0) return 1;
  if (diff > 0) return 0;
  return Number((today.getUTCDate() / daysInMonth(ym.year, ym.month)).toFixed(3));
}
