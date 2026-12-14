import { buildHistory, categoryMatchesKind, isStale, monthlyChange } from './net-worth-rules';

describe('net worth rules', () => {
  it('only allows asset categories on assets and liability categories on liabilities', () => {
    expect(categoryMatchesKind('ASSET', 'CASH')).toBe(true);
    expect(categoryMatchesKind('ASSET', 'HOME_LOAN')).toBe(false);
    expect(categoryMatchesKind('LIABILITY', 'CREDIT_CARD')).toBe(true);
    expect(categoryMatchesKind('LIABILITY', 'GOLD')).toBe(false);
  });

  it('flags values not updated for more than 90 days', () => {
    const today = new Date('2026-12-15T00:00:00Z');
    expect(isStale(new Date('2026-09-16T00:00:00Z'), today)).toBe(false);
    expect(isStale(new Date('2026-09-01T00:00:00Z'), today)).toBe(true);
  });

  it('carries totals forward through months without changes', () => {
    const history = buildHistory(
      [
        { year: 2026, month: 9, assets: 100000, liabilities: 40000 },
        { year: 2026, month: 12, assets: 130000, liabilities: 35000 },
      ],
      { year: 2026, month: 12 },
    );
    expect(history.map((h) => [h.month, h.netWorth])).toEqual([
      [9, 60000],
      [10, 60000],
      [11, 60000],
      [12, 95000],
    ]);
    expect(monthlyChange(history)).toEqual({ amount: 35000, since: 'November 2026' });
  });

  it('keeps only the last 12 months and seeds them from an older snapshot', () => {
    const history = buildHistory([{ year: 2025, month: 1, assets: 50000, liabilities: 0 }], { year: 2026, month: 12 });
    expect(history).toHaveLength(12);
    expect(history[0]).toMatchObject({ year: 2026, month: 1, netWorth: 50000 });
  });

  it('has no change to report in the first month', () => {
    const history = buildHistory([{ year: 2026, month: 12, assets: 1000, liabilities: 0 }], { year: 2026, month: 12 });
    expect(history).toHaveLength(1);
    expect(monthlyChange(history)).toBeNull();
    expect(buildHistory([], { year: 2026, month: 12 })).toEqual([]);
  });
});
