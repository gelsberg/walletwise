/**
 * Calendar helpers. Dates for financial records are stored as SQL DATE values (UTC midnight),
 * and each record also carries (year, month) for period queries.
 */

export interface YearMonth {
  year: number;
  month: number; // 1-12
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

/** Parse YYYY-MM-DD into a UTC-midnight Date. Throws on invalid input. */
export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid date "${value}", expected YYYY-MM-DD`);
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) {
    throw new Error(`Invalid calendar date "${value}"`);
  }
  return date;
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function yearMonthOf(date: Date): YearMonth {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

/** Today's calendar date in the given IANA time zone, as a UTC-midnight Date. */
export function todayInZone(timeZone = 'Asia/Kolkata', now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parseDateOnly(parts);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthStart(year: number, month: number): Date {
  return new Date(Date.UTC(year, month - 1, 1));
}

export function monthEnd(year: number, month: number): Date {
  return new Date(Date.UTC(year, month - 1, daysInMonth(year, month)));
}

export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const index = ym.year * 12 + (ym.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function compareYearMonth(a: YearMonth, b: YearMonth): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

/** Inclusive list of months from `from` to `to`. */
export function monthsBetween(from: YearMonth, to: YearMonth): YearMonth[] {
  const result: YearMonth[] = [];
  let cursor = { ...from };
  while (compareYearMonth(cursor, to) <= 0) {
    result.push(cursor);
    cursor = addMonths(cursor, 1);
    if (result.length > 600) break; // hard safety stop (50 years)
  }
  return result;
}

export function monthKey(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month).padStart(2, '0')}`;
}

export function monthLabel(ym: YearMonth, short = false): string {
  return `${(short ? MONTH_SHORT : MONTH_NAMES)[ym.month - 1]} ${ym.year}`;
}

/** Prisma `where` fragment matching (year, month) pairs in an inclusive month range. */
export function monthRangeWhere(from: YearMonth, to: YearMonth) {
  const months = monthsBetween(from, to);
  return { OR: months.map((m) => ({ year: m.year, month: m.month })) };
}

/**
 * Indian financial year: April (year) to March (year + 1). `fyStartYear` 2025 = FY 2025-26.
 */
export function financialYearRange(fyStartYear: number): { from: YearMonth; to: YearMonth } {
  return { from: { year: fyStartYear, month: 4 }, to: { year: fyStartYear + 1, month: 3 } };
}

export function financialYearOf(ym: YearMonth): number {
  return ym.month >= 4 ? ym.year : ym.year - 1;
}

export function financialYearLabel(fyStartYear: number): string {
  return `FY ${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`;
}

export type PeriodPreset =
  | 'this_month'
  | 'previous_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_year'
  | 'this_financial_year'
  | 'custom';

/** Resolve a dashboard date filter into an inclusive month range. */
export function resolvePeriod(
  preset: PeriodPreset,
  today: Date,
  custom?: { from?: YearMonth; to?: YearMonth },
): { from: YearMonth; to: YearMonth } {
  const current = yearMonthOf(today);
  switch (preset) {
    case 'previous_month': {
      const prev = addMonths(current, -1);
      return { from: prev, to: prev };
    }
    case 'last_3_months':
      return { from: addMonths(current, -2), to: current };
    case 'last_6_months':
      return { from: addMonths(current, -5), to: current };
    case 'this_year':
      return { from: { year: current.year, month: 1 }, to: current };
    case 'this_financial_year': {
      const fy = financialYearOf(current);
      return { from: { year: fy, month: 4 }, to: current };
    }
    case 'custom': {
      if (!custom?.from || !custom?.to) throw new Error('Custom period requires from and to');
      if (compareYearMonth(custom.from, custom.to) > 0) throw new Error('"from" must be before "to"');
      return { from: custom.from, to: custom.to };
    }
    default:
      return { from: current, to: current };
  }
}
