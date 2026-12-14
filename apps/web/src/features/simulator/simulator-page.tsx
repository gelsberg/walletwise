import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, FlaskConical, Lightbulb, Loader2, Minus, Plus, RotateCcw } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { ChartCard } from '@/components/charts/chart-card';
import { SERIES, TrendAreaChart } from '@/components/charts/charts';
import { EmptyState, ErrorState, Field, HealthBadge, MonthPicker, PageHeader, StatCard } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataCell as Cell } from '@/components/ui/data-table';
import { Input, NativeSelect } from '@/components/ui/input';
import { Alert, Skeleton } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCategories } from '@/hooks/use-categories';
import { useMonthParam } from '@/hooks/use-month';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import type { Goal, SavingsProjection, SimFigures, SimulationResult } from '@/lib/types';
import { cn } from '@/lib/utils';
import { cleanMoney } from '@/lib/validation';

const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const HEALTH_LABEL = { HEALTHY: 'Healthy', WATCH: 'Needs attention', AT_RISK: 'At risk' } as const;
const toHealth = (h: SimFigures['health']) => ({ status: h, label: HEALTH_LABEL[h], score: null });

function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** '' → fine (not set); otherwise must be a positive amount with up to 2 decimals. */
function amountError(v: string, label = 'Amount') {
  if (!v.trim()) return undefined;
  return AMOUNT.test(cleanMoney(v)) ? undefined : `${label} must be an amount like 5000`;
}

export function SimulatorPage() {
  const [tab, setTab] = React.useState('budget');
  const [month, setMonth] = useMonthParam();
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <PageHeader
        title="What-if simulator"
        description="Try a decision before you make it. Nothing here changes your budget or expenses."
        actions={
          <>
            {tab === 'budget' && <MonthPicker value={month} onChange={setMonth} />}
            <TabsList>
              <TabsTrigger value="budget">Budget scenario</TabsTrigger>
              <TabsTrigger value="savings">Savings projection</TabsTrigger>
            </TabsList>
          </>
        }
      />
      <TabsContent value="budget" className="mt-0">
        <BudgetSimulator month={month} />
      </TabsContent>
      <TabsContent value="savings" className="mt-0">
        <SavingsSimulator />
      </TabsContent>
    </Tabs>
  );
}

/* ───────────────────────── Budget scenario ───────────────────────── */

