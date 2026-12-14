import { Decimal, sum } from '../../../common/utils/money';
import { SyncAllocation, syncGoalAllocation } from './goal-sync';

const d = (v: number) => new Decimal(v);
const fmt = (x: Decimal) => `₹${x.toString()}`;

function row(label: string, amount: number, extra: Partial<SyncAllocation> = {}): SyncAllocation {
  return {
    categoryId: `cat-${label}`,
    categorySlug: label.toLowerCase(),
    savingsGoalId: null,
    label,
    kind: 'EXPENSE',
    amount: d(amount),
    suggestedAmount: d(amount),
    isMandatory: false,
    isSelected: true,
    exclusionReason: null,
    source: 'ENGINE',
    explanation: null,
    sortOrder: 0,
    ...extra,
  };
}

const base = () => [
  row('Rent', 10000, { isMandatory: true, source: 'COMMITMENT', categorySlug: 'housing', sortOrder: 0 }),
  row('Emergency Savings', 3000, { kind: 'SAVINGS', categorySlug: 'emergency_fund', sortOrder: 1 }),
  row('Entertainment', 2000, { categorySlug: 'entertainment', sortOrder: 2 }),
  row('Flexible spending', 4000, { categorySlug: 'other', sortOrder: 3 }),
];
const goal = { goalId: 'g1', goalName: 'Laptop', goalCategoryId: 'cat-goal', flexibleCategoryId: 'cat-other' };
const selected = (rows: SyncAllocation[]) => sum(rows.filter((r) => r.isSelected).map((r) => r.amount));

describe('syncGoalAllocation', () => {
  it('funds a new goal from unallocated money first, then flexible spending, never from commitments', () => {
    // income 20,000; allocated 19,000 → 1,000 unallocated
    const { allocations, outcome } = syncGoalAllocation(base(), d(20000), { ...goal, monthly: d(3000) }, fmt);
    expect(outcome).toMatchObject({ kind: 'added', fundedFrom: ['money not yet allocated', 'Flexible spending'] });
    expect(allocations.find((a) => a.savingsGoalId === 'g1')?.amount.toString()).toBe('3000');
    expect(allocations.find((a) => a.label === 'Flexible spending')?.amount.toString()).toBe('2000');
    expect(allocations.find((a) => a.label === 'Rent')?.amount.toString()).toBe('10000');
    expect(allocations.find((a) => a.label === 'Entertainment')?.amount.toString()).toBe('2000');
    expect(selected(allocations).toString()).toBe('20000');
  });

  it('places the goal next to the other savings rows', () => {
    const { allocations } = syncGoalAllocation(base(), d(20000), { ...goal, monthly: d(1000) }, fmt);
    const order = [...allocations].sort((a, b) => a.sortOrder - b.sortOrder).map((a) => a.label);
    expect(order).toEqual(['Rent', 'Emergency Savings', 'Goal: Laptop', 'Entertainment', 'Flexible spending']);
  });

  it('funds only what fits and says so', () => {
    const { allocations, outcome } = syncGoalAllocation(base(), d(20000), { ...goal, monthly: d(8000) }, fmt);
    expect(outcome).toMatchObject({ kind: 'added' });
    expect(allocations.find((a) => a.savingsGoalId === 'g1')?.amount.toString()).toBe('5000');
    expect(allocations.find((a) => a.label === 'Flexible spending')).toBeUndefined();
    expect(allocations.find((a) => a.savingsGoalId === 'g1')?.explanation).toContain('fits in this budget');
  });

  it('reports no room when nothing can be moved', () => {
    const rows = base().filter((r) => r.label !== 'Flexible spending');
    const { outcome } = syncGoalAllocation(rows, d(15000), { ...goal, monthly: d(2000) }, fmt);
    expect(outcome).toEqual({ kind: 'no_room', requested: d(2000) });
  });

  it('returns a removed goal’s money to flexible spending', () => {
    const rows = [...base(), row('Goal: Laptop', 2500, { kind: 'SAVINGS', savingsGoalId: 'g1', categorySlug: 'goal_savings' })];
    const { allocations, outcome } = syncGoalAllocation(rows, d(22000), { ...goal, monthly: null }, fmt);
    expect(outcome).toMatchObject({ kind: 'removed', freed: d(2500) });
    expect(allocations.find((a) => a.savingsGoalId === 'g1')).toBeUndefined();
    expect(allocations.find((a) => a.label === 'Flexible spending')?.amount.toString()).toBe('6500');
  });

  it('does nothing when the goal already has the right amount', () => {
    const rows = [...base(), row('Goal: Laptop', 2000, { kind: 'SAVINGS', savingsGoalId: 'g1', categorySlug: 'goal_savings' })];
    expect(syncGoalAllocation(rows, d(21000), { ...goal, monthly: d(2000) }, fmt).outcome).toEqual({ kind: 'unchanged' });
  });
});
