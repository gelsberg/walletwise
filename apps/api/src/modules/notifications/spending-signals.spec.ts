import { describeDevice, looksDuplicated, median, unusualExpense } from './spending-signals';

describe('spending signals', () => {
  const usual = [400, 450, 500, 520, 600, 380];

  it('takes the median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });

  it('flags an expense far above the usual amount', () => {
    expect(unusualExpense(4000, usual, 50000)).toEqual({ typical: 480 });
  });

  it('needs enough history to know what is usual', () => {
    expect(unusualExpense(4000, usual.slice(0, 4), 50000)).toBeNull();
  });

  it('ignores amounts that are not much bigger than usual', () => {
    expect(unusualExpense(1200, usual, 50000)).toBeNull();
  });

  it('ignores an expense no bigger than one already seen', () => {
    expect(unusualExpense(4000, [...usual, 4500], 50000)).toBeNull();
  });

  it('ignores small differences relative to income', () => {
    // 3× and above the max, but only 1,020 more than usual: under 2% of 1,00,000.
    expect(unusualExpense(1500, usual, 100000)).toBeNull();
    // Without income the floor is 500.
    expect(unusualExpense(1500, usual, null)).toEqual({ typical: 480 });
  });

  it('spots the same expense entered twice within 30 minutes', () => {
    const a = { categoryId: 'c', amount: 250, date: '2026-12-15', description: 'Swiggy', createdAt: new Date('2026-12-15T10:00:00Z') };
    expect(looksDuplicated(a, { ...a, description: ' swiggy ', createdAt: new Date('2026-12-15T10:05:00Z') })).toBe(true);
    expect(looksDuplicated(a, { ...a, createdAt: new Date('2026-12-15T11:00:00Z') })).toBe(false);
    expect(looksDuplicated(a, { ...a, amount: 260, createdAt: new Date('2026-12-15T10:05:00Z') })).toBe(false);
  });

  it('names devices in plain words', () => {
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('Chrome on macOS');
    expect(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('Edge on Windows');
    expect(describeDevice(null)).toBe('an unknown device');
  });
});
