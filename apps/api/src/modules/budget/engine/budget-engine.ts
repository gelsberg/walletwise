/**
 * Walletwise Smart Salary Allocation Engine.
 *
 * A deterministic, explainable rules engine. Given the same inputs it always produces the same
 * budget. AI never computes or alters these amounts — it may only explain them.
 *
 * Order of operations (see docs/BUDGET_ENGINE.md):
 *   1. Start from actual monthly income (take-home + additional income).
 *   2. Reserve fixed commitments exactly as entered (rent, EMI, family support, subscriptions...).
 *   3. Reserve essential living costs (user estimates, otherwise profile-based defaults).
 *   4. If 2 + 3 exceed income → DEFICIT: stop and warn; nothing optional is suggested.
 *   5. From the surplus, in priority order and never exceeding what is left:
 *        emergency savings → user goals → investments (only if affordable & liquid) →
 *        discretionary (entertainment, shopping, dining) → miscellaneous buffer.
 *   6. Every remaining rupee gets a job: under-funded goals and the emergency fund are topped up
 *      first, then the rest is split between extra savings and flexible spending, so nothing sits
 *      idle as an "unallocated" balance (only sub-₹100 rounding is left over).
 * Essentials use the user's own estimate, else their recent actual spending, else a profile default.
 * The 50/30/20 rule is deliberately NOT applied blindly: shares adapt to living situation,
 * income stability, debt load, emergency-fund coverage and stated preferences.
 */
import { Decimal, floorTo, min, money, percent, sum, ZERO } from '../../../common/utils/money';

export const ENGINE_VERSION = '2.0.0';

export type Kind = 'EXPENSE' | 'SAVINGS' | 'INVESTMENT';
export type Level = 'LOW' | 'MODERATE' | 'HIGH';

export interface EngineCommitment {
  id: string;
  name: string;
  type: string; // CommitmentType
  kind: 'FIXED' | 'ESTIMATED';
  categorySlug: string;
  categoryId: string;
  categoryName: string;
  monthlyAmount: Decimal;
}

export interface EngineGoal {
  id: string;
  name: string;
  type: string; // GoalType
  priority: number;
  remaining: Decimal;
  monthlyTarget: Decimal | null;
  requiredMonthly: Decimal | null;
}

export interface EngineProfile {
  livingSituation?: 'WITH_FAMILY' | 'INDEPENDENT' | 'HOSTEL' | 'SHARED' | null;
  salaryStability?: 'STABLE' | 'VARIABLE' | 'IRREGULAR' | null;
  employmentStatus?: string | null;
  foodSpending?: Level | null;
  eatsOutOften?: boolean | null;
  entertainment?: Level | null;
  shopping?: Level | null;
  transportMode?: 'WALK_CYCLE' | 'PUBLIC_TRANSPORT' | 'TWO_WHEELER' | 'CAR' | 'CAB_AUTO' | 'MIXED' | null;
}

export type EssentialSlug = 'food' | 'transport' | 'utilities' | 'mobile_internet';

export interface EngineInput {
  totalIncome: Decimal;
  /** ISO currency for explanation text; defaults to INR. */
  currency?: string;
  /** Average monthly actual spending per essential category over recent months that had any. */
  history?: Partial<Record<EssentialSlug, { average: Decimal; months: number }>>;
  commitments: EngineCommitment[];
  profile: EngineProfile;
  goals: EngineGoal[];
  emergencyFund: {
    goalId: string | null;
    saved: Decimal;
    /** Remaining amount if the user set an explicit emergency-fund goal. */
    goalRemaining: Decimal | null;
  };
}

export interface EngineAllocation {
  key: string;
  categorySlug: string;
  /** Set when the allocation comes from a commitment (which may use a custom category). */
  categoryId?: string;
  label: string;
  kind: Kind;
  amount: Decimal;
  isMandatory: boolean;
  source: 'COMMITMENT' | 'ENGINE';
  tier: 'commitment' | 'essential' | 'savings' | 'investment' | 'discretionary' | 'buffer';
  explanation: string;
  savingsGoalId?: string;
}

