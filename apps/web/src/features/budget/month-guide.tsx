import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CircleCheck, Lightbulb, PiggyBank, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress, Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { formatMoney, monthName, todayIso } from '@/lib/format';
import type { Allocation, BudgetPlan, BudgetVersion, CategoryRow, MonthSnapshot } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Day-to-day categories where a daily amount helps; fixed bills are paid once. */
const DAILY_SLUGS = new Set(['food', 'transport', 'dining', 'entertainment', 'shopping', 'other', 'travel', 'gifts']);
const FLEX_FIRST = ['other', 'shopping', 'entertainment', 'dining'];

type Timing = { phase: 'current'; daysLeft: number; daysInMonth: number } | { phase: 'past' } | { phase: 'future'; daysInMonth: number };

function timingFor(plan: Pick<BudgetPlan, 'year' | 'month'>): Timing {
  const [y, m, d] = todayIso().split('-').map(Number);
  const daysInMonth = new Date(plan.year, plan.month, 0).getDate();
  const here = y * 12 + m;
  const there = plan.year * 12 + plan.month;
  if (there < here) return { phase: 'past' };
  if (there > here) return { phase: 'future', daysInMonth };
  return { phase: 'current', daysLeft: daysInMonth - d + 1, daysInMonth };
}

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const roundDown = (v: number) => Math.max(0, Math.floor(v / 10) * 10);

interface Tip {
  tone: 'critical' | 'warning' | 'good' | 'info';
  text: React.ReactNode;
  to?: string;
  cta?: string;
}

/** Up to three concrete suggestions for the rest of the month, most urgent first. */
export function buildTips(snapshot: MonthSnapshot, timing: Timing, money: (v: number) => string, labels: Map<string, string> = new Map()): Tip[] {
  const tips: Tip[] = [];
  // Use the plan's own names (e.g. "Flexible spending") rather than raw category names.
  const cats = snapshot.categories.filter((c) => n(c.planned) > 0).map((c) => ({ ...c, name: labels.get(c.categoryId) ?? c.name }));
  const elapsed = timing.phase === 'current' ? 1 - (timing.daysLeft - 1) / timing.daysInMonth : timing.phase === 'past' ? 1 : 0;
  const withRoom = (exclude: string) =>
    [...cats]
      .filter((c) => c.categoryId !== exclude && n(c.remaining) > 0 && FLEX_FIRST.includes(c.slug))
      .sort((a, b) => FLEX_FIRST.indexOf(a.slug) - FLEX_FIRST.indexOf(b.slug) || n(b.remaining) - n(a.remaining))[0];

  for (const c of cats.filter((x) => x.status === 'over').sort((a, b) => n(a.remaining) - n(b.remaining))) {
    const over = -n(c.remaining);
    const source = withRoom(c.categoryId);
    tips.push({
      tone: 'critical',
      text: source ? (
        <>
          <b>{c.name}</b> is {money(over)} over. Cover it from <b>{source.name}</b>, which has {money(n(source.remaining))} left.
        </>
      ) : (
        <>
          <b>{c.name}</b> is {money(over)} over plan. Hold off on other optional spending this month.
        </>
      ),
    });
  }

  if (timing.phase === 'current') {
    for (const c of cats) {
      if (!DAILY_SLUGS.has(c.slug) || c.status === 'over' || n(c.remaining) <= 0) continue;
      const used = n(c.actual) / n(c.planned);
      if (used > elapsed + 0.2 && used >= 0.5) {
        tips.push({
          tone: 'warning',
          text: (
            <>
              <b>{c.name}</b>: {Math.round(used * 100)}% used with {timing.daysLeft} days to go. Keep it to about {money(roundDown(n(c.remaining) / timing.daysLeft))} a day.
            </>
          ),
        });
      }
    }
    // Savings that should already have been moved: money left in the account tends to get spent.
    const unsaved = snapshot.savings.filter((s) => n(s.remaining) > 0).sort((a, b) => n(b.remaining) - n(a.remaining))[0];
    if (unsaved && elapsed > 0.15) {
      tips.push({
        tone: 'info',
        text: (
          <>
            Move {money(n(unsaved.remaining))} to <b>{unsaved.label.replace(/^Goal: /, '')}</b> now, before it gets spent.
          </>
        ),
        to: unsaved.goalId ? `/goals/${unsaved.goalId}` : '/goals',
        cta: 'Record it',
      });
    }
  }

  if (!tips.length && timing.phase === 'current') {
    const flex = cats.find((c) => c.slug === 'other');
    const left = n(snapshot.totals.remainingExpenseBudget);
    tips.push({
      tone: 'good',
      text:
        flex && n(flex.remaining) > 0 ? (
          <>
            You’re on track. <b>{flex.name}</b> has {money(n(flex.remaining))} left: about {money(roundDown(n(flex.remaining) / timing.daysLeft))} a day for treats and surprises.
          </>
        ) : (
          <>You’re on track, with {money(left)} of planned spending left for the month.</>
        ),
    });
  }
  return tips.slice(0, 3);
}

