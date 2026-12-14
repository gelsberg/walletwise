import { money, MoneyInput } from '../../common/utils/money';

export type HealthStatus = 'HEALTHY' | 'WATCH' | 'AT_RISK' | 'NO_BUDGET';

export interface HealthInput {
  hasApprovedBudget: boolean;
  income: MoneyInput;
  plannedExpenses: MoneyInput;
  actualExpenses: MoneyInput;
  plannedSavingsAndInvestments: MoneyInput;
  actualSavingsAndInvestments: MoneyInput;
  overspentCategories: string[];
  /** Fraction of the month elapsed, 0–1 (1 for past months). */
  elapsedFraction: number;
}

export interface BudgetHealth {
  status: HealthStatus;
  score: number | null;
  label: string;
  reasons: string[];
}

/** Explainable 0–100 health score; each deduction carries a human-readable reason. */
export function computeBudgetHealth(input: HealthInput): BudgetHealth {
  if (!input.hasApprovedBudget) {
    return {
      status: 'NO_BUDGET',
      score: null,
      label: 'No approved budget',
      reasons: ['Approve a budget for this month to track your financial health.'],
    };
  }
  const income = money(input.income);
  const planned = money(input.plannedExpenses);
  const actual = money(input.actualExpenses);
  const plannedSave = money(input.plannedSavingsAndInvestments);
  const actualSave = money(input.actualSavingsAndInvestments);
  const elapsed = Math.min(1, Math.max(0, input.elapsedFraction));
  const reasons: string[] = [];
  let score = 100;

  if (actual.greaterThan(planned) && planned.greaterThan(0)) {
    score -= 35;
    reasons.push('Total spending is above your approved expense budget.');
  } else if (planned.greaterThan(0) && elapsed < 1) {
    const expected = planned.times(elapsed);
    if (actual.greaterThan(expected.times(1.15)) && actual.minus(expected).greaterThan(planned.times(0.05))) {
      score -= 15;
      reasons.push('You are spending faster than the month is passing.');
    }
  }

  const overspentPenalty = Math.min(24, input.overspentCategories.length * 8);
  if (overspentPenalty) {
    score -= overspentPenalty;
    reasons.push(`Over budget in: ${input.overspentCategories.join(', ')}.`);
  }

  if (plannedSave.greaterThan(0)) {
    const ratio = actualSave.dividedBy(plannedSave).toNumber();
    if (elapsed >= 1 && ratio < 0.5) {
      score -= 15;
      reasons.push('Less than half of your planned savings and investments were made.');
    } else if (elapsed >= 0.66 && ratio === 0) {
      score -= 10;
      reasons.push('No savings or investment contributions recorded yet this month.');
    }
  }

  if (income.greaterThan(0) && actual.plus(actualSave).greaterThan(income)) {
    score -= 25;
    reasons.push('Money going out is more than your income this month.');
  }

  score = Math.max(0, Math.min(100, score));
  const status: HealthStatus = score >= 75 ? 'HEALTHY' : score >= 50 ? 'WATCH' : 'AT_RISK';
  if (!reasons.length) reasons.push('Spending and savings are in line with your approved budget.');
  return {
    status,
    score,
    label: status === 'HEALTHY' ? 'On track' : status === 'WATCH' ? 'Needs attention' : 'Off track',
    reasons,
  };
}