type Dir = 'up' | 'down';
interface Change {
  dir: Dir;
  amount: string;
}
const NO_CHANGE: Change = { dir: 'up', amount: '' };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t px-5 py-4 first:border-t-0">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** Increase / Decrease switch plus an amount, so nobody has to type a minus sign. */
function ChangeInput({ id, label, value, onChange, upLabel = 'Increase', downLabel = 'Decrease', invalid }: { id: string; label?: string; value: Change; onChange: (c: Change) => void; upLabel?: string; downLabel?: string; invalid?: boolean }) {
  return (
    <div className="grid grid-cols-[auto_1fr] gap-2">
      <div className="inline-flex h-10 items-center gap-0.5 rounded-full bg-canvas-deep p-1" role="group" aria-label="Direction">
        {(
          [
            ['up', upLabel, Plus],
            ['down', downLabel, Minus],
          ] as const
        ).map(([dir, label, Icon]) => (
          <button
            key={dir}
            type="button"
            aria-pressed={value.dir === dir}
            aria-label={label}
            title={label}
            onClick={() => onChange({ ...value, dir })}
            className={cn(
              'inline-flex h-full items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              value.dir === dir && 'bg-card text-foreground shadow-[0_1px_2px_rgba(61,18,54,0.1),0_0_0_1px_rgba(61,18,54,0.05)]',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>
      <MoneyInput id={id} aria-label={label} value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} placeholder="0" aria-invalid={invalid || undefined} />
    </div>
  );
}

function BudgetSimulator({ month }: { month: { year: number; month: number } }) {
  const categories = useCategories('EXPENSE');
  const goals = useQuery({ queryKey: ['goals', 'ACTIVE'], queryFn: () => api<{ items: Goal[] }>('/goals', { query: { status: 'ACTIVE' } }) });
  const [salary, setSalary] = React.useState<Change>(NO_CHANGE);
  const [rent, setRent] = React.useState<Change>(NO_CHANGE);
  const [categoryId, setCategoryId] = React.useState('');
  const [category, setCategory] = React.useState<Change>({ dir: 'down', amount: '' });
  const [extraSavings, setExtraSavings] = React.useState('');
  const [focusGoalId, setFocusGoalId] = React.useState('');
  const [purchase, setPurchase] = React.useState('');
  const [purchaseLabel, setPurchaseLabel] = React.useState('');

  const errors = {
    salary: amountError(salary.amount),
    rent: amountError(rent.amount),
    category: amountError(category.amount) ?? (category.amount.trim() && !categoryId ? 'Choose the category to change' : undefined),
    extraSavings: amountError(extraSavings),
    purchase: amountError(purchase, 'Cost'),
  };
  const valid = Object.values(errors).every((e) => !e);
  const signed = (c: Change) => (c.amount.trim() && Number(cleanMoney(c.amount)) !== 0 ? `${c.dir === 'down' ? '-' : ''}${cleanMoney(c.amount)}` : undefined);
  const positive = (v: string) => (v.trim() && Number(cleanMoney(v)) > 0 ? cleanMoney(v) : undefined);

  const body = {
    ...month,
    salaryChange: signed(salary),
    rentChange: signed(rent),
    categoryChanges: categoryId && signed(category) ? [{ categoryId, change: signed(category) }] : undefined,
    extraMonthlySavings: positive(extraSavings),
    oneTimePurchase: positive(purchase) ? { amount: positive(purchase), label: purchaseLabel.trim() || undefined } : undefined,
    focusGoalId: positive(extraSavings) && focusGoalId ? focusGoalId : undefined,
  };
  const hasChanges = Boolean(body.salaryChange || body.rentChange || body.categoryChanges || body.extraMonthlySavings || body.oneTimePurchase);
  // Results follow the form as you type; an invalid field keeps the last good result on screen.
  const [lastValid, setLastValid] = React.useState(body);
  const bodyKey = JSON.stringify(body);
  React.useEffect(() => {
    if (valid) setLastValid(JSON.parse(bodyKey));
  }, [bodyKey, valid]);
  const request = useDebounced(lastValid);

  const sim = useQuery({
    queryKey: ['simulator', 'budget', request],
    queryFn: () => api<SimulationResult>('/simulator/budget', { method: 'POST', body: request }),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
  });

  const reset = () => {
    setSalary(NO_CHANGE);
    setRent(NO_CHANGE);
    setCategoryId('');
    setCategory({ dir: 'down', amount: '' });
    setExtraSavings('');
    setFocusGoalId('');
    setPurchase('');
    setPurchaseLabel('');
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
      <Card className="self-start">
        <CardHeader className="border-b pb-4">
          <CardTitle>Your scenario</CardTitle>
          <CardDescription>Change anything. The comparison updates as you type.</CardDescription>
        </CardHeader>
        <Section title="Income">
          <Field label="Monthly salary" htmlFor="sim-salary" error={errors.salary}>
            <ChangeInput id="sim-salary" value={salary} onChange={setSalary} upLabel="Raise" downLabel="Cut" invalid={Boolean(errors.salary)} />
          </Field>
        </Section>
        <Section title="Spending">
          <Field label="Rent" htmlFor="sim-rent" error={errors.rent}>
            <ChangeInput id="sim-rent" value={rent} onChange={setRent} invalid={Boolean(errors.rent)} />
          </Field>
          <Field label="Another category" htmlFor="sim-cat" error={errors.category}>
            <div className="grid gap-2">
              <NativeSelect id="sim-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category to change">
                <option value="">Choose a category…</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
              <ChangeInput id="sim-catchg" label="Amount to change" value={category} onChange={setCategory} upLabel="Spend more" downLabel="Spend less" invalid={Boolean(errors.category)} />
            </div>
          </Field>
        </Section>
        <Section title="Saving">
          <Field label="Save extra every month" htmlFor="sim-save" error={errors.extraSavings}>
            <MoneyInput id="sim-save" value={extraSavings} onChange={(e) => setExtraSavings(e.target.value)} placeholder="0" aria-invalid={Boolean(errors.extraSavings) || undefined} />
          </Field>
          {goals.data && goals.data.items.length > 0 && (
            <Field label="Put it towards" htmlFor="sim-goal">
              <NativeSelect id="sim-goal" value={focusGoalId} onChange={(e) => setFocusGoalId(e.target.value)} disabled={!positive(extraSavings)}>
                <option value="">Highest-priority goal</option>
                {goals.data.items.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
        </Section>
        <Section title="One-time purchase">
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <Field label="What" htmlFor="sim-buy-label">
              <Input id="sim-buy-label" value={purchaseLabel} onChange={(e) => setPurchaseLabel(e.target.value)} placeholder="e.g. Laptop" maxLength={60} />
            </Field>
            <Field label="Cost" htmlFor="sim-buy" error={errors.purchase}>
              <MoneyInput id="sim-buy" value={purchase} onChange={(e) => setPurchase(e.target.value)} placeholder="0" aria-invalid={Boolean(errors.purchase) || undefined} />
            </Field>
          </div>
        </Section>
        <div className="flex items-center justify-between border-t px-5 py-3">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            {sim.isFetching ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden /> Updating…
              </>
            ) : hasChanges ? (
              'Comparison is up to date'
            ) : (
              'No changes yet'
            )}
          </span>
          <Button variant="ghost" size="sm" onClick={reset} disabled={!hasChanges}>
            <RotateCcw /> Clear scenario
          </Button>
        </div>
      </Card>

      <div className="grid min-w-0 content-start gap-4">
        {sim.error instanceof ApiError && sim.error.status === 422 ? (
          <EmptyState icon={FlaskConical} title="Add this month’s salary first" description={errorMessage(sim.error)} action={<Button asChild><Link to="/salary">Add salary</Link></Button>} />
        ) : sim.isError ? (
          <ErrorState error={sim.error} onRetry={() => sim.refetch()} />
        ) : !sim.data ? (
          <ResultsSkeleton />
        ) : (
          <BudgetResults r={sim.data} hasChanges={hasChanges} stale={sim.isPlaceholderData} />
        )}
      </div>
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </>
  );
}

/** Headline figure: the scenario value, with what it was and the change underneath. */
function CompareStat({ label, now, next, format, upGood, hasChanges }: { label: string; now: number; next: number; format: (n: number) => string; upGood: boolean; hasChanges: boolean }) {
  const delta = Math.round((next - now) * 100) / 100;
  const good = delta === 0 ? null : delta > 0 === upGood;
  return (
    <div className="flex flex-col rounded-2xl border border-border/80 bg-card px-5 py-4 shadow-card">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className={cn('figure mt-1.5 text-[24px] leading-8', next < 0 && 'text-red-600')}>{format(next)}</p>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {!hasChanges || delta === 0 ? (
          'No change'
        ) : (
          <>
            <span className={cn('font-semibold', good ? 'text-good-text' : 'text-red-600')}>{delta > 0 ? '+' : '−'}{format(Math.abs(delta))}</span>
            <span>from {format(now)}</span>
          </>
        )}
      </p>
    </div>
  );
}

function BudgetResults({ r, hasChanges, stale }: { r: SimulationResult; hasChanges: boolean; stale: boolean }) {
  const remaining = Number(r.scenario.remainingBalance);
  const source = r.baselineSource === 'approved' ? 'approved' : r.baselineSource === 'draft' ? 'draft' : 'suggested (not yet saved)';
  const rows = (
    [
      ['Income', 'income', true],
      ['Planned expenses', 'expenses', false],
      ['Savings', 'savings', true],
      ['Investments', 'investments', true],
      ['One-time purchase', 'oneTimePurchase', false],
      ['Left after everything', 'remainingBalance', true],
    ] as const
  ).filter(([, key]) => key !== 'oneTimePurchase' || Number(r.scenario.oneTimePurchase) > 0);
  const money = (n: number) => formatMoney(n);

  return (
    <div className={cn('grid gap-4 transition-opacity', stale && 'opacity-70')}>
      <p className="text-sm text-muted-foreground">
        {hasChanges ? 'Compared with' : 'This is'} your <span className="font-medium text-foreground">{source}</span> budget for {r.period.label}.
        {!hasChanges && ' Change anything on the left to see the difference.'}
      </p>

      {hasChanges && remaining < 0 && (
        <Alert tone="critical" title="This scenario spends more than you earn">
          You’d be short by {formatMoney(Math.abs(remaining))} this month. Reduce spending or the purchase, or spread it over more months.
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <CompareStat label="Left after everything" now={Number(r.baseline.remainingBalance)} next={remaining} format={money} upGood hasChanges={hasChanges} />
        <CompareStat label="Savings rate" now={r.baseline.savingsRatePercent} next={r.scenario.savingsRatePercent} format={(n) => `${n}%`} upGood hasChanges={hasChanges} />
        <div className="flex flex-col rounded-2xl border border-border/80 bg-card px-5 py-4 shadow-card">
          <p className="text-[13px] font-medium text-muted-foreground">Budget health</p>
          <div className="mt-2.5">
            <HealthBadge health={toHealth(r.scenario.health)} />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            {hasChanges && r.scenario.health !== r.baseline.health ? <>was {HEALTH_LABEL[r.baseline.health].toLowerCase()}</> : 'No change'}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Month at a glance</CardTitle>
          <CardDescription>Your plan now versus with this scenario</CardDescription>
        </CardHeader>
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr>
                {['Per month', 'Now', 'With scenario', 'Change'].map((h, i) => (
                  <th key={h} scope="col" className={cn('h-10 border-b bg-muted/60 px-3 text-[12.5px] font-medium text-muted-foreground first:pl-5 last:pr-5', i ? 'text-right' : 'text-left')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, key, upGood]) => {
                const before = Number(r.baseline[key]);
                const after = Number(r.scenario[key]);
                const d = Math.round((after - before) * 100) / 100;
                const total = key === 'remainingBalance';
                return (
                  <tr key={key} className={cn(total && 'bg-muted/40 font-semibold')}>
                    <Cell className={cn(total && 'border-t')}>{label}</Cell>
                    <Cell className={cn('tabular text-right text-muted-foreground', total && 'border-t text-foreground')}>{formatMoney(before)}</Cell>
                    <Cell className={cn('tabular text-right', after < 0 && 'text-red-600', total && 'border-t')}>{formatMoney(after)}</Cell>
                    <Cell className={cn('tabular text-right', total && 'border-t', d === 0 ? 'text-muted-foreground' : (d > 0) === upGood ? 'text-good-text' : 'text-red-600')}>
                      {d === 0 ? '—' : formatMoney(d, { signed: true })}
                    </Cell>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {hasChanges && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="size-4 text-amber-500" aria-hidden /> What this means
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2.5 text-sm">
              {r.insights.map((i) => (
                <li key={i} className="flex gap-2">
                  <ArrowRight className="mt-0.5 size-4 shrink-0 text-iris-strong" aria-hidden /> {i}
                </li>
              ))}
            </ul>
            {r.note && <p className="mt-3 text-xs text-muted-foreground">{r.note}</p>}
          </CardContent>
        </Card>
      )}

      {r.goals.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Impact on goals</CardTitle>
            <CardDescription>Months to reach each target at the planned pace (a projection, not a promise)</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <ul className="divide-y text-sm">
              {r.goals.map((g) => {
                const sooner = g.monthsBefore !== null && g.monthsAfter !== null ? g.monthsBefore - g.monthsAfter : 0;
                return (
                  <li key={g.goalId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="font-medium">{g.name}</span>
                    <span className="flex items-center gap-2 text-muted-foreground">
                      {hasChanges && g.monthsBefore !== g.monthsAfter ? (
                        <>
                          {g.monthsBefore ?? '—'} → <span className="font-medium text-foreground">{g.monthsAfter ?? '—'}</span> months
                        </>
                      ) : (
                        <span className="text-foreground">{g.monthsBefore !== null ? `${g.monthsBefore} months` : 'No monthly saving planned'}</span>
                      )}
                      {hasChanges && sooner > 0 && <Badge variant="good">{sooner} sooner</Badge>}
                      {hasChanges && sooner < 0 && <Badge variant="warning">{-sooner} later</Badge>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* ───────────────────────── Savings projection ───────────────────────── */

function SavingsSimulator() {
  const goals = useQuery({ queryKey: ['goals', 'ACTIVE'], queryFn: () => api<{ items: Goal[] }>('/goals', { query: { status: 'ACTIVE' } }) });
  const [monthly, setMonthly] = React.useState('3000');
  const [months, setMonths] = React.useState('24');
  const [starting, setStarting] = React.useState('');
  const [rate, setRate] = React.useState('');
  const [goalId, setGoalId] = React.useState('');

  const m = cleanMoney(monthly);
  const n = Number(months);
  const errors = {
    monthly: !AMOUNT.test(m) || Number(m) <= 0 ? 'Enter a monthly amount' : undefined,
    months: !Number.isInteger(n) || n < 1 || n > 480 ? 'Between 1 and 480 months' : undefined,
    starting: goalId ? undefined : amountError(starting),
    rate: rate && !(Number(rate) >= 0 && Number(rate) <= 15) ? 'Between 0 and 15%' : undefined,
  };
  const valid = Object.values(errors).every((e) => !e);
  const body = valid
    ? { monthlyAmount: m, months: n, startingAmount: !goalId && starting.trim() ? cleanMoney(starting) : undefined, annualReturnPercent: rate ? Number(rate) : undefined, goalId: goalId || undefined }
    : null;
  const [lastValid, setLastValid] = React.useState(body);
  const bodyKey = JSON.stringify(body);
  React.useEffect(() => {
    if (bodyKey !== 'null') setLastValid(JSON.parse(bodyKey));
  }, [bodyKey]);
  const request = useDebounced(lastValid);

  const proj = useQuery({
    queryKey: ['simulator', 'savings', request],
    queryFn: () => api<SavingsProjection>('/simulator/savings', { method: 'POST', body: request }),
    enabled: Boolean(request),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const r = proj.data;
  const years = Number.isInteger(n) && n >= 12 ? `${Math.floor(n / 12)} yr${n >= 24 ? 's' : ''}${n % 12 ? ` ${n % 12} mo` : ''}` : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
      <Card className="self-start">
        <CardHeader className="border-b pb-4">
          <CardTitle>Regular saving</CardTitle>
          <CardDescription>See how a fixed monthly amount adds up. Updates as you type.</CardDescription>
        </CardHeader>
        <Section title="Plan">
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <Field label="Save every month" htmlFor="ss-m" error={errors.monthly}>
              <MoneyInput id="ss-m" value={monthly} onChange={(e) => setMonthly(e.target.value)} aria-invalid={Boolean(errors.monthly) || undefined} />
            </Field>
            <Field label="For" htmlFor="ss-n" error={errors.months} hint={years ?? 'months'}>
              <div className="relative">
                <Input id="ss-n" inputMode="numeric" className="pr-12" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(errors.months) || undefined} />
                <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[13px] text-muted-foreground">mo</span>
              </div>
            </Field>
          </div>
          {goals.data && goals.data.items.length > 0 && (
            <Field label="Towards a goal" htmlFor="ss-goal" optional hint="Starts from what you’ve already saved and shows when you’d reach it">
              <NativeSelect id="ss-goal" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">None</option>
                {goals.data.items.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {!goalId && (
            <Field label="Starting amount" htmlFor="ss-s" optional error={errors.starting}>
              <MoneyInput id="ss-s" value={starting} onChange={(e) => setStarting(e.target.value)} placeholder="0" />
            </Field>
          )}
        </Section>
        <Section title="Growth">
          <Field label="Assumed yearly return" htmlFor="ss-r" optional error={errors.rate} hint="Leave blank for no growth. Illustration only — returns are never guaranteed.">
            <div className="relative">
              <Input id="ss-r" inputMode="decimal" className="pr-9" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="0" aria-invalid={Boolean(errors.rate) || undefined} />
              <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[13px] text-muted-foreground">%</span>
            </div>
          </Field>
        </Section>
        <div className="flex items-center border-t px-5 py-3 text-xs text-muted-foreground" aria-live="polite">
          {proj.isFetching ? (
            <span className="flex items-center gap-1.5">
              <Loader2 className="size-3.5 animate-spin" aria-hidden /> Updating…
            </span>
          ) : valid ? (
            'Projection is up to date'
          ) : (
            'Fix the highlighted field to update'
          )}
        </div>
      </Card>

      <div className={cn('grid min-w-0 content-start gap-4 transition-opacity', proj.isPlaceholderData && 'opacity-70')}>
        {proj.isError ? (
          <ErrorState error={proj.error} onRetry={() => proj.refetch()} />
        ) : !r ? (
          <ResultsSkeleton />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <StatCard label="You put in" value={formatMoney(r.totalContributed)} hint={`${r.months} months`} />
              <StatCard label="Projected balance" emphasis value={formatMoney(r.finalBalance)} hint={Number(r.illustrativeGrowth) > 0 ? `incl. ${formatMoney(r.illustrativeGrowth)} illustrative growth` : 'No growth assumed'} />
              <StatCard
                label={r.goalName ? `Reach “${r.goalName}”` : 'Growth'}
                value={r.goalName ? (r.monthsToTarget !== null ? `${r.monthsToTarget} months` : 'Not in this period') : formatMoney(r.illustrativeGrowth)}
                hint={r.goalName && r.targetAmount ? `Target ${formatMoney(r.targetAmount)}` : 'Assumed return on top of what you put in'}
              />
            </div>
            <ChartCard
              title="Balance over time"
              rows={r.points}
              columns={[
                { key: 'month', label: 'Month' },
                { key: 'contributed', label: 'Contributed', money: true },
                { key: 'balance', label: 'Balance', money: true },
              ]}
            >
              <TrendAreaChart
                ariaLabel="Projected savings balance over time"
                data={r.points.map((p) => ({ ...p, label: `Month ${p.month}` }))}
                xKey="label"
                series={
                  Number(r.illustrativeGrowth) > 0
                    ? [
                        { key: 'balance', label: 'Balance (illustrative)', color: SERIES.savings },
                        { key: 'contributed', label: 'You put in', color: SERIES.planned },
                      ]
                    : [{ key: 'balance', label: 'Balance', color: SERIES.savings }]
                }
              />
            </ChartCard>
            <p className="text-xs text-muted-foreground">{r.disclaimer}</p>
          </>
        )}
      </div>
    </div>
  );
}
