import { Decimal, max, money, MoneyInput, percent, round2, sum, ZERO } from '../../common/utils/money';

export interface BudgetBaseline {
  income: Decimal;
  plannedExpenses: Decimal;
  plannedSavings: Decimal;
  plannedInvestments: Decimal;
  expensesByCategory: Map<string, { name: string; amount: Decimal }>;
}

export interface BudgetScenario {
  salaryChange?: MoneyInput; // signed
  categoryChanges?: { categoryId: string; change: MoneyInput }[]; // signed
  extraMonthlySavings?: MoneyInput;
  oneTimePurchase?: { amount: MoneyInput; label?: string } | null;
}

export interface GoalForSimulation {
  id: string;
  name: string;
  remaining: Decimal;
  monthlyContribution: Decimal; // current plan
}

export type SimHealth = 'HEALTHY' | 'WATCH' | 'AT_RISK';

export interface SimFigures {
  income: string;
  expenses: string;
  savings: string;
  investments: string;
  oneTimePurchase: string;
  remainingBalance: string;
  savingsRatePercent: number;
  health: SimHealth;
}

function health(income: Decimal, remaining: Decimal, savingsAndInvest: Decimal): SimHealth {
  if (remaining.isNegative()) return 'AT_RISK';
  if (percent(savingsAndInvest, income) < 10) return 'WATCH';
  return 'HEALTHY';
}

function figures(income: Decimal, expenses: Decimal, savings: Decimal, investments: Decimal, purchase: Decimal): SimFigures {
  const remaining = income.minus(expenses).minus(savings).minus(investments).minus(purchase);
  return {
    income: income.toFixed(2),
    expenses: expenses.toFixed(2),
    savings: savings.toFixed(2),
    investments: investments.toFixed(2),
    oneTimePurchase: purchase.toFixed(2),
    remainingBalance: remaining.toFixed(2),
    savingsRatePercent: percent(savings.plus(investments), income),
    health: health(income, remaining, savings.plus(investments)),
  };
}

function monthsToGoal(remaining: Decimal, monthly: Decimal): number | null {
  if (remaining.lessThanOrEqualTo(0)) return 0;
  if (monthly.lessThanOrEqualTo(0)) return null;
  return remaining.dividedBy(monthly).ceil().toNumber();
}