export type EngineStatus = 'HEALTHY' | 'TIGHT' | 'DEFICIT' | 'NO_INCOME';

export interface EngineWarning {
  code: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
}

export interface EngineResult {
  engineVersion: string;
  status: EngineStatus;
  totalIncome: Decimal;
  totalAllocated: Decimal;
  unallocated: Decimal;
  allocations: EngineAllocation[];
  warnings: EngineWarning[];
  metrics: {
    fixedCommitments: Decimal;
    essentials: Decimal;
    surplusAfterEssentials: Decimal;
    savings: Decimal;
    investments: Decimal;
    discretionary: Decimal;
    emiSharePercent: number;
    housingSharePercent: number;
    savingsRatePercent: number;
    emergencyTarget: Decimal;
    emergencyCoverageMonths: number;
  };
}

// ───────────────────────────── calibration tables ─────────────────────────────
// Shares of total income for essential estimates when the user gave none.

const FOOD_SHARE: Record<string, number> = { WITH_FAMILY: 0.06, HOSTEL: 0.05, SHARED: 0.12, INDEPENDENT: 0.14 };
const FOOD_DEFAULT = 0.1;
const FOOD_LEVEL: Record<Level, number> = { LOW: 0.8, MODERATE: 1, HIGH: 1.25 };

const TRANSPORT_SHARE: Record<string, number> = {
  WALK_CYCLE: 0.015,
  PUBLIC_TRANSPORT: 0.04,
  TWO_WHEELER: 0.06,
  CAR: 0.1,
  CAB_AUTO: 0.08,
  MIXED: 0.05,
};
const TRANSPORT_DEFAULT = 0.05;

const UTILITIES_SHARE: Record<string, number> = { INDEPENDENT: 0.04, SHARED: 0.03, WITH_FAMILY: 0, HOSTEL: 0 };
const UTILITIES_DEFAULT = 0.02;
const MOBILE_SHARE = 0.015;

// Shares of the surplus (income − commitments − essentials) for optional tiers.
const ENTERTAINMENT_SHARE: Record<Level, number> = { LOW: 0.04, MODERATE: 0.07, HIGH: 0.1 };
const SHOPPING_SHARE: Record<Level, number> = { LOW: 0.05, MODERATE: 0.08, HIGH: 0.12 };
const DINING_SHARE = 0.06;
const BUFFER_SHARE = 0.05;
/** First pass for goals; anything left after the other priorities tops them up further (step 6). */
const GOALS_CAP_SHARE = 0.5;
/** Of the money still left at the end, the share that goes to savings (the rest becomes flexible spending). */
const SWEEP_SAVINGS_SHARE = 0.5;

const EMI_STRESS_SHARE = 40; // % of income
const HOUSING_HIGH_SHARE = 40; // % of income
const MIN_INVESTMENT = new Decimal(500); // common minimum monthly SIP size
const STEP = 100; // engine suggestions are whole hundreds, rounded down

const ESSENTIAL_SLUGS: readonly EssentialSlug[] = ['food', 'transport', 'utilities', 'mobile_internet'];

let currencyCode = 'INR';
const fmt = (d: Decimal) => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currencyCode, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(d.toNumber());
  } catch {
    return `${currencyCode} ${d.toFixed(2)}`;
  }
};

// ───────────────────────────── engine ─────────────────────────────

