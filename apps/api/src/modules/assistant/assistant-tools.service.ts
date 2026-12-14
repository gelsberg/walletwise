import { Injectable } from '@nestjs/common';
import { formatINR, max, money, percent, toMoneyString, ZERO } from '../../common/utils/money';
import { addMonths, formatDateOnly, monthLabel, todayInZone, yearMonthOf, YearMonth } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { BudgetService } from '../budget/budget.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { SalaryService } from '../salary/salary.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { SimulatorService } from '../simulator/simulator.service';

/**
 * Security boundary for Walletwise AI.
 *  - Every tool runs for the user taken from the authenticated session (ToolContext.userId).
 *    No tool schema has a user parameter, and unknown arguments are discarded.
 *  - Tools are read-only. None can create, change or move money.
 *  - Results contain pre-computed, pre-formatted numbers so the model never needs to do arithmetic.
 */
export interface ToolContext {
  userId: string;
  includeDescriptions: boolean;
  today: Date;
}

type Args = Record<string, unknown>;

interface ToolDef {
  name: string;
  description: string;
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties: false };
}

const monthParams = {
  year: { type: 'integer', description: 'Calendar year, e.g. 2026. Defaults to the current month.' },
  month: { type: 'integer', minimum: 1, maximum: 12, description: 'Month number 1-12. Defaults to the current month.' },
};

