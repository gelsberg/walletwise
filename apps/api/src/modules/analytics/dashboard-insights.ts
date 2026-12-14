/**
 * Plain-language dashboard insights, built only from the user's own records.
 *
 * Month-to-month comparisons are fair: this month so far is compared with last month up to the
 * same day, never a half-finished month against a whole one. Small changes are left out, so every
 * line is worth reading.
 */
export interface CategorySpend {
  categoryId: string;
  name: string;
  /** Spent this month up to the comparison day. */
  current: number;
  /** Spent last month up to the same day. */
  previous: number;
}

export interface GoalProgress {
  id: string;
  name: string;
  progressPercent: number;
  onTrack: boolean | null;
  remaining: number;
}

export interface InsightInput {
  monthLabel: string;
  previousLabel: string;
  /** Day of the month the comparison runs to (today for the current month, the last day for a past one). */
  asOfDay: number;
  isCurrentMonth: boolean;
  categories: CategorySpend[];
  goals: GoalProgress[];
  /** Categories with spending but no budget line, from the month snapshot. */
  unplanned: { categoryId: string; name: string; actual: number }[];
  hasBudget: boolean;
}

export interface Insight {
  id: string;
  tone: 'good' | 'warning' | 'info';
  text: string;
  link?: string;
}

const MIN_CHANGE = 500; // ignore swings smaller than this, in currency units
const MIN_PERCENT = 20;

export function buildInsights(input: InsightInput, money: (v: number) => string): Insight[] {
  const out: Insight[] = [];
  const when = input.isCurrentMonth ? `than at this point in ${input.previousLabel}` : `than in ${input.previousLabel}`;

  // 1. Overall pace against last month.
  const current = input.categories.reduce((s, c) => s + c.current, 0);
  const previous = input.categories.reduce((s, c) => s + c.previous, 0);
  if (previous > 0 && Math.abs(current - previous) >= MIN_CHANGE) {
    const pct = Math.round((Math.abs(current - previous) / previous) * 100);
    if (pct >= 10) {
      out.push({
        id: 'pace',
        tone: current > previous ? 'warning' : 'good',
        text: `You’ve spent ${pct}% ${current > previous ? 'more' : 'less'} ${when} (${money(current)} vs ${money(previous)}).`,
        link: '/transactions',
      });
    }
  }

  // 2. The categories that changed most, rises first.
  const changes = input.categories
    .filter((c) => c.previous > 0 && Math.abs(c.current - c.previous) >= MIN_CHANGE)
    .map((c) => ({ ...c, pct: Math.round(((c.current - c.previous) / c.previous) * 100) }))
    .filter((c) => Math.abs(c.pct) >= MIN_PERCENT)
    .sort((a, b) => Number(b.pct > 0) - Number(a.pct > 0) || Math.abs(b.current - b.previous) - Math.abs(a.current - a.previous));
  for (const c of changes.slice(0, 2)) {
    out.push({
      id: `category:${c.categoryId}`,
      tone: c.pct > 0 ? 'warning' : 'good',
      text:
        c.current <= 0
          ? `Nothing spent on ${c.name} yet, compared with ${money(c.previous)} ${input.isCurrentMonth ? `at this point in ${input.previousLabel}` : `in ${input.previousLabel}`}.`
          : `${c.name}: ${Math.abs(c.pct)}% ${c.pct > 0 ? 'more' : 'less'} ${when} (${money(c.current)}).`,
      link: '/transactions',
    });
  }

  // 3. Spending the budget didn't plan for.
  const unplanned = [...input.unplanned].filter((u) => u.actual >= MIN_CHANGE).sort((a, b) => b.actual - a.actual)[0];
  if (input.hasBudget && unplanned) {
    out.push({
      id: `unplanned:${unplanned.categoryId}`,
      tone: 'info',
      text: `${money(unplanned.actual)} went on ${unplanned.name}, which isn’t in your budget. Add it next month if it’s a regular cost.`,
      link: '/budget',
    });
  }

  // 4. The goal closest to done, or one that's falling behind.
  const behind = input.goals.filter((g) => g.onTrack === false).sort((a, b) => b.remaining - a.remaining)[0];
  const closest = input.goals.filter((g) => g.progressPercent >= 25 && g.progressPercent < 100).sort((a, b) => b.progressPercent - a.progressPercent)[0];
  if (behind) {
    out.push({ id: `goal:${behind.id}`, tone: 'warning', text: `“${behind.name}” is behind its target date. A bigger monthly amount or a later date would get it back on track.`, link: `/goals/${behind.id}` });
  } else if (closest) {
    out.push({
      id: `goal:${closest.id}`,
      tone: 'good',
      text: `You’re ${Math.round(closest.progressPercent)}% of the way to “${closest.name}”, with ${money(closest.remaining)} to go.`,
      link: `/goals/${closest.id}`,
    });
  }

  return out.slice(0, 4);
}

export interface UpcomingPayment {
  id: string;
  name: string;
  amount: number;
  /** YYYY-MM-DD */
  dueDate: string;
  source: 'recurring' | 'commitment';
}

/** Next date on or after `from` that falls on `day` of a month (clamped to short months). */
export function nextDueOn(day: number, from: Date): Date {
  const pick = (y: number, m: number) => new Date(Date.UTC(y, m, Math.min(day, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
  const thisMonth = pick(from.getUTCFullYear(), from.getUTCMonth());
  return thisMonth >= from ? thisMonth : pick(from.getUTCFullYear(), from.getUTCMonth() + 1);
}
