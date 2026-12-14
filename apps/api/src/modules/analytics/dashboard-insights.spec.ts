import { buildInsights, InsightInput, nextDueOn } from './dashboard-insights';

const money = (v: number) => `₹${Math.round(v)}`;
const base = (over: Partial<InsightInput> = {}): InsightInput => ({
  monthLabel: 'December 2026',
  previousLabel: 'November 2026',
  asOfDay: 15,
  isCurrentMonth: true,
  categories: [],
  goals: [],
  unplanned: [],
  hasBudget: true,
  ...over,
});

describe('dashboard insights', () => {
  it('compares spending with the same point last month', () => {
    const out = buildInsights(base({ categories: [{ categoryId: 'f', name: 'Food', current: 6000, previous: 4000 }] }), money);
    expect(out[0]).toMatchObject({ id: 'pace', tone: 'warning', text: 'You’ve spent 50% more than at this point in November 2026 (₹6000 vs ₹4000).' });
    expect(out[1].text).toBe('Food: 50% more than at this point in November 2026 (₹6000).');
  });

  it('praises spending less, and ignores small changes', () => {
    const out = buildInsights(
      base({ categories: [{ categoryId: 't', name: 'Transport', current: 1000, previous: 2000 }, { categoryId: 'm', name: 'Mobile', current: 900, previous: 800 }] }),
      money,
    );
    expect(out.map((i) => i.text)).toEqual(['You’ve spent 32% less than at this point in November 2026 (₹1900 vs ₹2800).', 'Transport: 50% less than at this point in November 2026 (₹1000).']);
    expect(out.every((i) => i.tone === 'good')).toBe(true);
  });

  it('says plainly when nothing has been spent in a category yet', () => {
    const out = buildInsights(base({ categories: [{ categoryId: 's', name: 'Shopping', current: 0, previous: 3900 }] }), money);
    expect(out[1].text).toBe('Nothing spent on Shopping yet, compared with ₹3900 at this point in November 2026.');
  });

  it('says nothing about pace without last month’s data', () => {
    expect(buildInsights(base({ categories: [{ categoryId: 'f', name: 'Food', current: 6000, previous: 0 }] }), money)).toEqual([]);
  });

  it('points out unplanned spending and goal progress', () => {
    const out = buildInsights(
      base({
        unplanned: [{ categoryId: 'tr', name: 'Travel', actual: 3200 }],
        goals: [{ id: 'g', name: 'Laptop', progressPercent: 70, onTrack: true, remaining: 24000 }],
      }),
      money,
    );
    expect(out.map((i) => i.text)).toEqual([
      '₹3200 went on Travel, which isn’t in your budget. Add it next month if it’s a regular cost.',
      'You’re 70% of the way to “Laptop”, with ₹24000 to go.',
    ]);
  });

  it('flags a goal that is falling behind before celebrating another', () => {
    const out = buildInsights(
      base({
        goals: [
          { id: 'a', name: 'Laptop', progressPercent: 90, onTrack: true, remaining: 1000 },
          { id: 'b', name: 'Bike', progressPercent: 10, onTrack: false, remaining: 80000 },
        ],
      }),
      money,
    );
    expect(out).toEqual([expect.objectContaining({ id: 'goal:b', tone: 'warning' })]);
  });

  it('finds the next due date, clamping to short months', () => {
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    expect(iso(nextDueOn(5, new Date('2026-12-15T00:00:00Z')))).toBe('2027-01-05');
    expect(iso(nextDueOn(20, new Date('2026-12-15T00:00:00Z')))).toBe('2026-12-20');
    expect(iso(nextDueOn(31, new Date('2027-02-10T00:00:00Z')))).toBe('2027-02-28');
  });
});
