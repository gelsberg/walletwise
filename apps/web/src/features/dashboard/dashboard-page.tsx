import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Landmark, Plus, Receipt, SlidersHorizontal, Sparkles, Target, Wallet } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { ChartCard } from '@/components/charts/chart-card';
import { GroupedBarChart, SERIES } from '@/components/charts/charts';
import { Amount, EmptyState, ErrorState, HealthBadge, MonthPicker, PageHeader } from '@/components/common';
import { useQuickAdd } from '@/components/layout/quick-add';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, Progress, Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/features/auth/auth-context';
import { useMonthParam } from '@/hooks/use-month';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { CategoryRow, Dashboard, MonthSeriesRow } from '@/lib/types';
import { cn } from '@/lib/utils';
import { CustomiseDashboardDialog } from './customise-dashboard';
import { InsightsCard, LastMonthCard, NetWorthCard, UpcomingCard } from './dashboard-guidance';
import { layoutRows, resolveOrder, type WidgetId } from './dashboard-layout';

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * The dashboard answers, in order: how much can I still spend (and am I on pace), where is it going,
 * how are my goals doing, what did I spend recently, and how does this month compare. Anything deeper
 * lives on its own page (Portfolio, Goals, Expenses, Reports) and is one click away.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const [month, setMonth] = useMonthParam();
  const { openQuickAdd } = useQuickAdd();
  const [customising, setCustomising] = React.useState(false);
  const dashboard = useQuery({
    queryKey: ['dashboard', month.year, month.month],
    queryFn: () => api<Dashboard>('/analytics/dashboard', { query: month }),
  });

  return (
    <div>
      <PageHeader
        title={`${greeting()}, ${user?.name.split(' ')[0] ?? ''}`}
        description={dashboard.data && !dashboard.data.isNewUser ? `Here’s how ${dashboard.data.snapshot.label} is going.` : 'Here’s how your month is going.'}
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            {dashboard.data && !dashboard.data.isNewUser && (
              <Button variant="outline" size="icon" aria-label="Customise dashboard" title="Customise dashboard" onClick={() => setCustomising(true)}>
                <SlidersHorizontal />
              </Button>
            )}
            <Button onClick={openQuickAdd}>
              <Plus strokeWidth={2.25} /> Add expense
            </Button>
          </>
        }
      />

      {dashboard.isPending ? (
        <DashboardSkeleton />
      ) : dashboard.isError ? (
        <ErrorState error={dashboard.error} onRetry={() => dashboard.refetch()} />
      ) : dashboard.data.isNewUser ? (
        <GettingStarted />
      ) : (
        <DashboardContent data={dashboard.data} />
      )}
      {dashboard.data && <CustomiseDashboardDialog open={customising} onOpenChange={setCustomising} layout={dashboard.data.layout ?? EMPTY_LAYOUT} />}
    </div>
  );
}

const EMPTY_LAYOUT = { order: [], hidden: [] };

