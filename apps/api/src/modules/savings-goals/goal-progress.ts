import { Decimal, max, money, MoneyInput, round2 } from '../../common/utils/money';
import { addMonths, formatDateOnly, monthsBetween, yearMonthOf, YearMonth } from '../../common/utils/period';

export interface ContributionLike {
  type: 'CONTRIBUTION' | 'WITHDRAWAL' | 'OPENING_BALANCE';
  amount: MoneyInput;
  year: number;
  month: number;
}

export interface GoalProgressInput {
  targetAmount: MoneyInput;
  monthlyTarget?: MoneyInput;
  targetDate?: Date | null;
  contributions: ContributionLike[];
  today: Date;
}

export interface GoalProgress {
  saved: Decimal;
  remaining: Decimal;
  progressPercent: number;
  targetReached: boolean;
  /** Required per month to reach the target by the target date (if one is set). */
  requiredMonthly: Decimal | null;
  /** The monthly amount the user plans to contribute (explicit target, else required pace). */
  monthlyContributionTarget: Decimal | null;
  /** Average net contribution over the last 3 calendar months. */
  recentMonthlyAverage: Decimal;
  monthsRemainingToTarget: number | null;
  /** Projection only, based on the current contribution plan. Never a guarantee. */
  estimatedCompletion: { date: string; basis: 'monthly_target' | 'recent_average'; months: number } | null;
  onTrack: boolean | null;
}

export function netSaved(contributions: ContributionLike[]): Decimal {
  return contributions.reduce(
    (acc, c) => (c.type === 'WITHDRAWAL' ? acc.minus(money(c.amount)) : acc.plus(money(c.amount))),
    new Decimal(0),
  );
}

function monthsUntil(today: YearMonth, target: YearMonth): number {
  // Months remaining including the current one, minimum 1.
  return Math.max(1, monthsBetween(today, target).length);
}

export function computeGoalProgress(input: GoalProgressInput): GoalProgress {
  const target = money(input.targetAmount);
  const saved = max(netSaved(input.contributions), 0);
  const remaining = max(target.minus(saved), 0);
  const targetReached = remaining.isZero();
  const progressPercent = target.isZero()
    ? 0
    : Math.min(100, saved.dividedBy(target).times(100).toDecimalPlaces(1).toNumber());

  const now = yearMonthOf(input.today);
  const lastThree = [addMonths(now, -2), addMonths(now, -1), now];
  const recentTotal = netSaved(
    input.contributions.filter(
      (c) => c.type !== 'OPENING_BALANCE' && lastThree.some((m) => m.year === c.year && m.month === c.month),
    ),
  );
  const recentMonthlyAverage = round2(max(recentTotal, 0).dividedBy(3));

  let requiredMonthly: Decimal | null = null;
  let monthsRemainingToTarget: number | null = null;
  if (input.targetDate && !targetReached) {
    monthsRemainingToTarget = monthsUntil(now, yearMonthOf(input.targetDate));
    requiredMonthly = round2(remaining.dividedBy(monthsRemainingToTarget));
  }

  const explicit = input.monthlyTarget ? money(input.monthlyTarget) : null;
  const monthlyContributionTarget = explicit && explicit.greaterThan(0) ? explicit : requiredMonthly;

  let estimatedCompletion: GoalProgress['estimatedCompletion'] = null;
  if (!targetReached) {
    const basis: 'monthly_target' | 'recent_average' | null =
      monthlyContributionTarget && monthlyContributionTarget.greaterThan(0)
        ? 'monthly_target'
        : recentMonthlyAverage.greaterThan(0)
          ? 'recent_average'
          : null;
    if (basis) {
      const rate = basis === 'monthly_target' ? monthlyContributionTarget! : recentMonthlyAverage;
      const months = remaining.dividedBy(rate).ceil().toNumber();
      if (months <= 600) {
        const done = addMonths(now, Math.max(0, months - 1));
        estimatedCompletion = {
          date: formatDateOnly(new Date(Date.UTC(done.year, done.month - 1, 28))),
          basis,
          months,
        };
      }
    }
  }

  let onTrack: boolean | null = null;
  if (targetReached) onTrack = true;
  else if (requiredMonthly && monthlyContributionTarget) onTrack = monthlyContributionTarget.greaterThanOrEqualTo(requiredMonthly);

  return {
    saved,
    remaining,
    progressPercent,
    targetReached,
    requiredMonthly,
    monthlyContributionTarget,
    recentMonthlyAverage,
    monthsRemainingToTarget,
    estimatedCompletion,
    onTrack,
  };
}
