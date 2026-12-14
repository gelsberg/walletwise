import { describe, expect, it } from 'vitest';
import { formatCompact, formatMoney, shiftMonth } from './format';

describe('formatMoney (Indian conventions)', () => {
  it('uses lakh/crore digit grouping', () => {
    expect(formatMoney('125000')).toBe('₹1,25,000');
    expect(formatMoney('10000000.00')).toBe('₹1,00,00,000');
  });
  it('shows paise only when present', () => {
    expect(formatMoney('1499.50')).toBe('₹1,499.50');
    expect(formatMoney('33000.00')).toBe('₹33,000');
  });
  it('formats negatives and signed deltas', () => {
    expect(formatMoney('-300')).toBe('-₹300');
    expect(formatMoney('5000', { signed: true })).toBe('+₹5,000');
  });
  it('renders missing values as a dash', () => {
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney('abc')).toBe('—');
  });
});

describe('formatCompact', () => {
  it('abbreviates thousands, lakhs and crores', () => {
    expect(formatCompact(12000)).toBe('₹12K');
    expect(formatCompact(150000)).toBe('₹1.5L');
    expect(formatCompact(32000000)).toBe('₹3.2Cr');
  });
});

describe('shiftMonth', () => {
  it('wraps across years', () => {
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
  });
});