export function generateBudget(input: EngineInput): EngineResult {
  currencyCode = input.currency ?? 'INR';
  const income = money(input.totalIncome);
  const allocations: EngineAllocation[] = [];
  const warnings: EngineWarning[] = [];
  const p = input.profile;

  // 1 + 2. Commitments, grouped per category. FIXED → exact obligations; ESTIMATED → essential estimates.
  const fixed = input.commitments.filter((c) => c.kind === 'FIXED');
  const estimated = input.commitments.filter((c) => c.kind === 'ESTIMATED');

  for (const [slug, items] of groupBy(fixed, (c) => c.categorySlug)) {
    const amount = sum(items.map((c) => c.monthlyAmount));
    if (amount.isZero()) continue;
    allocations.push({
      key: `commitment:${slug}`,
      categorySlug: slug,
      categoryId: items[0].categoryId,
      label: items[0].categoryName,
      kind: 'EXPENSE',
      amount,
      isMandatory: true,
      source: 'COMMITMENT',
      tier: 'commitment',
      explanation: `Fixed commitment${items.length > 1 ? 's' : ''}: ${items
        .map((c) => `${c.name} ${fmt(c.monthlyAmount)}`)
        .join(', ')}. Reserved first because it must be paid.`,
    });
  }
  const fixedTotal = sum(allocations.map((a) => a.amount));

  // 3. Essential living costs.
  const estimatedBySlug = groupBy(estimated, (c) => c.categorySlug);
  const fixedSlugs = new Set(fixed.map((c) => c.categorySlug));
  const hasHostelFees = input.commitments.some((c) => c.type === 'HOSTEL_FEES');

  for (const slug of ESSENTIAL_SLUGS) {
    const userEstimates = estimatedBySlug.get(slug);
    if (userEstimates) {
      estimatedBySlug.delete(slug);
      allocations.push({
        key: `essential:${slug}`,
        categorySlug: slug,
        categoryId: userEstimates[0].categoryId,
        label: userEstimates[0].categoryName,
        kind: 'EXPENSE',
        amount: sum(userEstimates.map((c) => c.monthlyAmount)),
        isMandatory: true,
        source: 'COMMITMENT',
        tier: 'essential',
        explanation: `Based on your estimate (${userEstimates.map((c) => c.name).join(', ')}). Essential living cost.`,
      });
      continue;
    }
    if (fixedSlugs.has(slug)) continue; // already covered by a fixed commitment
    const estimate = historyEssential(input.history?.[slug]) ?? defaultEssential(slug, income, p, hasHostelFees);
    if (!estimate) continue;
    allocations.push({
      key: `essential:${slug}`,
      categorySlug: slug,
      label: ESSENTIAL_LABELS[slug],
      kind: 'EXPENSE',
      amount: estimate.amount,
      isMandatory: true,
      source: 'ENGINE',
      tier: 'essential',
      explanation: estimate.explanation,
    });
  }
  // Any other ESTIMATED commitments (e.g. an estimated "Other" cost) are essentials too.
  for (const [slug, items] of estimatedBySlug) {
    allocations.push({
      key: `essential:${slug}`,
      categorySlug: slug,
      categoryId: items[0].categoryId,
      label: items[0].categoryName,
      kind: 'EXPENSE',
      amount: sum(items.map((c) => c.monthlyAmount)),
      isMandatory: true,
      source: 'COMMITMENT',
      tier: 'essential',
      explanation: `Based on your estimate (${items.map((c) => c.name).join(', ')}).`,
    });
  }
  const essentialsTotal = sum(allocations.filter((a) => a.tier === 'essential').map((a) => a.amount));
  const coreTotal = fixedTotal.plus(essentialsTotal);

  const emiTotal = sum(fixed.filter((c) => c.categorySlug === 'emi').map((c) => c.monthlyAmount));
  const housingTotal = sum(fixed.filter((c) => c.categorySlug === 'housing').map((c) => c.monthlyAmount));
  const emiSharePercent = percent(emiTotal, income);
  const housingSharePercent = percent(housingTotal, income);

  const stable = (p.salaryStability ?? 'STABLE') === 'STABLE';
  const emergencyMonths = stable ? 6 : 9;
  const emergencyTarget = floorTo(coreTotal.times(emergencyMonths), STEP);
  const emergencyCoverageMonths = coreTotal.isZero()
    ? 0
    : input.emergencyFund.saved.dividedBy(coreTotal).toDecimalPlaces(1).toNumber();

  const baseMetrics = {
    fixedCommitments: fixedTotal,
    essentials: essentialsTotal,
    emiSharePercent,
    housingSharePercent,
    emergencyTarget,
    emergencyCoverageMonths,
  };

  // No income: show commitments only.
  if (income.lessThanOrEqualTo(0)) {
    warnings.push({
      code: 'NO_INCOME',
      severity: 'critical',
      message: 'No income is recorded for this month. Add your salary to generate a budget.',
    });
    return finish(income, allocations, warnings, 'NO_INCOME', baseMetrics, ZERO);
  }

  if (emiSharePercent > EMI_STRESS_SHARE) {
    warnings.push({
      code: 'HIGH_EMI_BURDEN',
      severity: 'warning',
      message: `Loan EMIs take ${emiSharePercent}% of your income. Above ${EMI_STRESS_SHARE}% is generally considered stressed — avoid new borrowing and build an emergency buffer before investing.`,
    });
  }
  if (housingSharePercent > HOUSING_HIGH_SHARE) {
    warnings.push({
      code: 'HIGH_HOUSING_COST',
      severity: 'warning',
      message: `Rent/hostel costs are ${housingSharePercent}% of your income, which leaves little room for savings.`,
    });
  }

  // 4. Deficit: commitments + essentials exceed income.
  if (coreTotal.greaterThan(income)) {
    if (fixedTotal.greaterThan(income)) {
      warnings.push({
        code: 'COMMITMENTS_EXCEED_INCOME',
        severity: 'critical',
        message: `Your fixed commitments (${fmt(fixedTotal)}) exceed your income (${fmt(income)}) by ${fmt(
          fixedTotal.minus(income),
        )}. Review which commitments can be reduced, renegotiated or postponed.`,
      });
    } else {
      warnings.push({
        code: 'ESSENTIALS_EXCEED_INCOME',
        severity: 'critical',
        message: `Commitments plus essential living costs (${fmt(coreTotal)}) exceed your income by ${fmt(
          coreTotal.minus(income),
        )}. Lower your estimates or reduce a commitment before approving.`,
      });
    }
    const cuttable = fixed
      .filter((c) => ['SUBSCRIPTION', 'OTHER'].includes(c.type))
      .sort((a, b) => b.monthlyAmount.comparedTo(a.monthlyAmount));
    if (cuttable.length) {
      warnings.push({
        code: 'REDUCIBLE_COMMITMENTS',
        severity: 'info',
        message: `Commitments that may be easier to cut: ${cuttable.map((c) => `${c.name} (${fmt(c.monthlyAmount)})`).join(', ')}.`,
      });
    }
    warnings.push({
      code: 'NO_SAVINGS_POSSIBLE',
      severity: 'info',
      message: 'Savings, investments and discretionary spending were not suggested because there is no surplus this month.',
    });
    return finish(income, allocations, warnings, 'DEFICIT', baseMetrics, income.minus(coreTotal));
  }

  // 5. Distribute the surplus in priority order, never exceeding what is left.
  const surplus = income.minus(coreTotal);
  let pool = surplus;
  const take = (desired: Decimal): Decimal => {
    const amount = floorTo(min(desired, pool), STEP);
    pool = pool.minus(amount);
    return amount;
  };

  // 5a. Emergency savings.
  const emergencyNeed =
    input.emergencyFund.goalRemaining ?? Decimal.max(emergencyTarget.minus(input.emergencyFund.saved), 0);
  if (emergencyNeed.greaterThan(0)) {
    let rate = emergencyCoverageMonths < 1 ? 0.3 : emergencyCoverageMonths < 3 ? 0.25 : 0.15;
    if (!stable) rate += 0.05;
    const amount = take(min(emergencyNeed, surplus.times(rate)));
    if (amount.greaterThan(0)) {
      allocations.push({
        key: 'savings:emergency',
        categorySlug: 'emergency_fund',
        label: 'Emergency Savings',
        kind: 'SAVINGS',
        amount,
        isMandatory: false,
        source: 'ENGINE',
        tier: 'savings',
        savingsGoalId: input.emergencyFund.goalId ?? undefined,
        explanation: `Builds a safety net of about ${emergencyMonths} months of essential costs (${fmt(
          emergencyTarget,
        )})${stable ? '' : ' — larger because your income varies'}. You currently have about ${emergencyCoverageMonths} months covered.`,
      });
    }
  } else {
    warnings.push({
      code: 'EMERGENCY_FUND_COMPLETE',
      severity: 'info',
      message: 'Your emergency fund target is already met, so no emergency savings were added this month.',
    });
  }

  // 5b. User goals, highest priority first, capped at a share of the surplus.
  const goals = input.goals
    .filter((g) => g.type !== 'EMERGENCY_FUND' && g.remaining.greaterThan(0))
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  let goalsBudget = min(surplus.times(GOALS_CAP_SHARE), pool);
  let goalsDesired = ZERO;
  const goalPaceById = new Map<string, Decimal>();
  for (const goal of goals) {
    const desired = goalPace(goal);
    goalPaceById.set(goal.id, floorTo(desired, STEP));
    goalsDesired = goalsDesired.plus(desired);
    const amount = floorTo(min(desired, goalsBudget), STEP);
    if (amount.lessThanOrEqualTo(0)) continue;
    goalsBudget = goalsBudget.minus(amount);
    pool = pool.minus(amount);
    allocations.push({
      key: `savings:goal:${goal.id}`,
      categorySlug: 'goal_savings',
      label: `Goal: ${goal.name}`,
      kind: 'SAVINGS',
      amount,
      isMandatory: false,
      source: 'ENGINE',
      tier: 'savings',
      savingsGoalId: goal.id,
      explanation: amount.lessThan(floorTo(desired, STEP))
        ? `Your goal needs about ${fmt(desired)}/month; ${fmt(amount)} fits alongside your other priorities this month.`
        : `Keeps "${goal.name}" on its planned pace (${fmt(desired)}/month).`,
    });
  }

  // 5c. Investments — only when affordable and liquidity is reasonable.
  const isStudent = ['STUDENT', 'INTERN'].includes(p.employmentStatus ?? '');
  let investRate = isStudent ? 0.1 : 0.15;
  let investReason = '';
  if (emiSharePercent > EMI_STRESS_SHARE) {
    investRate = 0;
    investReason = 'Skipped while EMIs are above 40% of income — paying down debt and building a buffer come first.';
  } else if (emergencyNeed.greaterThan(0) && emergencyCoverageMonths < 1) {
    if (surplus.lessThan(income.times(0.15))) {
      investRate = 0;
      investReason = 'Skipped for now: your surplus is small and your emergency fund is not yet built.';
    } else {
      investRate = 0.05;
    }
  }
  if (investRate > 0) {
    let amount = floorTo(min(surplus.times(investRate), pool), STEP);
    if (amount.lessThan(MIN_INVESTMENT)) amount = ZERO;
    if (amount.greaterThan(0)) {
      pool = pool.minus(amount);
      allocations.push({
        key: 'investment:monthly',
        categorySlug: 'investments',
        label: 'Investment Contribution',
        kind: 'INVESTMENT',
        amount,
        isMandatory: false,
        source: 'ENGINE',
        tier: 'investment',
        explanation:
          investRate < 0.1
            ? 'A small starting contribution while your emergency fund grows. Budgeting suggestion only — not investment advice; returns are never guaranteed.'
            : 'A regular monthly contribution (for example a SIP) from money you will not need soon. Budgeting suggestion only — not investment advice; returns are never guaranteed.',
      });
    } else if (!investReason) {
      investReason = 'Skipped: the affordable amount is below a typical minimum monthly contribution.';
    }
  }
  if (investReason) warnings.push({ code: 'INVESTMENT_SKIPPED', severity: 'info', message: investReason });

  // 5d. Discretionary spending, shaped by stated preferences.
  const ent = p.entertainment ?? 'MODERATE';
  const shop = p.shopping ?? 'MODERATE';
  const discretionary: Array<[string, string, number, string]> = [
    ['entertainment', 'Entertainment', ENTERTAINMENT_SHARE[ent], `Movies, outings and hobbies (${ent.toLowerCase()} spending preference).`],
    ['shopping', 'Shopping & Personal', SHOPPING_SHARE[shop], `Clothes, personal care and small purchases (${shop.toLowerCase()} spending preference).`],
  ];
  if (p.eatsOutOften) {
    discretionary.push(['dining', 'Dining Out', DINING_SHARE, 'You eat out often, so restaurants and food delivery get their own limit.']);
  }
  for (const [slug, label, share, explanation] of discretionary) {
    const amount = take(surplus.times(share));
    if (amount.greaterThan(0)) {
      allocations.push({
        key: `discretionary:${slug}`,
        categorySlug: slug,
        label,
        kind: 'EXPENSE',
        amount,
        isMandatory: false,
        source: 'ENGINE',
        tier: 'discretionary',
        explanation,
      });
    }
  }

  // 5e. Flexible spending: a buffer for irregular costs (topped up again in step 6).
  const buffer = take(surplus.times(BUFFER_SHARE));
  const flexible: EngineAllocation = {
    key: 'buffer:other',
    categorySlug: 'other',
    label: 'Flexible spending',
    kind: 'EXPENSE',
    amount: buffer,
    isMandatory: false,
    source: 'ENGINE',
    tier: 'buffer',
    explanation: 'For anything unplanned: repairs, gifts, medicines or a treat. Spend it freely; it’s already accounted for.',
  };

  // 6. Give every remaining rupee a job.
  const byKey = (key: string) => allocations.find((a) => a.key === key);
  const topUp = (key: string, amount: Decimal, note: string, create: () => EngineAllocation) => {
    if (amount.lessThanOrEqualTo(0)) return;
    const existing = byKey(key);
    if (existing) {
      existing.amount = existing.amount.plus(amount);
      existing.explanation = `${existing.explanation} ${note}`;
    } else {
      allocations.push(create());
    }
    pool = pool.minus(amount);
  };

  // 6a. Bring under-funded goals up to their planned pace, highest priority first.
  for (const goal of goals) {
    const key = `savings:goal:${goal.id}`;
    const current = byKey(key)?.amount ?? ZERO;
    const extra = floorTo(min(Decimal.max(goalPaceById.get(goal.id)!.minus(current), 0), pool), STEP);
    topUp(key, extra, `Topped up by ${fmt(extra)} from money left over this month.`, () => ({
      key,
      categorySlug: 'goal_savings',
      label: `Goal: ${goal.name}`,
      kind: 'SAVINGS',
      amount: extra,
      isMandatory: false,
      source: 'ENGINE',
      tier: 'savings',
      savingsGoalId: goal.id,
      explanation: `Keeps "${goal.name}" moving (${fmt(goalPaceById.get(goal.id)!)}/month planned).`,
    }));
  }

  // 6b. Split what's left between savings and flexible spending.
  const leftover = floorTo(pool, STEP);
  if (leftover.greaterThan(0)) {
    let toSave = floorTo(leftover.times(SWEEP_SAVINGS_SHARE), STEP);
    const emergencyRoom = Decimal.max(emergencyNeed.minus(byKey('savings:emergency')?.amount ?? ZERO), 0);
    const toEmergency = floorTo(min(toSave, emergencyRoom), STEP);
    topUp('savings:emergency', toEmergency, `Plus ${fmt(toEmergency)} of this month’s spare money, so it grows faster.`, () => ({
      key: 'savings:emergency',
      categorySlug: 'emergency_fund',
      label: 'Emergency Savings',
      kind: 'SAVINGS',
      amount: toEmergency,
      isMandatory: false,
      source: 'ENGINE',
      tier: 'savings',
      savingsGoalId: input.emergencyFund.goalId ?? undefined,
      explanation: `Spare money this month, put toward a safety net of about ${emergencyMonths} months of essential costs (${fmt(emergencyTarget)}).`,
    }));
    toSave = toSave.minus(toEmergency);
    if (toSave.greaterThan(0)) {
      const canInvest = investRate > 0 && byKey('investment:monthly');
      if (canInvest) {
        topUp('investment:monthly', toSave, `Plus ${fmt(toSave)} of spare money this month.`, () => byKey('investment:monthly')!);
      } else {
        topUp('savings:extra', toSave, '', () => ({
          key: 'savings:extra',
          categorySlug: 'goal_savings',
          label: 'Extra savings',
          kind: 'SAVINGS',
          amount: toSave,
          isMandatory: false,
          source: 'ENGINE',
          tier: 'savings',
          explanation: 'Money you don’t need this month. Move it to savings on payday, or put it toward a goal.',
        }));
      }
    }
    const rest = floorTo(pool, STEP);
    if (rest.greaterThan(0)) {
      flexible.amount = flexible.amount.plus(rest);
      pool = pool.minus(rest);
    }
  }
  if (flexible.amount.greaterThan(0)) allocations.push(flexible);

  const goalsAllocated = sum(allocations.filter((a) => a.key.startsWith('savings:goal:')).map((a) => a.amount));
  if (goals.length && goalsAllocated.lessThan(floorTo(goalsDesired, STEP))) {
    warnings.push({
      code: 'GOALS_UNDERFUNDED',
      severity: 'warning',
      message: `Your goals need about ${fmt(goalsDesired)}/month but ${fmt(goalsAllocated)} fits this month. Consider extending target dates or lowering targets.`,
    });
  }

  // 7. Status & guidance.
  const savingsAndInvest = sum(allocations.filter((a) => a.kind !== 'EXPENSE').map((a) => a.amount));
  const savingsRate = percent(savingsAndInvest, income);
  const surplusShare = percent(surplus, income);
  let status: EngineStatus = 'HEALTHY';
  if (surplusShare < 10 || savingsRate < 10) {
    status = 'TIGHT';
    warnings.push({
      code: 'LOW_SAVINGS_RATE',
      severity: 'warning',
      message: `Only ${savingsRate}% of income goes to savings and investments. Trimming discretionary spending or a commitment would give you more room.`,
    });
  }
  const totalAllocated = sum(allocations.map((a) => a.amount));
  const unallocated = income.minus(totalAllocated);
  if (unallocated.greaterThan(0)) {
    warnings.push({
      code: 'UNALLOCATED_BALANCE',
      severity: 'info',
      message: `${fmt(unallocated)} is left over after rounding. Unspent money is not counted as savings until you transfer it to a goal.`,
    });
  }
  return finish(income, allocations, warnings, status, baseMetrics, surplus);
}

