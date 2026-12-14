import { Prisma } from '@prisma/client';

/**
 * All money arithmetic in Walletwise goes through Decimal (decimal.js, as shipped by Prisma).
 * Floating point numbers are never used for money.
 */
export const Decimal = Prisma.Decimal;
export type Decimal = Prisma.Decimal;

export type MoneyInput = Prisma.Decimal | string | number | null | undefined;

export const ZERO = new Decimal(0);

export function money(value: MoneyInput): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  if (value instanceof Decimal) return value;
  return new Decimal(value);
}

export function sum(values: MoneyInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(money(v)), new Decimal(0));
}

export function max(a: MoneyInput, b: MoneyInput): Decimal {
  const x = money(a);
  const y = money(b);
  return x.greaterThan(y) ? x : y;
}

export function min(a: MoneyInput, b: MoneyInput): Decimal {
  const x = money(a);
  const y = money(b);
  return x.lessThan(y) ? x : y;
}

/** Round down to a multiple of `step` (e.g. ₹100) — suggestions never round money up. */
export function floorTo(value: MoneyInput, step = 100): Decimal {
  const v = money(value);
  if (v.lessThanOrEqualTo(0)) return new Decimal(0);
  return v.dividedBy(step).floor().times(step);
}

/** Normalise to 2 decimal places using banker-safe half-up rounding. */
export function round2(value: MoneyInput): Decimal {
  return money(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/** Serialise for JSON responses: fixed 2dp string (e.g. "33000.00"). */
export function toMoneyString(value: MoneyInput): string {
  return round2(value).toFixed(2);
}

/** Percentage (0-100, 1dp) of part over whole; 0 when whole is 0. */
export function percent(part: MoneyInput, whole: MoneyInput): number {
  const w = money(whole);
  if (w.isZero()) return 0;
  return money(part).dividedBy(w).times(100).toDecimalPlaces(1).toNumber();
}

/** Monthly equivalent of an amount charged at a given frequency. */
export function monthlyEquivalent(
  amount: MoneyInput,
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
): Decimal {
  const a = money(amount);
  switch (frequency) {
    case 'WEEKLY':
      return round2(a.times(52).dividedBy(12));
    case 'QUARTERLY':
      return round2(a.dividedBy(3));
    case 'YEARLY':
      return round2(a.dividedBy(12));
    default:
      return round2(a);
  }
}

/** Indian-convention formatting for server-generated text (reports, assistant). */
export function formatINR(value: MoneyInput, currency = 'INR'): string {
  const v = round2(value);
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: v.isInteger() ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(v.toNumber());
  return formatted;
}
