import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { moneyField, optionalMoneyField, passwordRule, pastOrTodayDate } from './validation';

describe('moneyField', () => {
  const schema = moneyField();
  it('accepts amounts typed with commas and the rupee sign', () => {
    expect(schema.parse('₹1,25,000.50')).toBe('125000.50');
  });
  it('rejects zero, negatives and more than two decimals', () => {
    expect(schema.safeParse('0').success).toBe(false);
    expect(schema.safeParse('-10').success).toBe(false);
    expect(schema.safeParse('10.555').success).toBe(false);
    expect(schema.safeParse('').success).toBe(false);
  });
  it('optional variant allows blank', () => {
    expect(optionalMoneyField().parse('')).toBe('');
  });
});

describe('dates and passwords', () => {
  it('rejects future dates', () => {
    expect(pastOrTodayDate.safeParse('2999-01-01').success).toBe(false);
    expect(pastOrTodayDate.safeParse('2020-01-01').success).toBe(true);
  });
  it('requires a letter and a number', () => {
    const p = z.object({ p: passwordRule });
    expect(p.safeParse({ p: 'abcdefgh' }).success).toBe(false);
    expect(p.safeParse({ p: '12345678' }).success).toBe(false);
    expect(p.safeParse({ p: 'secret123' }).success).toBe(true);
  });
});
