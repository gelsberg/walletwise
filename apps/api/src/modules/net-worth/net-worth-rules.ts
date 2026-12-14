import { NetWorthCategory, NetWorthKind } from '@prisma/client';
import { addMonths, compareYearMonth, monthKey, monthLabel, YearMonth } from '../../common/utils/period';

export const ASSET_CATEGORIES: NetWorthCategory[] = ['CASH', 'INVESTMENTS', 'RETIREMENT', 'PROPERTY', 'VEHICLE', 'GOLD', 'OTHER_ASSET'];
export const LIABILITY_CATEGORIES: NetWorthCategory[] = ['HOME_LOAN', 'VEHICLE_LOAN', 'PERSONAL_LOAN', 'EDUCATION_LOAN', 'CREDIT_CARD', 'OTHER_LIABILITY'];

/** Most items people track; well past this the list stops being useful. */
export const MAX_ITEMS = 100;
/** A value older than this is flagged so the user can refresh it. */
export const STALE_AFTER_DAYS = 90;

export function categoryMatchesKind(kind: NetWorthKind, category: NetWorthCategory): boolean {
  return (kind === 'ASSET' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES).includes(category);
}

export function isStale(valuedOn: Date, today: Date): boolean {
  return (today.getTime() - valuedOn.getTime()) / 86_400_000 > STALE_AFTER_DAYS;
}

export interface SnapshotRow extends YearMonth {
  assets: number;
  liabilities: number;
}

export interface HistoryPoint extends YearMonth {
  label: string;
  assets: number;
  liabilities: number;
  netWorth: number;
}

/**
 * One point per month from the first snapshot (at most `months` back) to `current`. A month without
 * a snapshot had no changes, so it carries the previous month's totals forward.
 */
export function buildHistory(snapshots: SnapshotRow[], current: YearMonth, months = 12): HistoryPoint[] {
  const sorted = [...snapshots].sort((a, b) => compareYearMonth(a, b));
  if (!sorted.length) return [];
  const windowStart = addMonths(current, -(months - 1));
  const first = compareYearMonth(sorted[0], windowStart) > 0 ? sorted[0] : windowStart;
  const byKey = new Map(sorted.map((s) => [monthKey(s), s]));
  // The latest snapshot before the window seeds the carry-forward.
  let carry: SnapshotRow | undefined = [...sorted].reverse().find((s) => compareYearMonth(s, first) < 0);
  const points: HistoryPoint[] = [];
  for (let ym: YearMonth = { year: first.year, month: first.month }; compareYearMonth(ym, current) <= 0; ym = addMonths(ym, 1)) {
    carry = byKey.get(monthKey(ym)) ?? carry;
    if (!carry) continue;
    points.push({
      year: ym.year,
      month: ym.month,
      label: monthLabel(ym, true),
      assets: carry.assets,
      liabilities: carry.liabilities,
      netWorth: round2(carry.assets - carry.liabilities),
    });
  }
  return points;
}

/** Change in net worth since the previous month, or null when there's no earlier month to compare. */
export function monthlyChange(history: HistoryPoint[]): { amount: number; since: string } | null {
  if (history.length < 2) return null;
  const [prev, last] = history.slice(-2);
  return { amount: round2(last.netWorth - prev.netWorth), since: monthLabel(prev) };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