/** The monthly amount a goal should get: its own monthly target, else the pace its date needs, else a 12-month spread. */
export function goalPace(goal: Pick<EngineGoal, 'remaining' | 'monthlyTarget' | 'requiredMonthly'>): Decimal {
  return min(goal.monthlyTarget ?? goal.requiredMonthly ?? goal.remaining.dividedBy(12), goal.remaining);
}

/** Money formatted for explanation text in the given currency. */
export function formatAmount(d: Decimal, currency = 'INR'): string {
  const previous = currencyCode;
  currencyCode = currency;
  try {
    return fmt(d);
  } finally {
    currencyCode = previous;
  }
}

// ───────────────────────────── helpers ─────────────────────────────

const ESSENTIAL_LABELS: Record<EssentialSlug, string> = {
  food: 'Food & Groceries',
  transport: 'Transportation',
  utilities: 'Bills & Utilities',
  mobile_internet: 'Mobile & Internet',
};

function historyEssential(h: { average: Decimal; months: number } | undefined): { amount: Decimal; explanation: string } | null {
  if (!h || h.months < 1) return null;
  const amount = floorTo(h.average, STEP);
  if (amount.lessThanOrEqualTo(0)) return null;
  return {
    amount,
    explanation: `Based on what you actually spent: about ${fmt(h.average)} a month over the last ${h.months === 1 ? 'month' : `${h.months} months`}. Edit it if this month will be different.`,
  };
}

