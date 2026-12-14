import { describe, expect, it } from 'vitest';
import { buildTips } from '@/features/budget/month-guide';
import type { CategoryRow, MonthSnapshot } from '@/lib/types';

const cat = (slug: string, name: string, planned: number, actual: number): CategoryRow => ({
  categoryId: slug,
  name,
  slug,
  icon: '',
  color: '',
  planned: String(planned),
  actual: String(actual),
  remaining: String(planned - actual),
  percentUsed: planned ? (actual / planned) * 100 : null,
  status: actual > planned ? 'over' : actual / planned > 0.8 ? 'warning' : 'ok',
  transactionCount: 1,
});

function snapshot(categories: CategoryRow[], savings: MonthSnapshot['savings'] = []): MonthSnapshot {
  return {
    categories,
    savings,
    totals: { remainingExpenseBudget: String(categories.reduce((s, c) => s + Math.max(0, Number(c.remaining)), 0)) },
  } as unknown as MonthSnapshot;
}

const money = (v: number) => `₹${v}`;
const text = (t: { text: React.ReactNode }) => {
  const flat = (node: React.ReactNode): string =>
    node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(flat).join('') : flat((node as { props: { children: React.ReactNode } }).props.children);
  return flat(t.text);
};

describe('budget suggestions', () => {
  const midMonth = { phase: 'current' as const, daysLeft: 15, daysInMonth: 30 };

  it('says where to cover an overspend from, using the plan’s own names', () => {
    const tips = buildTips(snapshot([cat('food', 'Food & Groceries', 4000, 4600), cat('other', 'Other Expenses', 2000, 300)]), midMonth, money, new Map([['other', 'Flexible spending']]));
    expect(text(tips[0])).toBe('Food & Groceries is ₹600 over. Cover it from Flexible spending, which has ₹1700 left.');
  });

  it('warns when a day-to-day category is running ahead of the month, with a daily limit', () => {
    const tips = buildTips(snapshot([cat('shopping', 'Shopping', 3000, 2600)]), midMonth, money);
    expect(text(tips[0])).toContain('Shopping: 87% used with 15 days to go. Keep it to about ₹20 a day.');
  });

  it('reminds to move planned savings before they get spent', () => {
    const tips = buildTips(snapshot([cat('food', 'Food', 4000, 1000)], [{ key: 'a', label: 'Goal: New laptop', goalId: 'g1', planned: '4000', actual: '0', remaining: '4000' }]), midMonth, money);
    expect(text(tips[0])).toBe('Move ₹4000 to New laptop now, before it gets spent.');
    expect(tips[0].to).toBe('/goals/g1');
  });

  it('confirms when everything is on track', () => {
    const tips = buildTips(snapshot([cat('food', 'Food', 4000, 1500), cat('other', 'Other', 1500, 0)]), midMonth, money, new Map([['other', 'Flexible spending']]));
    expect(tips).toHaveLength(1);
    expect(text(tips[0])).toContain('You’re on track. Flexible spending has ₹1500 left: about ₹100 a day');
  });
});
