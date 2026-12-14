/**
 * Keeps a budget in step with a savings goal without regenerating it (so the user's own edits survive).
 *
 *  - Adding or raising a goal's monthly amount is funded, in order, from: money not yet allocated →
 *    "Flexible spending" → "Extra savings". Mandatory commitments and other categories are never cut.
 *  - Lowering or removing a goal returns the freed money to "Flexible spending".
 */
import { Decimal, floorTo, min, sum, ZERO } from '../../../common/utils/money';

export interface SyncAllocation {
  id?: string;
  categoryId: string;
  categorySlug: string;
  savingsGoalId: string | null;
  label: string;
  kind: 'EXPENSE' | 'SAVINGS' | 'INVESTMENT';
  amount: Decimal;
  suggestedAmount: Decimal | null;
  isMandatory: boolean;
  isSelected: boolean;
  exclusionReason: string | null;
  source: 'COMMITMENT' | 'ENGINE' | 'USER';
  explanation: string | null;
  sortOrder: number;
}

export interface GoalSyncInput {
  goalId: string;
  goalName: string;
  /** Monthly amount the goal should get, or null to take it out of the budget. */
  monthly: Decimal | null;
  goalCategoryId: string;
  flexibleCategoryId: string;
}

export type GoalSyncOutcome =
  | { kind: 'unchanged' }
  | { kind: 'added' | 'increased'; amount: Decimal; requested: Decimal; fundedFrom: string[] }
  | { kind: 'no_room'; requested: Decimal }
  | { kind: 'decreased' | 'removed'; amount: Decimal; freed: Decimal };

const STEP = 100;
const FLEXIBLE_SLUG = 'other';

export function syncGoalAllocation(
  allocations: SyncAllocation[],
  totalIncome: Decimal,
  input: GoalSyncInput,
  formatMoney: (d: Decimal) => string,
): { allocations: SyncAllocation[]; outcome: GoalSyncOutcome } {
  const rows = allocations.map((a) => ({ ...a }));
  const existing = rows.find((a) => a.savingsGoalId === input.goalId);
  const current = existing && existing.isSelected ? existing.amount : ZERO;
  const desired = input.monthly ? floorTo(input.monthly, STEP) : ZERO;
  const flexible = () =>
    rows.find((a) => a.categorySlug === FLEXIBLE_SLUG && a.source === 'ENGINE' && a.isSelected && a.kind === 'EXPENSE');

  const giveToFlexible = (amount: Decimal) => {
    const flex = flexible();
    if (flex) flex.amount = flex.amount.plus(amount);
    else
      rows.push({
        categoryId: input.flexibleCategoryId,
        categorySlug: FLEXIBLE_SLUG,
        savingsGoalId: null,
        label: 'Flexible spending',
        kind: 'EXPENSE',
        amount,
        suggestedAmount: null,
        isMandatory: false,
        isSelected: true,
        exclusionReason: null,
        source: 'ENGINE',
        explanation: 'For anything unplanned: repairs, gifts, medicines or a treat.',
        sortOrder: nextSort(rows),
      });
  };

  // Remove or lower.
  if (desired.lessThan(current)) {
    const freed = current.minus(desired);
    if (desired.isZero()) rows.splice(rows.indexOf(existing!), 1);
    else existing!.amount = desired;
    giveToFlexible(freed);
    return { allocations: rows, outcome: desired.isZero() ? { kind: 'removed', amount: ZERO, freed } : { kind: 'decreased', amount: desired, freed } };
  }
  if (desired.equals(current)) {
    // A deselected row for a removed goal is dropped quietly.
    if (desired.isZero() && existing) rows.splice(rows.indexOf(existing), 1);
    return { allocations: rows, outcome: { kind: 'unchanged' } };
  }

  // Add or raise: find the money.
  const need = desired.minus(current);
  let found = ZERO;
  const fundedFrom: string[] = [];
  const selectedTotal = sum(rows.filter((a) => a.isSelected).map((a) => a.amount));
  const unallocated = floorTo(Decimal.max(totalIncome.minus(selectedTotal), 0), STEP);
  const fromUnallocated = min(unallocated, need);
  if (fromUnallocated.greaterThan(0)) {
    found = found.plus(fromUnallocated);
    fundedFrom.push('money not yet allocated');
  }
  const sources = [
    flexible(),
    rows.find((a) => a.source === 'ENGINE' && a.isSelected && a.kind === 'SAVINGS' && !a.savingsGoalId && a.categorySlug === 'goal_savings'),
  ];
  for (const source of sources) {
    if (!source || found.greaterThanOrEqualTo(need)) continue;
    const take = floorTo(min(source.amount, need.minus(found)), STEP);
    if (take.lessThanOrEqualTo(0)) continue;
    source.amount = source.amount.minus(take);
    found = found.plus(take);
    fundedFrom.push(source.label);
  }
  // Drop sources that were used up entirely.
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const r = rows[i];
    if (r !== existing && r.source === 'ENGINE' && r.amount.isZero() && sources.includes(r)) rows.splice(i, 1);
  }

  if (found.isZero()) return { allocations: rows, outcome: { kind: 'no_room', requested: desired } };

  const amount = current.plus(found);
  const explanation = amount.lessThan(desired)
    ? `Your goal "${input.goalName}" needs about ${formatMoney(desired)}/month; ${formatMoney(amount)} fits in this budget.`
    : `Saves ${formatMoney(amount)}/month toward "${input.goalName}". Added when the goal was saved.`;
  if (existing) {
    existing.amount = amount;
    existing.isSelected = true;
    existing.exclusionReason = null;
    existing.explanation = explanation;
  } else {
    rows.push({
      categoryId: input.goalCategoryId,
      categorySlug: 'goal_savings',
      savingsGoalId: input.goalId,
      label: `Goal: ${input.goalName}`,
      kind: 'SAVINGS',
      amount,
      suggestedAmount: amount,
      isMandatory: false,
      isSelected: true,
      exclusionReason: null,
      source: 'ENGINE',
      explanation,
      sortOrder: savingsSort(rows),
    });
  }
  return { allocations: rows, outcome: { kind: existing ? 'increased' : 'added', amount, requested: desired, fundedFrom } };
}

const nextSort = (rows: SyncAllocation[]) => Math.max(-1, ...rows.map((r) => r.sortOrder)) + 1;

/** Place a new goal row right after the last savings row, so it sits with the other savings. */
function savingsSort(rows: SyncAllocation[]): number {
  const lastSavings = rows.filter((r) => r.kind === 'SAVINGS').map((r) => r.sortOrder);
  if (!lastSavings.length) return nextSort(rows);
  const after = Math.max(...lastSavings);
  for (const r of rows) if (r.sortOrder > after) r.sortOrder += 1;
  return after + 1;
}