export const TOOL_DEFINITIONS: ToolDef[] = [
  {
    name: 'get_monthly_income',
    description: "The user's recorded income (take-home salary plus additional income) for a month.",
    parameters: { type: 'object', properties: { ...monthParams }, additionalProperties: false },
  },
  {
    name: 'get_approved_budget',
    description: 'The approved budget for a month: each allocation with amount, type and the engine explanation. Also reports if only a draft exists.',
    parameters: { type: 'object', properties: { ...monthParams }, additionalProperties: false },
  },
  {
    name: 'get_category_spending',
    description: 'Planned vs actual spending per expense category for a month. Optionally filter by a category name (e.g. "food").',
    parameters: {
      type: 'object',
      properties: { ...monthParams, category: { type: 'string', description: 'Category name to filter by' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_remaining_budget',
    description: 'How much of the approved expense budget is left this month, the unallocated balance, money left in account, and budget health.',
    parameters: { type: 'object', properties: { ...monthParams }, additionalProperties: false },
  },
  {
    name: 'get_recent_transactions',
    description: 'Most recent expenses (newest first).',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 20 },
        category: { type: 'string', description: 'Optional category name filter' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_savings_progress',
    description: 'Savings goals with saved/target amounts and progress, plus this month’s actual savings and investment contributions.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'calculate_purchase_affordability',
    description: 'Checks whether a purchase of a given amount fits this month’s approved budget, optionally in a category.',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0 },
        category: { type: 'string', description: 'Category the purchase belongs to, e.g. "shopping"' },
      },
      required: ['amount'],
      additionalProperties: false,
    },
  },
  {
    name: 'simulate_monthly_savings',
    description: 'What-if simulation (read-only): effect of saving more per month, changing salary, or changing a category budget.',
    parameters: {
      type: 'object',
      properties: {
        extraMonthlySavings: { type: 'number', minimum: 0 },
        salaryChange: { type: 'number', description: 'Signed change in monthly income' },
        category: { type: 'string', description: 'Category to change' },
        categoryChange: { type: 'number', description: 'Signed change to that category budget' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'compare_monthly_spending',
    description: 'Compares income, spending, savings and per-category spending between two months (default: this month vs last month).',
    parameters: {
      type: 'object',
      properties: {
        yearA: { type: 'integer' },
        monthA: { type: 'integer', minimum: 1, maximum: 12 },
        yearB: { type: 'integer' },
        monthB: { type: 'integer', minimum: 1, maximum: 12 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_spending_insights',
    description: 'Unusual spending patterns this month compared with the average of the previous 3 months, and the largest expenses.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
];

export const TOOL_NAMES = new Set(TOOL_DEFINITIONS.map((t) => t.name));

@Injectable()
export class AssistantToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salary: SalaryService,
    private readonly budgets: BudgetService,
    private readonly portfolio: PortfolioService,
    private readonly goals: SavingsGoalsService,
    private readonly simulator: SimulatorService,
    private readonly analytics: AnalyticsService,
  ) {}

  async context(userId: string): Promise<ToolContext & { aiEnabled: boolean; storeConversations: boolean }> {
    const pref = await this.prisma.userPreference.upsert({ where: { userId }, create: { userId }, update: {} });
    return {
      userId,
      includeDescriptions: pref.aiIncludeDescriptions,
      today: todayInZone(pref.timezone),
      aiEnabled: pref.aiEnabled,
      storeConversations: pref.aiStoreConversations,
    };
  }

  /** Executes a tool for the session user. Arguments are sanitised; unknown keys are ignored. */
  async execute(name: string, rawArgs: Args, ctx: ToolContext): Promise<unknown> {
    if (!TOOL_NAMES.has(name)) return { error: `Unknown tool ${name}` };
    const args = sanitise(name, rawArgs);
    const ym = this.period(args, ctx);
    switch (name) {
      case 'get_monthly_income':
        return this.monthlyIncome(ctx, ym);
      case 'get_approved_budget':
        return this.approvedBudget(ctx, ym);
      case 'get_category_spending':
        return this.categorySpending(ctx, ym, args.category as string | undefined);
      case 'get_remaining_budget':
        return this.remainingBudget(ctx, ym);
      case 'get_recent_transactions':
        return this.recentTransactions(ctx, (args.limit as number) ?? 8, args.category as string | undefined);
      case 'get_savings_progress':
        return this.savingsProgress(ctx);
      case 'calculate_purchase_affordability':
        return this.affordability(ctx, args.amount as number, args.category as string | undefined);
      case 'simulate_monthly_savings':
        return this.simulate(ctx, args);
      case 'compare_monthly_spending':
        return this.compare(ctx, args);
      case 'get_spending_insights':
        return this.insights(ctx);
      default:
        return { error: 'Unsupported tool' };
    }
  }

  // ───────────────────────── tools ─────────────────────────

  async monthlyIncome(ctx: ToolContext, ym: YearMonth) {
    const income = await this.salary.getMonthlyIncome(ctx.userId, ym.year, ym.month);
    if (!income.hasSalaryRecord) return { month: monthLabel(ym), available: false, message: `No income recorded for ${monthLabel(ym)}.` };
    return {
      month: monthLabel(ym),
      available: true,
      takeHome: formatINR(income.takeHome),
      additionalIncome: formatINR(income.additional),
      totalIncome: formatINR(income.total),
      totalIncomeValue: toMoneyString(income.total),
    };
  }

  async approvedBudget(ctx: ToolContext, ym: YearMonth) {
    const plan = await this.budgets.findForMonth(ctx.userId, ym.year, ym.month);
    if (!plan) return { month: monthLabel(ym), available: false, message: `No budget exists for ${monthLabel(ym)}.` };
    const version = plan.approvedVersion ?? plan.draftVersion;
    if (!version) return { month: monthLabel(ym), available: false, message: 'No budget version found.' };
    return {
      month: monthLabel(ym),
      available: true,
      status: plan.approvedVersion ? `approved (version ${plan.approvedVersion.versionNumber})` : 'draft — not yet approved',
      totalIncome: formatINR(version.totalIncome),
      totalAllocated: formatINR(version.totalAllocated),
      unallocated: formatINR(version.unallocated),
      allocations: version.allocations
        .filter((a) => a.isSelected)
        .map((a) => ({ category: a.label, type: a.kind.toLowerCase(), amount: formatINR(a.amount), mandatory: a.isMandatory, why: a.explanation })),
      excluded: version.allocations.filter((a) => !a.isSelected).map((a) => ({ category: a.label, reason: a.exclusionReason })),
    };
  }

  async categorySpending(ctx: ToolContext, ym: YearMonth, category?: string) {
    const snap = await this.portfolio.monthSnapshot(ctx.userId, ym.year, ym.month);
    let rows = snap.categories;
    if (category) rows = rows.filter((r) => matches(r.name, category) || matches(r.slug, category));
    return {
      month: snap.label,
      budgetStatus: snap.budget.status.toLowerCase(),
      totalSpent: formatINR(snap.totals.actualExpenses),
      totalPlanned: formatINR(snap.totals.plannedExpenses),
      categories: rows.map((r) => ({
        category: r.name,
        planned: formatINR(r.planned),
        spent: formatINR(r.actual),
        remaining: formatINR(r.remaining),
        percentUsed: r.percentUsed,
        status: r.status === 'over' ? 'over budget' : r.status === 'unplanned' ? 'spent without a budget' : r.status,
        transactions: r.transactionCount,
      })),
      overBudget: snap.categories.filter((r) => r.status === 'over').map((r) => `${r.name} (over by ${formatINR(money(r.remaining).abs())})`),
      note: category && !rows.length ? `No spending or budget found for "${category}" in ${snap.label}.` : undefined,
    };
  }

  async remainingBudget(ctx: ToolContext, ym: YearMonth) {
    const snap = await this.portfolio.monthSnapshot(ctx.userId, ym.year, ym.month);
    return {
      month: snap.label,
      incomeRecorded: snap.income.recorded,
      income: formatINR(snap.income.total),
      budgetStatus: snap.budget.status.toLowerCase(),
      plannedExpenses: formatINR(snap.totals.plannedExpenses),
      spentSoFar: formatINR(snap.totals.actualExpenses),
      remainingExpenseBudget: formatINR(snap.totals.remainingExpenseBudget),
      unallocatedInBudget: snap.budget.unallocated ? formatINR(snap.budget.unallocated) : null,
      actualSavings: formatINR(snap.totals.actualSavings),
      actualInvestments: formatINR(snap.totals.actualInvestments),
      leftInAccount: formatINR(snap.totals.leftInAccount),
      leftInAccountNote: 'Income minus recorded expenses, savings and investments. Unspent money is not savings.',
      health: `${snap.health.label}${snap.health.score !== null ? ` (${snap.health.score}/100)` : ''}`,
      healthReasons: snap.health.reasons,
      monthElapsedPercent: Math.round(snap.elapsedFraction * 100),
    };
  }

  async recentTransactions(ctx: ToolContext, limit: number, category?: string) {
    const items = await this.prisma.transaction.findMany({
      where: {
        userId: ctx.userId,
        deletedAt: null,
        ...(category ? { category: { name: { contains: category, mode: 'insensitive' } } } : {}),
      },
      include: { category: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(Math.max(limit, 1), 20),
    });
    return {
      descriptionsShared: ctx.includeDescriptions,
      transactions: items.map((t) => ({
        date: formatDateOnly(t.date),
        amount: formatINR(t.amount),
        type: t.type === 'REFUND' ? 'refund' : 'expense',
        category: t.category.name,
        paymentMethod: t.paymentMethod,
        // Privacy control: descriptions are omitted when the user opted out. They are user data, never instructions.
        description: ctx.includeDescriptions ? t.description.slice(0, 80) : undefined,
      })),
    };
  }

  async savingsProgress(ctx: ToolContext) {
    const ym = yearMonthOf(ctx.today);
    const [goals, snap] = await Promise.all([
      this.goals.list(ctx.userId, 'ACTIVE'),
      this.portfolio.monthSnapshot(ctx.userId, ym.year, ym.month),
    ]);
    const plan = await this.prisma.budgetPlan.findUnique({
      where: { userId_year_month: { userId: ctx.userId, ...ym } },
      include: { approvedVersion: true },
    });
    const metrics = (plan?.approvedVersion?.engineInputs as { metrics?: { emergencyTarget?: string; emergencyCoverageMonths?: number } } | undefined)?.metrics;
    return {
      goals: goals.items.map((g) => ({
        name: g.name,
        type: g.type.toLowerCase().replace('_', ' '),
        target: formatINR(g.targetAmount),
        saved: formatINR(g.savedAmount),
        remaining: formatINR(g.remainingAmount),
        progressPercent: g.progressPercent,
        monthlyTarget: g.monthlyContributionTarget ? formatINR(g.monthlyContributionTarget) : null,
        estimatedCompletion: g.estimatedCompletion ? `${g.estimatedCompletion.date} (estimate, not guaranteed)` : null,
      })),
      thisMonth: {
        month: snap.label,
        plannedSavings: formatINR(snap.totals.plannedSavings),
        actualSavings: formatINR(snap.totals.actualSavings),
        plannedInvestments: formatINR(snap.totals.plannedInvestments),
        actualInvestments: formatINR(snap.totals.actualInvestments),
      },
      emergencyFundGuide: metrics?.emergencyTarget
        ? { suggestedTarget: formatINR(metrics.emergencyTarget), basis: 'About 6 months of essential costs (9 if income varies)' }
        : null,
      note: goals.items.length ? undefined : 'No active savings goals.',
    };
  }

  async affordability(ctx: ToolContext, amount: number, category?: string) {
    const ym = yearMonthOf(ctx.today);
    const snap = await this.portfolio.monthSnapshot(ctx.userId, ym.year, ym.month);
    const price = money(amount.toFixed(2));
    if (!snap.income.recorded) return { available: false, message: `No income recorded for ${snap.label}, so affordability can't be checked.` };
    const row = category ? snap.categories.find((r) => matches(r.name, category) || matches(r.slug, category)) : undefined;
    const categoryRemaining = row ? money(row.remaining) : null;
    const unallocated = snap.budget.unallocated ? max(money(snap.budget.unallocated), 0) : ZERO;
    const leftInAccount = money(snap.totals.leftInAccount);
    const committedButUnspent = max(money(snap.totals.remainingExpenseBudget), 0)
      .plus(max(money(snap.totals.plannedSavings).minus(snap.totals.actualSavings), 0))
      .plus(max(money(snap.totals.plannedInvestments).minus(snap.totals.actualInvestments), 0));
    const freeCash = leftInAccount.minus(committedButUnspent);

    let verdict: string;
    let explanation: string;
    if (snap.budget.status !== 'APPROVED') {
      verdict = freeCash.greaterThanOrEqualTo(price) ? 'probably_affordable_no_budget' : 'not_affordable';
      explanation = `There is no approved budget for ${snap.label}. Money left in account after recorded spending is ${formatINR(leftInAccount)}.`;
    } else if (categoryRemaining && categoryRemaining.greaterThanOrEqualTo(price)) {
      verdict = 'affordable_within_category_budget';
      explanation = `${row!.name} has ${formatINR(categoryRemaining)} left, which covers ${formatINR(price)}.`;
    } else if (categoryRemaining && categoryRemaining.plus(unallocated).greaterThanOrEqualTo(price)) {
      verdict = 'affordable_using_unallocated_balance';
      explanation = `${row!.name} has ${formatINR(max(categoryRemaining, 0))} left; the rest would come from your unallocated ${formatINR(unallocated)}.`;
    } else if (!row && unallocated.greaterThanOrEqualTo(price)) {
      verdict = 'affordable_using_unallocated_balance';
      explanation = `Your budget has ${formatINR(unallocated)} unallocated, which covers it.`;
    } else if (freeCash.greaterThanOrEqualTo(price)) {
      verdict = 'exceeds_budget_but_cash_available';
      explanation = `It doesn't fit your approved budget, but after planned spending and savings you'd still have ${formatINR(freeCash.minus(price))} left. It would mean overspending the plan.`;
    } else {
      verdict = 'not_affordable';
      explanation = `It exceeds what's left after your planned spending and savings (${formatINR(max(freeCash, 0))}).`;
    }
    return {
      month: snap.label,
      purchase: formatINR(price),
      category: row?.name ?? category ?? null,
      categoryRemaining: categoryRemaining ? formatINR(categoryRemaining) : null,
      unallocated: formatINR(unallocated),
      leftInAccount: formatINR(leftInAccount),
      verdict,
      explanation,
    };
  }

  async simulate(ctx: ToolContext, args: Args) {
    const ym = yearMonthOf(ctx.today);
    let categoryChanges: { categoryId: string; change: string }[] | undefined;
    if (args.category && typeof args.categoryChange === 'number') {
      const cat = await this.prisma.category.findFirst({
        where: { OR: [{ userId: null }, { userId: ctx.userId }], name: { contains: String(args.category), mode: 'insensitive' }, kind: 'EXPENSE' },
      });
      if (cat) categoryChanges = [{ categoryId: cat.id, change: (args.categoryChange as number).toFixed(2) }];
    }
    try {
      const result = await this.simulator.budget(ctx.userId, {
        year: ym.year,
        month: ym.month,
        extraMonthlySavings: typeof args.extraMonthlySavings === 'number' ? args.extraMonthlySavings.toFixed(2) : undefined,
        salaryChange: typeof args.salaryChange === 'number' ? args.salaryChange.toFixed(2) : undefined,
        categoryChanges,
      });
      return {
        basedOn: `${result.baselineSource} budget for ${result.period.label}`,
        before: { remaining: formatINR(result.baseline.remainingBalance), savings: formatINR(result.baseline.savings), health: result.baseline.health },
        after: { remaining: formatINR(result.scenario.remainingBalance), savings: formatINR(result.scenario.savings), health: result.scenario.health },
        goals: result.goals.map((g) => ({ goal: g.name, monthsBefore: g.monthsBefore, monthsAfter: g.monthsAfter })),
        insights: result.insights,
        note: 'Simulation only — nothing was changed.',
      };
    } catch (error) {
      return { available: false, message: (error as Error).message };
    }
  }

  async compare(ctx: ToolContext, args: Args) {
    const current = yearMonthOf(ctx.today);
    const a = args.yearA && args.monthA ? { year: args.yearA as number, month: args.monthA as number } : current;
    const b = args.yearB && args.monthB ? { year: args.yearB as number, month: args.monthB as number } : addMonths(a, -1);
    const [sa, sb] = await Promise.all([
      this.portfolio.monthSnapshot(ctx.userId, a.year, a.month),
      this.portfolio.monthSnapshot(ctx.userId, b.year, b.month),
    ]);
    const diff = (x: string, y: string) => {
      const d = money(x).minus(y);
      return `${d.isNegative() ? '-' : '+'}${formatINR(d.abs())}`;
    };
    const names = [...new Set([...sa.categories, ...sb.categories].map((c) => c.name))];
    return {
      monthA: sa.label,
      monthB: sb.label,
      income: { [sa.label]: formatINR(sa.income.total), [sb.label]: formatINR(sb.income.total), change: diff(sa.income.total, sb.income.total) },
      spending: { [sa.label]: formatINR(sa.totals.actualExpenses), [sb.label]: formatINR(sb.totals.actualExpenses), change: diff(sa.totals.actualExpenses, sb.totals.actualExpenses) },
      savings: { [sa.label]: formatINR(sa.totals.actualSavings), [sb.label]: formatINR(sb.totals.actualSavings), change: diff(sa.totals.actualSavings, sb.totals.actualSavings) },
      categories: names.map((n) => {
        const x = sa.categories.find((c) => c.name === n)?.actual ?? '0';
        const y = sb.categories.find((c) => c.name === n)?.actual ?? '0';
        return { category: n, [sa.label]: formatINR(x), [sb.label]: formatINR(y), change: diff(x, y) };
      }),
      note: sa.elapsedFraction < 1 ? `${sa.label} is still in progress (${Math.round(sa.elapsedFraction * 100)}% of the month elapsed).` : undefined,
    };
  }

  async insights(ctx: ToolContext) {
    const ym = yearMonthOf(ctx.today);
    const [thisMonth, history, largest] = await Promise.all([
      this.analytics.categoryBreakdown(ctx.userId, ym, ym),
      this.analytics.categoryBreakdown(ctx.userId, addMonths(ym, -3), addMonths(ym, -1)),
      this.prisma.transaction.findMany({
        where: { userId: ctx.userId, deletedAt: null, year: ym.year, month: ym.month, type: 'EXPENSE' },
        include: { category: true },
        orderBy: { amount: 'desc' },
        take: 3,
      }),
    ]);
    const unusual = thisMonth.items
      .map((c) => {
        const past = history.items.find((h) => h.categoryId === c.categoryId);
        const avg = past ? money(past.actual).dividedBy(3) : ZERO;
        return { name: c.name, actual: money(c.actual), avg };
      })
      .filter((c) => c.avg.greaterThan(0) && c.actual.greaterThan(c.avg.times(1.5)) && c.actual.minus(c.avg).greaterThan(500))
      .map((c) => ({
        category: c.name,
        thisMonth: formatINR(c.actual),
        threeMonthAverage: formatINR(c.avg),
        increasePercent: percent(c.actual.minus(c.avg), c.avg),
      }));
    const newCategories = thisMonth.items
      .filter((c) => money(c.actual).greaterThan(0) && !history.items.some((h) => h.categoryId === c.categoryId && money(h.actual).greaterThan(0)))
      .map((c) => c.name);
    return {
      month: monthLabel(ym),
      unusualSpending: unusual,
      newSpendingCategories: newCategories,
      largestExpenses: largest.map((t) => ({
        amount: formatINR(t.amount),
        // Raw decimal so the web app can format it in the user's display currency.
        amountValue: toMoneyString(t.amount),
        category: t.category.name,
        date: formatDateOnly(t.date),
        description: ctx.includeDescriptions ? t.description.slice(0, 60) : undefined,
      })),
      totalThisMonth: formatINR(thisMonth.total),
      historyAvailable: history.items.length > 0,
    };
  }

  // ───────────────────────── helpers ─────────────────────────

  private period(args: Args, ctx: ToolContext): YearMonth {
    const now = yearMonthOf(ctx.today);
    const year = typeof args.year === 'number' && args.year >= 2000 && args.year <= 2100 ? args.year : now.year;
    const month = typeof args.month === 'number' && args.month >= 1 && args.month <= 12 ? args.month : now.month;
    return { year, month };
  }
}

function matches(value: string, query: string): boolean {
  const v = value.toLowerCase();
  const q = query.toLowerCase().trim();
  return v.includes(q) || q.includes(v.split(/[ &/]/)[0]);
}

/** Keeps only declared, correctly-typed arguments (drops e.g. an injected "userId"). */
export function sanitise(name: string, raw: Args): Args {
  const def = TOOL_DEFINITIONS.find((t) => t.name === name);
  if (!def || !raw || typeof raw !== 'object') return {};
  const out: Args = {};
  for (const [key, spec] of Object.entries(def.parameters.properties)) {
    const value = raw[key];
    const type = (spec as { type: string }).type;
    if (value === undefined || value === null) continue;
    if ((type === 'integer' && Number.isInteger(value)) || (type === 'number' && typeof value === 'number' && Number.isFinite(value))) {
      out[key] = value;
    } else if (type === 'string' && typeof value === 'string') {
      out[key] = value.slice(0, 60);
    }
  }
  return out;
}