function DashboardSkeleton() {
  return (
    <div className="grid gap-5">
      <Skeleton className="h-64 rounded-3xl" />
      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}

function GettingStarted() {
  const steps = [
    { icon: Landmark, title: 'Add your salary', body: 'Record this month’s take-home pay and any extra income.', to: '/salary', cta: 'Add salary' },
    { icon: Wallet, title: 'Generate your budget', body: 'Walletwise suggests where each rupee should go. Edit and approve it.', to: '/budget', cta: 'Plan budget' },
    { icon: Receipt, title: 'Track expenses', body: 'Log spending as you go and see planned versus actual.', to: '/transactions', cta: 'Add expense' },
  ];
  return (
    <div className="grid gap-5">
      <div className="brand-surface rounded-3xl px-6 py-7 sm:px-8">
        <Sparkles className="size-6 text-iris" aria-hidden />
        <h2 className="mt-3 text-[22px] font-extrabold text-white">Welcome to Walletwise</h2>
        <p className="mt-1 max-w-xl text-[15px] text-white/75">Three steps. Your dashboard fills in with real numbers as you go — nothing here is sample data.</p>
      </div>
      <ol className="grid gap-5 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Card className="h-full p-6">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-iris-soft text-iris-strong">
                  <s.icon className="size-5" aria-hidden />
                </span>
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Step {i + 1}</span>
              </div>
              <p className="font-display text-[16px] font-bold">{s.title}</p>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{s.body}</p>
              <Button asChild variant={i === 0 ? 'default' : 'outline'} size="sm" className="mt-5 self-start">
                <Link to={s.to}>
                  {s.cta} <ArrowRight />
                </Link>
              </Button>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}

function DashboardContent({ data }: { data: Dashboard }) {
  const s = data.snapshot;
  const hasBudget = s.budget.status === 'APPROVED';
  // Tolerate an older API without these fields (e.g. mid-deploy).
  const insights = data.insights ?? [];
  const upcoming = data.upcoming ?? [];
  const layout = data.layout ?? EMPTY_LAYOUT;
  const cards: Record<WidgetId, React.ReactNode> = {
    insights: insights.length > 0 ? <InsightsCard insights={insights} /> : null,
    upcoming: upcoming.length > 0 ? <UpcomingCard upcoming={upcoming} currency={s.currency} /> : null,
    categories: <CategorySpendCard snapshot={s} hasBudget={hasBudget} />,
    goals: <GoalsCard goals={data.goals} />,
    cashflow: <CashflowCard trend={data.trend} />,
    netWorth: data.netWorth !== undefined ? <NetWorthCard summary={data.netWorth} /> : null,
    recent: <RecentExpensesCard items={data.recentTransactions} />,
  };
  const hidden = new Set(layout.hidden);
  // Cards with nothing to say this month (no insights, nothing due) step aside so the rest close up.
  const visible = resolveOrder(layout.order).filter((id) => !hidden.has(id) && cards[id] !== null);
  return (
    <div className="grid gap-5">
      <SetupPrompt snapshot={s} hasBudget={hasBudget} />
      {data.lastMonth && <LastMonthCard review={data.lastMonth} currency={s.currency} />}
      <MonthSummary snapshot={s} hasBudget={hasBudget} />
      {layoutRows(visible).map((row) =>
        row.kind === 'full' ? (
          <React.Fragment key={row.id}>{cards[row.id]}</React.Fragment>
        ) : row.kind === 'pair' ? (
          <div key={row.ids.join('+')} className="grid gap-5 lg:grid-cols-2">
            {cards[row.ids[0]]}
            {cards[row.ids[1]]}
          </div>
        ) : (
          // A tall card on the left; the cards beside it stack so neither column leaves a gap.
          <div key={row.id} className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
            {cards[row.id]}
            <div className="grid gap-5">{row.side.map((id) => <React.Fragment key={id}>{cards[id]}</React.Fragment>)}</div>
          </div>
        ),
      )}
    </div>
  );
}

/** One prompt, only when the month can't be tracked yet: no salary, or no approved budget. */
function SetupPrompt({ snapshot: s, hasBudget }: { snapshot: Dashboard['snapshot']; hasBudget: boolean }) {
  if (!s.income.recorded) {
    return (
      <Alert tone="info" title={`Add your salary for ${s.label}`} action={<Button asChild size="sm"><Link to="/salary">Add salary</Link></Button>}>
        Everything on this page is worked out from it.
      </Alert>
    );
  }
  if (hasBudget) return null;
  const draft = s.budget.status === 'DRAFT';
  return (
    <Alert
      tone="warning"
      title={draft ? 'Your budget is waiting for approval' : `Plan your budget for ${s.label}`}
      action={
        <Button asChild size="sm">
          <Link to={`/budget?year=${s.year}&month=${s.month}`}>{draft ? 'Review budget' : 'Plan budget'}</Link>
        </Button>
      }
    >
      Once it’s approved, you’ll see what’s left to spend and how each category is doing.
    </Alert>
  );
}

/** Statement card: the one number that matters (left to spend), the pace, and where the salary went. */
function MonthSummary({ snapshot: s, hasBudget }: { snapshot: Dashboard['snapshot']; hasBudget: boolean }) {
  const t = s.totals;
  const remaining = Number(t.remainingExpenseBudget);
  const over = hasBudget && remaining < 0;
  const headline = !hasBudget ? 'Spent so far' : over ? 'Over your spending budget by' : 'Left to spend';
  const figure = !hasBudget ? Number(t.actualExpenses) : Math.abs(remaining);
  const savedAndInvested = Number(t.actualSavings) + Number(t.actualInvestments);
  const plannedSavedAndInvested = Number(t.plannedSavings) + Number(t.plannedInvestments);

  const rows: { label: string; value: React.ReactNode; hint?: string }[] = [
    { label: 'Income', value: <Amount value={s.income.total} />, hint: Number(s.income.additional) > 0 ? `incl. ${formatMoney(s.income.additional)} extra` : undefined },
    { label: 'Spent', value: <Amount value={t.actualExpenses} />, hint: hasBudget ? `of ${formatMoney(t.plannedExpenses)} budget` : undefined },
    { label: 'Saved & invested', value: formatMoney(savedAndInvested), hint: plannedSavedAndInvested > 0 ? `of ${formatMoney(plannedSavedAndInvested)} planned` : undefined },
    { label: 'Left in account', value: <Amount value={t.leftInAccount} />, hint: 'Unspent money, not counted as savings' },
  ];

  return (
    <section aria-label={`${s.label} summary`} className="brand-surface grid gap-6 rounded-3xl p-6 sm:p-7 lg:grid-cols-[1.35fr_1fr] lg:gap-10">
      <div className="flex min-w-0 flex-col">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[15px] font-medium text-white/80">{headline}</p>
          <HealthBadge health={s.health} />
        </div>
        <p className={cn('figure mt-1 text-[44px] leading-none sm:text-[52px]', over ? 'text-[#fcc7c7]' : 'text-white')}>{formatMoney(figure)}</p>
        <p className="mt-2 text-[14px] text-white/70">
          {!hasBudget
            ? 'Approve a budget to see what’s left to spend.'
            : over
              ? 'Ease off flexible categories for the rest of the month.'
              : `from a ${formatMoney(t.plannedExpenses)} spending budget for ${s.label}`}
        </p>
        <SpendingPace snapshot={s} hasBudget={hasBudget} />
      </div>
      <dl className="grid content-center rounded-2xl bg-white/[0.06] px-4 ring-1 ring-white/10">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-4 border-b border-white/10 py-3 last:border-b-0">
            <dt className="min-w-0">
              <span className="block text-[13.5px] text-white/75">{r.label}</span>
              {r.hint && <span className="block truncate text-xs text-white/50">{r.hint}</span>}
            </dt>
            <dd className="figure shrink-0 text-[18px] text-white">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Fills the foot of the statement card: share of the expense budget spent, with a marker for how far through the month we are. */
function SpendingPace({ snapshot: s, hasBudget }: { snapshot: Dashboard['snapshot']; hasBudget: boolean }) {
  const t = s.totals;
  const daysInMonth = new Date(s.year, s.month, 0).getDate();
  const elapsed = Math.min(Math.max(s.elapsedFraction, 0), 1);
  const day = Math.min(Math.max(Math.round(elapsed * daysInMonth), 1), daysInMonth);
  const dayLabel = elapsed >= 1 ? 'Month ended' : elapsed <= 0 ? 'Month not started' : `Day ${day} of ${daysInMonth}`;
  const planned = Number(t.plannedExpenses);
  const spent = Number(t.actualExpenses);
  const share = hasBudget && planned > 0 ? spent / planned : null;
  const over = share !== null && share > 1;
  const ahead = share !== null && !over && elapsed < 1 && share > elapsed + 0.05;
  // Without a budget there is nothing to spend against, so the bar shows how much of the month has passed.
  const fill = share ?? elapsed;
  const reason = s.health.reasons[0];

  return (
    <div className="mt-auto pt-6">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-white/70">{share !== null ? 'Spending pace' : 'Month progress'}</span>
        <span className="truncate text-white/90">
          {share !== null ? (
            <><Amount value={t.actualExpenses} /> <span className="text-white/60">of</span> <Amount value={t.plannedExpenses} /></>
          ) : (
            dayLabel
          )}
        </span>
      </div>
      <div
        className="relative mt-2.5 h-2 rounded-full bg-white/15"
        role="img"
        aria-label={share !== null ? `${Math.round(share * 100)}% of the expense budget spent; ${dayLabel.toLowerCase()}` : dayLabel}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', over ? 'bg-[#fca5a5]' : ahead ? 'bg-[#fbbf24]' : 'bg-iris')}
          style={{ width: `${Math.min(fill, 1) * 100}%` }}
        />
        {share !== null && elapsed > 0 && elapsed < 1 && (
          <span className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-white" style={{ left: `${elapsed * 100}%` }} aria-hidden />
        )}
      </div>
      <div className="mt-2 flex items-start justify-between gap-4 text-xs leading-snug">
        <p className="line-clamp-2 text-white/65">{reason ?? (share !== null ? `${Math.round(share * 100)}% of your expense budget used.` : 'Approve a budget to track your spending pace.')}</p>
        {share !== null && <p className="shrink-0 text-white/65"><span className="mr-1 inline-block h-2.5 w-0.5 rounded-full bg-white align-[-1px]" aria-hidden />{dayLabel}</p>}
      </div>
    </div>
  );
}

function CardLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="inline" size="sm" className="mt-1 shrink-0">
      <Link to={to}>
        {children} <ArrowRight />
      </Link>
    </Button>
  );
}

const STATUS_TEXT: Record<CategoryRow['status'], string> = {
  ok: 'On track',
  warning: 'Nearly used',
  over: 'Over budget',
  unplanned: 'No budget',
  unused: 'Not started',
};
/** Most urgent first; within a status, biggest spend first. */
const URGENCY: CategoryRow['status'][] = ['over', 'warning', 'unplanned', 'ok', 'unused'];

export function CategoryProgressRow({ row }: { row: CategoryRow }) {
  const tone = row.status === 'over' ? 'critical' : row.status === 'warning' || row.status === 'unplanned' ? 'warning' : 'primary';
  const left = Number(row.remaining);
  return (
    <li className="flex items-center gap-3 py-3">
      <CategoryIcon icon={row.icon} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="truncate font-medium">{row.name}</span>
          <span className="tabular shrink-0">
            {formatMoney(row.actual)}
            {Number(row.planned) > 0 && <span className="text-muted-foreground"> / {formatMoney(row.planned)}</span>}
          </span>
        </div>
        <Progress className="mt-2 h-1.5" value={row.percentUsed ?? (Number(row.actual) > 0 ? 100 : 0)} tone={tone} label={`${row.name} budget used`} />
        <p className={cn('mt-1.5 text-xs', row.status === 'over' ? 'font-medium text-red-600' : row.status === 'warning' || row.status === 'unplanned' ? 'text-warning-text' : 'text-muted-foreground')}>
          {row.status === 'over'
            ? `${STATUS_TEXT.over} by ${formatMoney(-left)}`
            : row.status === 'unplanned'
              ? 'Spent without a budget'
              : Number(row.planned) > 0 && left === 0
                ? 'Budget fully used'
                : Number(row.planned) > 0
                  ? `${formatMoney(left)} left · ${STATUS_TEXT[row.status].toLowerCase()}`
                : STATUS_TEXT[row.status]}
        </p>
      </div>
    </li>
  );
}

function CategorySpendCard({ snapshot: s, hasBudget }: { snapshot: Dashboard['snapshot']; hasBudget: boolean }) {
  const active = s.categories.filter((r) => Number(r.planned) > 0 || Number(r.actual) > 0);
  const sorted = [...active].sort((a, b) => URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status) || Number(b.actual) - Number(a.actual));
  const shown = sorted.slice(0, 7);
  const needsAttention = active.filter((r) => r.status === 'over' || r.status === 'warning').length;
  return (
    <Card className="flex flex-col">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Spending by category</CardTitle>
          <CardDescription>
            {!hasBudget ? 'What you’ve spent so far' : needsAttention ? `${needsAttention} need${needsAttention === 1 ? 's' : ''} attention · shown first` : 'Everything is within budget'}
          </CardDescription>
        </div>
        <CardLink to={`/portfolio?year=${s.year}&month=${s.month}`}>All categories</CardLink>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col pt-0">
        {shown.length ? (
          <ul className="divide-y">
            {shown.map((r) => (
              <CategoryProgressRow key={r.categoryId} row={r} />
            ))}
          </ul>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">{hasBudget ? 'No spending recorded yet this month.' : 'Approve a budget to compare planned and actual spending.'}</p>
        )}
        {sorted.length > shown.length && (
          <div className="mt-auto border-t pt-3">
            <Link to={`/portfolio?year=${s.year}&month=${s.month}`} className="text-[13px] font-medium text-muted-foreground hover:text-foreground hover:underline">
              Show all {sorted.length} categories
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function GoalsCard({ goals }: { goals: Dashboard['goals'] }) {
  const open = goals.filter((g) => !g.targetReached);
  const shown = (open.length ? open : goals).slice(0, 3);
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Savings goals</CardTitle>
          <CardDescription>{goals.length ? `${open.length} in progress` : 'Save towards something that matters'}</CardDescription>
        </div>
        <CardLink to="/goals">{goals.length ? 'All goals' : 'Create a goal'}</CardLink>
      </CardHeader>
      <CardContent className="pt-0">
        {shown.length ? (
          <ul className="divide-y">
            {shown.map((g) => (
              <li key={g.id}>
                <Link to={`/goals/${g.id}`} className="-mx-2 block rounded-lg px-2 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{g.name}</span>
                    <span className="tabular shrink-0">
                      {formatMoney(g.savedAmount)} <span className="text-muted-foreground">/ {formatMoney(g.targetAmount)}</span>
                    </span>
                  </div>
                  <Progress className="mt-2 h-1.5" value={g.progressPercent} tone="good" label={`${g.name} progress`} />
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarDays className="size-3.5" aria-hidden />
                    {g.targetReached
                      ? 'Target reached'
                      : g.estimatedCompletion
                        ? `${g.progressPercent}% · est. ${formatDate(g.estimatedCompletion.date, { month: 'short', year: 'numeric' })}`
                        : `${g.progressPercent}% · add a monthly amount to see when you’ll get there`}
                    {g.onTrack === false && !g.targetReached && <span className="font-medium text-warning-text">· behind</span>}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center py-8 text-center">
            <Target className="size-6 text-muted-foreground" aria-hidden />
            <p className="mt-2 max-w-xs text-sm text-muted-foreground">A laptop, a trip, an emergency fund: set a target and every contribution is tracked.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RecentExpensesCard({ items }: { items: Dashboard['recentTransactions'] }) {
  const { openQuickAdd } = useQuickAdd();
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Recent expenses</CardTitle>
          <CardDescription>Your latest entries</CardDescription>
        </div>
        <CardLink to="/transactions">All expenses</CardLink>
      </CardHeader>
      <CardContent className="pt-0">
        {items.length ? (
          <ul className="divide-y">
            {items.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <CategoryIcon icon={t.category.icon} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{t.description}</p>
                  <p className="truncate text-xs text-muted-foreground md:hidden">
                    {t.category.name} · {formatDate(t.date, { day: 'numeric', month: 'short' })}
                  </p>
                </div>
                <span className="hidden w-48 truncate text-[13px] text-muted-foreground md:block">{t.category.name}</span>
                <span className="hidden w-24 text-[13px] text-muted-foreground tabular md:block">{formatDate(t.date, { day: 'numeric', month: 'short' })}</span>
                <span className={cn('tabular w-24 shrink-0 text-right text-[14px] font-semibold', t.type === 'REFUND' && 'text-good-text')}>
                  {t.type === 'REFUND' ? '+' : ''}
                  {formatMoney(t.amount)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Receipt} title="No expenses yet" description="Add your first expense to start tracking." action={<Button size="sm" onClick={openQuickAdd}><Plus /> Add expense</Button>} className="border-0 py-6" />
        )}
      </CardContent>
    </Card>
  );
}

function CashflowCard({ trend }: { trend: MonthSeriesRow[] }) {
  return (
    <ChartCard
      title="Income vs spending"
      description="Last 6 months · more in Reports"
      rows={trend}
      columns={[
        { key: 'label', label: 'Month' },
        { key: 'income', label: 'Income', money: true },
        { key: 'actualExpenses', label: 'Spending', money: true },
      ]}
    >
      <GroupedBarChart
        fill
        height={200}
        ariaLabel="Monthly income versus spending for the last six months"
        data={trend}
        xKey="label"
        series={[
          { key: 'income', label: 'Income', color: SERIES.income },
          { key: 'actualExpenses', label: 'Spending', color: SERIES.expenses },
        ]}
      />
    </ChartCard>
  );
}