function defaultEssential(
  slug: EssentialSlug,
  income: Decimal,
  p: EngineProfile,
  hasHostelFees: boolean,
): { amount: Decimal; explanation: string } | null {
  if (income.lessThanOrEqualTo(0)) return null;
  const living = p.livingSituation ?? null;
  let share = 0;
  let why = '';
  switch (slug) {
    case 'food': {
      share = living ? FOOD_SHARE[living] : FOOD_DEFAULT;
      if (living === 'HOSTEL' && hasHostelFees) share = 0.04;
      share *= FOOD_LEVEL[p.foodSpending ?? 'MODERATE'];
      why = living
        ? `Estimated for ${LIVING_TEXT[living]}${p.foodSpending ? ` with ${p.foodSpending.toLowerCase()} food spending` : ''}.`
        : 'A typical share of income for groceries and meals.';
      break;
    }
    case 'transport': {
      share = p.transportMode ? TRANSPORT_SHARE[p.transportMode] : TRANSPORT_DEFAULT;
      why = p.transportMode
        ? `Estimated for ${TRANSPORT_TEXT[p.transportMode]}.`
        : 'A typical share of income for commuting.';
      break;
    }
    case 'utilities': {
      share = living ? UTILITIES_SHARE[living] : UTILITIES_DEFAULT;
      why = 'Electricity, water and gas for your living situation.';
      break;
    }
    case 'mobile_internet': {
      share = MOBILE_SHARE;
      why = 'Mobile recharge and internet.';
      break;
    }
  }
  const amount = floorTo(income.times(share), STEP);
  if (amount.lessThanOrEqualTo(0)) return null;
  return { amount, explanation: `${why} Edit this to match what you actually spend.` };
}

