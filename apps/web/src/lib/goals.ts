/**
 * Months left to reach a goal, counting the current month (same rule as the server's goal progress):
 * from December 2026 to a September 2027 date is 10 months. Minimum 1.
 */
export function monthsToTarget(dateIso: string, todayIso: string): number {
  const [ty, tm] = dateIso.split('-').map(Number);
  const [y, m] = todayIso.split('-').map(Number);
  return Math.max(1, (ty - y) * 12 + (tm - m) + 1);
}

/** Monthly amount needed, rounded up to the next 100, or null if it can't be worked out. */
export function suggestedMonthly(target: number, saved: number, dateIso: string, todayIso: string): { amount: number; months: number; remaining: number } | null {
  if (!(target > 0) || !dateIso || dateIso <= todayIso) return null;
  const remaining = Math.max(0, target - (saved > 0 ? saved : 0));
  if (remaining <= 0) return null;
  const months = monthsToTarget(dateIso, todayIso);
  return { amount: Math.ceil(remaining / months / 100) * 100, months, remaining };
}
