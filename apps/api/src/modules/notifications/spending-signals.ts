/**
 * Rules for "this expense looks unusual" and "this looks entered twice". Kept pure so they can be
 * tested without a database. Both are deliberately conservative: a false alarm costs trust.
 */

/** Fewer past expenses than this in a category and there's no "usual" to compare against. */
export const MIN_HISTORY = 5;
/** Days of history used to learn what's usual. */
export const HISTORY_DAYS = 90;
/** An expense must be at least this many times the usual amount. */
export const UNUSUAL_MULTIPLE = 3;
/** Two identical entries this close together are probably one purchase entered twice. */
export const DUPLICATE_WINDOW_MINUTES = 30;

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * An expense is unusual when it is at least 3× the category's typical (median) expense, bigger than
 * anything in the last 90 days, and the difference is meaningful: at least 2% of monthly income,
 * or 500 when income isn't known.
 */
export function unusualExpense(amount: number, history: number[], monthlyIncome: number | null): { typical: number } | null {
  if (history.length < MIN_HISTORY) return null;
  const typical = median(history);
  if (typical <= 0) return null;
  const minGap = monthlyIncome && monthlyIncome > 0 ? monthlyIncome * 0.02 : 500;
  if (amount < typical * UNUSUAL_MULTIPLE) return null;
  if (amount <= Math.max(...history)) return null;
  if (amount - typical < minGap) return null;
  return { typical: typical >= 100 ? Math.round(typical / 10) * 10 : Math.round(typical) };
}

export interface ExpenseFingerprint {
  categoryId: string;
  amount: number;
  date: string;
  description: string;
  createdAt: Date;
}

export function looksDuplicated(entry: ExpenseFingerprint, other: ExpenseFingerprint): boolean {
  return (
    entry.categoryId === other.categoryId &&
    entry.amount === other.amount &&
    entry.date === other.date &&
    entry.description.trim().toLowerCase() === other.description.trim().toLowerCase() &&
    Math.abs(entry.createdAt.getTime() - other.createdAt.getTime()) <= DUPLICATE_WINDOW_MINUTES * 60_000
  );
}

/** "Chrome on macOS" from a user-agent string; good enough to recognise your own device. */
export function describeDevice(userAgent: string | null | undefined): string {
  if (!userAgent) return 'an unknown device';
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null;
  const os = /iPhone|iPad|iPod/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X|Macintosh/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? 'an unknown device';
}