const LIVING_TEXT: Record<string, string> = {
  WITH_FAMILY: 'living with family',
  INDEPENDENT: 'living independently',
  HOSTEL: 'hostel living',
  SHARED: 'shared accommodation',
};

const TRANSPORT_TEXT: Record<string, string> = {
  WALK_CYCLE: 'walking/cycling',
  PUBLIC_TRANSPORT: 'public transport',
  TWO_WHEELER: 'a two-wheeler (fuel & maintenance)',
  CAR: 'a car (fuel & maintenance)',
  CAB_AUTO: 'cabs and autos',
  MIXED: 'mixed commuting',
};

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    map.set(k, [...(map.get(k) ?? []), item]);
  }
  return map;
}

function finish(
  income: Decimal,
  allocations: EngineAllocation[],
  warnings: EngineWarning[],
  status: EngineStatus,
  base: Pick<
    EngineResult['metrics'],
    'fixedCommitments' | 'essentials' | 'emiSharePercent' | 'housingSharePercent' | 'emergencyTarget' | 'emergencyCoverageMonths'
  >,
  surplus: Decimal,
): EngineResult {
  // Present rows in a stable, readable order: obligations → essentials → savings → investments → spending.
  const rank: Record<EngineAllocation['tier'], number> = { commitment: 0, essential: 1, savings: 2, investment: 3, discretionary: 4, buffer: 5 };
  allocations.sort((a, b) => rank[a.tier] - rank[b.tier]);
  const totalAllocated = sum(allocations.map((a) => a.amount));
  const savings = sum(allocations.filter((a) => a.kind === 'SAVINGS').map((a) => a.amount));
  const investments = sum(allocations.filter((a) => a.kind === 'INVESTMENT').map((a) => a.amount));
  return {
    engineVersion: ENGINE_VERSION,
    status,
    totalIncome: income,
    totalAllocated,
    unallocated: income.minus(totalAllocated),
    allocations,
    warnings,
    metrics: {
      ...base,
      surplusAfterEssentials: surplus,
      savings,
      investments,
      discretionary: sum(allocations.filter((a) => a.tier === 'discretionary').map((a) => a.amount)),
      savingsRatePercent: percent(savings.plus(investments), income),
    },
  };
}