const fmt = (d: Decimal) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(d.toNumber())}`;

/**
 * Pure what-if calculation. It receives copies of the user's numbers and returns projections;
 * it has no access to the database, so it cannot modify budgets or transactions.
 */
export function simulateBudget(base: BudgetBaseline, scenario: BudgetScenario, goals: GoalForSimulation[], focusGoalId?: string) {
  const salaryChange = money(scenario.salaryChange);
  const extraSavings = max(money(scenario.extraMonthlySavings), 0);
  const purchase = max(money(scenario.oneTimePurchase?.amount), 0);

  const categoryImpacts = (scenario.categoryChanges ?? []).map((c) => {
    const current = base.expensesByCategory.get(c.categoryId);
    const before = current?.amount ?? ZERO;
    const after = max(before.plus(money(c.change)), 0);
    return { categoryId: c.categoryId, name: current?.name ?? 'Category', before: before.toFixed(2), after: after.toFixed(2), change: after.minus(before) };
  });
  const expenseDelta = sum(categoryImpacts.map((c) => c.change));

  const income = max(base.income.plus(salaryChange), 0);
  const expenses = base.plannedExpenses.plus(expenseDelta);
  const savings = base.plannedSavings.plus(extraSavings);

  const baseline = figures(base.income, base.plannedExpenses, base.plannedSavings, base.plannedInvestments, ZERO);
  const scenarioFigures = figures(income, expenses, savings, base.plannedInvestments, purchase);

  // Extra monthly savings go to the focus goal (or the first goal) in the projection.
  const target = goals.find((g) => g.id === focusGoalId) ?? goals[0];
  const goalImpacts = goals.map((g) => {
    const newMonthly = g.id === target?.id ? g.monthlyContribution.plus(extraSavings) : g.monthlyContribution;
    const before = monthsToGoal(g.remaining, g.monthlyContribution);
    const after = monthsToGoal(g.remaining, newMonthly);
    return {
      goalId: g.id,
      name: g.name,
      remaining: g.remaining.toFixed(2),
      monthlyBefore: g.monthlyContribution.toFixed(2),
      monthlyAfter: newMonthly.toFixed(2),
      monthsBefore: before,
      monthsAfter: after,
    };
  });

  const insights: string[] = [];
  const remainingDelta = money(scenarioFigures.remainingBalance).minus(baseline.remainingBalance);
  if (!salaryChange.isZero()) {
    insights.push(`Your income ${salaryChange.isPositive() ? 'rises' : 'falls'} by ${fmt(salaryChange.abs())} a month.`);
  }
  for (const c of categoryImpacts.filter((x) => !x.change.isZero())) {
    insights.push(`${c.name} ${c.change.isNegative() ? 'drops' : 'rises'} by ${fmt(c.change.abs())} a month.`);
  }
  if (extraSavings.greaterThan(0)) {
    insights.push(`Saving an extra ${fmt(extraSavings)} a month adds ${fmt(extraSavings.times(12))} over a year.`);
    const g = goalImpacts.find((x) => x.goalId === target?.id);
    if (g && g.monthsBefore !== null && g.monthsAfter !== null && g.monthsAfter < g.monthsBefore) {
      insights.push(`“${g.name}” could be reached about ${g.monthsBefore - g.monthsAfter} month(s) sooner at the new pace.`);
    }
  }
  if (purchase.greaterThan(0)) {
    const monthlyRoom = max(money(baseline.remainingBalance).plus(salaryChange).minus(expenseDelta).minus(extraSavings), 0);
    if (money(scenarioFigures.remainingBalance).isNegative()) {
      insights.push(
        `A ${fmt(purchase)} purchase this month would leave you ${fmt(money(scenarioFigures.remainingBalance).abs())} short.` +
          (monthlyRoom.greaterThan(0)
            ? ` Setting aside ${fmt(monthlyRoom)} a month, you could afford it in about ${purchase.dividedBy(monthlyRoom).ceil().toNumber()} month(s).`
            : ' Your plan has no spare room each month to save up for it.'),
      );
    } else {
      insights.push(`You could cover a ${fmt(purchase)} purchase this month and still keep ${fmt(money(scenarioFigures.remainingBalance))} unallocated.`);
    }
  }
  if (scenarioFigures.health !== baseline.health) {
    insights.push(`Budget health would move from ${baseline.health.replace('_', ' ').toLowerCase()} to ${scenarioFigures.health.replace('_', ' ').toLowerCase()}.`);
  }
  if (!insights.length) insights.push('Change a value to see its impact.');

  return {
    baseline,
    scenario: scenarioFigures,
    delta: {
      income: money(scenarioFigures.income).minus(baseline.income).toFixed(2),
      expenses: money(scenarioFigures.expenses).minus(baseline.expenses).toFixed(2),
      savings: money(scenarioFigures.savings).minus(baseline.savings).toFixed(2),
      remainingBalance: remainingDelta.toFixed(2),
    },
    categoryImpacts: categoryImpacts.map(({ change, ...rest }) => ({ ...rest, change: change.toFixed(2) })),
    goals: goalImpacts,
    insights,
  };
}

/** Month-by-month accumulation of regular savings. Growth (if any) is illustrative only. */
export function projectSavings(input: {
  monthlyAmount: MoneyInput;
  months: number;
  startingAmount?: MoneyInput;
  annualReturnPercent?: number;
  targetAmount?: MoneyInput;
}) {
  const monthly = money(input.monthlyAmount);
  const start = money(input.startingAmount);
  const rate = new Decimal(input.annualReturnPercent ?? 0).dividedBy(1200);
  const target = input.targetAmount ? money(input.targetAmount) : null;
  let balance = start;
  let contributed = start;
  let monthReached: number | null = target && start.greaterThanOrEqualTo(target) ? 0 : null;
  const points: { month: number; contributed: string; balance: string }[] = [{ month: 0, contributed: start.toFixed(2), balance: start.toFixed(2) }];
  for (let m = 1; m <= input.months; m++) {
    balance = balance.plus(balance.times(rate)).plus(monthly);
    contributed = contributed.plus(monthly);
    if (target && monthReached === null && balance.greaterThanOrEqualTo(target)) monthReached = m;
    if (m % (input.months > 36 ? 12 : input.months > 12 ? 3 : 1) === 0 || m === input.months) {
      points.push({ month: m, contributed: round2(contributed).toFixed(2), balance: round2(balance).toFixed(2) });
    }
  }
  return {
    months: input.months,
    totalContributed: round2(contributed).toFixed(2),
    finalBalance: round2(balance).toFixed(2),
    illustrativeGrowth: round2(balance.minus(contributed)).toFixed(2),
    monthsToTarget: monthReached,
    points,
    disclaimer:
      (input.annualReturnPercent ?? 0) > 0
        ? 'Growth shown uses a constant assumed rate for illustration only. Real returns vary, can be negative, and are never guaranteed. This is not investment advice.'
        : 'Projection assumes no interest or returns — it shows only the money you set aside.',
  };
}