const TIP_STYLE = {
  critical: { icon: TriangleAlert, cls: 'text-critical' },
  warning: { icon: TriangleAlert, cls: 'text-warning' },
  good: { icon: CircleCheck, cls: 'text-good' },
  info: { icon: PiggyBank, cls: 'text-iris-strong' },
} as const;

export function usePlanSnapshot(plan: Pick<BudgetPlan, 'year' | 'month'>) {
  return useQuery({ queryKey: ['portfolio', plan.year, plan.month], queryFn: () => api<MonthSnapshot>(`/portfolio/${plan.year}/${plan.month}`) });
}

/** "How much is left, per day, and what to do about it" for an approved month. */
export function MonthGuide({ plan, version, currency }: { plan: BudgetPlan; version: BudgetVersion; currency: string }) {
  const snapshot = usePlanSnapshot(plan);
  if (snapshot.isPending) return <Skeleton className="h-44 rounded-xl" />;
  if (snapshot.isError) return null;
  const s = snapshot.data;
  const money = (v: number) => formatMoney(v, { currency });
  const timing = timingFor(plan);
  const planned = n(s.totals.plannedExpenses);
  const spent = n(s.totals.actualExpenses);
  const left = n(s.totals.remainingExpenseBudget);
  const labels = new Map<string, string>();
  for (const a of version.allocations) if (a.isSelected && a.kind === 'EXPENSE' && !labels.has(a.category.id)) labels.set(a.category.id, a.label);
  const tips = buildTips(s, timing, money, labels);

  return (
    <Card>
      <CardContent className="grid gap-5 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            {timing.phase === 'current' && (
              <>
                <p className="text-sm text-muted-foreground">Left to spend in {monthName(plan.month)}</p>
                <p className="tabular mt-1 text-3xl font-semibold tracking-tight">{money(left)}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  About <span className="font-medium text-foreground">{money(roundDown(left / timing.daysLeft))} a day</span> for the next {timing.daysLeft} {timing.daysLeft === 1 ? 'day' : 'days'}
                </p>
              </>
            )}
            {timing.phase === 'past' && (
              <>
                <p className="text-sm text-muted-foreground">{monthName(plan.month)} is over</p>
                <p className="tabular mt-1 text-3xl font-semibold tracking-tight">
                  {money(spent)} <span className="text-base font-normal text-muted-foreground">spent of {money(planned)}</span>
                </p>
              </>
            )}
            {timing.phase === 'future' && (
              <>
                <p className="text-sm text-muted-foreground">Planned spending for {monthName(plan.month)}</p>
                <p className="tabular mt-1 text-3xl font-semibold tracking-tight">{money(planned)}</p>
                <p className="mt-1 text-sm text-muted-foreground">About {money(roundDown(planned / timing.daysInMonth))} a day once the month starts</p>
              </>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:text-right">
            <dt className="text-muted-foreground">Spent</dt>
            <dd className="tabular font-medium">{money(spent)} of {money(planned)}</dd>
            <dt className="text-muted-foreground">Saved</dt>
            <dd className="tabular font-medium">
              {money(n(s.totals.actualSavings) + n(s.totals.actualInvestments))} of {money(n(s.totals.plannedSavings) + n(s.totals.plannedInvestments))}
            </dd>
          </dl>
        </div>
        <Progress value={planned ? (spent / planned) * 100 : 0} tone={spent > planned ? 'critical' : 'primary'} label="Share of planned spending used" />
        {tips.length > 0 && (
          <ul className="grid gap-2.5 border-t pt-4" aria-label="Suggestions">
            {tips.map((t, i) => {
              const { icon: Icon, cls } = TIP_STYLE[t.tone];
              return (
                <li key={i} className="flex items-start gap-2.5 text-sm">
                  <Icon className={cn('mt-0.5 size-4 shrink-0', cls)} aria-hidden />
                  <span className="flex-1">{t.text}</span>
                  {t.to && (
                    <Link to={t.to} className="inline-flex shrink-0 items-center gap-1 font-medium text-iris-strong underline-offset-4 hover:underline">
                      {t.cta} <ArrowRight className="size-3.5" />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** The approved plan's rows, each with how much of it is used and what's left. */
export function AllocationProgressList({ plan, version, currency }: { plan: BudgetPlan; version: BudgetVersion; currency: string }) {
  const snapshot = usePlanSnapshot(plan);
  const money = (v: number) => formatMoney(v, { currency });
  const timing = timingFor(plan);
  const byCategory = new Map<string, CategoryRow>((snapshot.data?.categories ?? []).map((c) => [c.categoryId, c]));
  const bySavingsRow = new Map((snapshot.data?.savings ?? []).map((r) => [r.key, r]));
  const selected = version.allocations.filter((a) => a.isSelected);
  const excluded = version.allocations.filter((a) => !a.isSelected);
  const groups: { title: string; rows: Allocation[] }[] = [
    { title: 'Commitments & essentials', rows: selected.filter((a) => a.kind === 'EXPENSE' && (a.isMandatory || a.source === 'COMMITMENT')) },
    { title: 'Savings & investments', rows: selected.filter((a) => a.kind !== 'EXPENSE') },
    { title: 'Spending money', rows: selected.filter((a) => a.kind === 'EXPENSE' && !a.isMandatory && a.source !== 'COMMITMENT') },
  ].filter((g) => g.rows.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your plan</CardTitle>
        <CardDescription>
          Spending is matched to your expenses as you add them. <Link className="font-medium text-iris-strong underline-offset-4 hover:underline" to={`/transactions`}>Add an expense</Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {groups.map((g) => (
          <section key={g.title}>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.title}</h3>
            <ul className="divide-y">
              {g.rows.map((a) => {
                const planned = n(a.amount);
                const isSaving = a.kind !== 'EXPENSE';
                const savingRow = isSaving ? bySavingsRow.get(a.id) : undefined;
                const cat = !isSaving ? byCategory.get(a.category.id) : undefined;
                // Several rows can share a category (e.g. two commitments); the category totals then cover them together.
                const used = isSaving ? n(savingRow?.actual) : n(cat?.actual);
                const catPlanned = isSaving ? planned : n(cat?.planned) || planned;
                const remaining = catPlanned - used;
                const over = remaining < 0;
                const daily = !isSaving && timing.phase === 'current' && DAILY_SLUGS.has(a.category.slug) && remaining > 0;
                let status: string;
                if (isSaving) status = used >= planned ? 'Done for this month' : `${money(used)} of ${money(planned)} moved`;
                else if (over) status = `${money(-remaining)} over`;
                else if (a.isMandatory && used >= catPlanned) status = 'Paid';
                else if (daily) status = `${money(remaining)} left · about ${money(roundDown(remaining / (timing as { daysLeft: number }).daysLeft))}/day`;
                else status = used > 0 ? `${money(remaining)} left` : a.isMandatory ? 'Not paid yet' : `${money(remaining)} left`;
                return (
                  <li key={a.id} className="flex items-center gap-3 py-3">
                    <CategoryIcon icon={a.category.icon} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="truncate text-sm font-medium">{a.label}</p>
                        <p className="tabular shrink-0 text-sm font-semibold">{money(planned)}</p>
                      </div>
                      <Progress
                        className="mt-1.5 h-1.5"
                        value={catPlanned ? (used / catPlanned) * 100 : 0}
                        tone={over ? 'critical' : isSaving && used >= planned ? 'good' : 'primary'}
                        label={`${a.label} used`}
                      />
                      <p className={cn('mt-1 text-xs', over ? 'font-medium text-critical' : 'text-muted-foreground')}>{snapshot.data ? status : ' '}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {excluded.length > 0 && (
          <div className="rounded-lg bg-muted/60 p-3 text-sm">
            <p className="font-medium">Left out this month</p>
            <ul className="mt-1 text-muted-foreground">
              {excluded.map((a) => (
                <li key={a.id}>
                  {a.label}
                  {a.exclusionReason && ` — ${a.exclusionReason}`}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Lightbulb className="mt-px size-3.5 shrink-0" aria-hidden />
          Unspent money only counts as savings once you move it to a goal.
        </p>
      </CardContent>
    </Card>
  );
}
