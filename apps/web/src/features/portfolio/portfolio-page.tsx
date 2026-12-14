import { useQuery } from '@tanstack/react-query';
import { ChartPie, Info, Wallet } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { ChartCard } from '@/components/charts/chart-card';
import { GroupedBarChart, PlanActualList, SERIES } from '@/components/charts/charts';
import { Amount, defaultYearFor, EmptyState, ErrorState, HealthBadge, MonthPicker, PageHeader, StatCard, YearPicker } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Table, Td, Th } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/auth-context';
import { useMonthParam } from '@/hooks/use-month';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { AnnualPortfolio, MonthSnapshot } from '@/lib/types';
import { cn } from '@/lib/utils';
import { CategoryAllocationTable } from './category-allocation-table';

export function PortfolioPage() {
  const { user } = useAuth();
  const [tab, setTab] = React.useState('monthly');
  const [month, setMonth] = useMonthParam();
  const [basis, setBasis] = React.useState<'CALENDAR' | 'INDIAN_FY'>(user?.preferences.yearBasis ?? 'CALENDAR');
  const [year, setYear] = React.useState(() => defaultYearFor(basis));
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <PageHeader
        title="My Portfolio"
        description="Your monthly financial plan versus what actually happened."
        actions={
          <>
            {tab === 'monthly' ? <MonthPicker value={month} onChange={setMonth} /> : <YearPicker year={year} basis={basis} onChange={setYear} />}
            <TabsList>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
              <TabsTrigger value="annual">Annual</TabsTrigger>
            </TabsList>
          </>
        }
      />
      <TabsContent value="monthly" className="mt-0">
        <MonthlyPortfolio month={month} />
      </TabsContent>
      <TabsContent value="annual" className="mt-0">
        <AnnualPortfolioView
          year={year}
          basis={basis}
          onBasisChange={(b) => {
            setBasis(b);
            setYear(defaultYearFor(b));
          }}
        />
      </TabsContent>
    </Tabs>
  );
}

function MonthlyPortfolio({ month }: { month: { year: number; month: number } }) {
  const snapshot = useQuery({
    queryKey: ['portfolio', month.year, month.month],
    queryFn: () => api<MonthSnapshot>(`/portfolio/${month.year}/${month.month}`),
  });
  return (
    <div className="grid gap-4">
      {snapshot.data && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <HealthBadge health={snapshot.data.health} />
          {snapshot.data.budget.status === 'APPROVED' ? (
            <Badge variant="secondary">
              Budget v{snapshot.data.budget.approvedVersionNumber} · approved {formatDate(snapshot.data.budget.approvedAt, { day: 'numeric', month: 'short' })}
            </Badge>
          ) : (
            <Badge variant="warning">{snapshot.data.budget.status === 'DRAFT' ? 'Budget not approved' : 'No budget'}</Badge>
          )}
          <Button asChild variant="link" size="sm">
            <Link to="/budget/history">View revisions</Link>
          </Button>
        </div>
      )}
      {snapshot.isPending ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : snapshot.isError ? (
        <ErrorState error={snapshot.error} onRetry={() => snapshot.refetch()} />
      ) : !snapshot.data.income.recorded && snapshot.data.totals.transactionCount === 0 ? (
        <EmptyState icon={ChartPie} title={`Nothing recorded for ${snapshot.data.label}`} description="Add your salary and approve a budget to see your monthly plan here." action={<Button asChild><Link to="/salary">Add salary</Link></Button>} />
      ) : (
        <MonthContent s={snapshot.data} />
      )}
    </div>
  );
}

function MonthContent({ s }: { s: MonthSnapshot }) {
  const t = s.totals;
  const hasBudget = s.budget.status === 'APPROVED';
  return (
    <>
      {!hasBudget && (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-sm">
              <Wallet className="size-4 text-muted-foreground" /> Planned amounts appear once you approve a budget for {s.label}.
            </p>
            <Button asChild size="sm">
              <Link to={`/budget?year=${s.year}&month=${s.month}`}>Go to budget planner</Link>
            </Button>
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Monthly income" value={<Amount value={s.income.total} />} hint={`Approved budget ${hasBudget ? formatMoney(t.plannedTotal) : '—'}`} />
        <StatCard label="Planned expenses" value={<Amount value={t.plannedExpenses} />} hint={`Actual ${formatMoney(t.actualExpenses)}`} />
        <StatCard label="Remaining budget" emphasis value={<Amount value={t.remainingExpenseBudget} className={cn(Number(t.remainingExpenseBudget) < 0 && 'text-red-600')} />} hint="Planned expenses − actual" />
        <StatCard label="Unallocated balance" value={<Amount value={s.budget.unallocated} />} hint="Not assigned in the approved budget" />
        <StatCard label="Planned savings" value={<Amount value={t.plannedSavings} />} hint={<>Actual <span className="font-medium text-foreground">{formatMoney(t.actualSavings)}</span></>} />
        <StatCard label="Planned investments" value={<Amount value={t.plannedInvestments} />} hint={<>Actual <span className="font-medium text-foreground">{formatMoney(t.actualInvestments)}</span></>} />
        <StatCard label="Left in account" value={<Amount value={t.leftInAccount} />} hint="Income − expenses − savings − investments" />
        <StatCard label="Savings rate" value={`${t.savingsRatePercent}%`} hint="Confirmed savings + investments ÷ income" />
      </div>

      <div className="flex gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-3 text-[13.5px] text-sky-950">
        <Info className="mt-[3px] size-4 shrink-0 text-sky-600" />
        <p>
          Planned savings and investments are intentions. Only contributions you record count as <em>actual</em>. Unspent budget stays in your account and is
          not treated as savings until you transfer it to a goal.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Category-wise allocations</CardTitle>
          <CardDescription>Approved plan versus recorded expenses. Click a column to sort, drag its edge to resize.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {s.categories.length ? (
            <CategoryAllocationTable rows={s.categories} year={s.year} month={s.month} />
          ) : (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">No categories yet.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Planned vs actual"
          description="By expense category"
          rows={s.categories}
          columns={[
            { key: 'name', label: 'Category' },
            { key: 'planned', label: 'Planned', money: true },
            { key: 'actual', label: 'Actual', money: true },
          ]}
        >
          {s.categories.length ? (
            <PlanActualList ariaLabel="Planned versus actual spending by category" items={s.categories} />
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">No data yet.</p>
          )}
        </ChartCard>
        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Savings</CardTitle>
              <CardDescription>Planned transfers vs confirmed contributions</CardDescription>
            </CardHeader>
            <CardContent>
              {s.savings.length ? (
                <ul className="grid gap-3.5 text-sm">
                  {s.savings.map((r) => {
                    const planned = Number(r.planned);
                    const pct = planned > 0 ? Math.round((Number(r.actual) / planned) * 100) : null;
                    return (
                      <li key={r.key}>
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-medium">{r.goalId ? <Link className="hover:underline" to={`/goals/${r.goalId}`}>{r.label}</Link> : r.label}</span>
                          <span className="tabular shrink-0 text-muted-foreground">
                            <span className="text-foreground">{formatMoney(r.actual)}</span> / {formatMoney(r.planned)}
                            {pct !== null && <span className="ml-2 inline-block w-9 text-right text-xs">{pct}%</span>}
                          </span>
                        </div>
                        {/* Meter: the unfilled track is a lighter step of the same (savings) hue */}
                        {pct !== null && (
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--series-3) 16%, transparent)' }} role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${r.label} contributed`}>
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: 'var(--series-3)' }} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No savings planned or recorded.</p>
              )}
              <Button asChild variant="outline" size="sm" className="mt-4">
                <Link to="/goals">Record a contribution</Link>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Investments</CardTitle>
              <CardDescription>
                Planned {formatMoney(t.plannedInvestments)} · actual {formatMoney(t.actualInvestments)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {s.investments.length ? (
                <ul className="divide-y text-sm">
                  {s.investments.map((i) => (
                    <li key={i.id} className="flex justify-between py-2">
                      <span>{i.name}</span>
                      <Amount value={i.amount} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No investment contributions this month.</p>
              )}
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link to="/investments">Record an investment</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function AnnualPortfolioView({ year, basis, onBasisChange }: { year: number; basis: 'CALENDAR' | 'INDIAN_FY'; onBasisChange: (b: 'CALENDAR' | 'INDIAN_FY') => void }) {
  const annual = useQuery({
    queryKey: ['portfolio', 'annual', year, basis],
    queryFn: () => api<AnnualPortfolio>(`/portfolio/${year}`, { query: { basis } }),
  });
  return (
    <div className="grid gap-4">
      <Tabs value={basis} onValueChange={(v) => onBasisChange(v as typeof basis)}>
        <TabsList>
          <TabsTrigger value="CALENDAR">Calendar year</TabsTrigger>
          <TabsTrigger value="INDIAN_FY">Financial year (Apr–Mar)</TabsTrigger>
        </TabsList>
      </Tabs>
      {annual.isPending ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : annual.isError ? (
        <ErrorState error={annual.error} onRetry={() => annual.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total income" value={<Amount value={annual.data.totals.income} />} hint={`${annual.data.monthsWithBudget} month(s) with an approved budget`} />
            <StatCard label="Total expenses" value={<Amount value={annual.data.totals.actualExpenses} />} hint={`Planned ${formatMoney(annual.data.totals.plannedExpenses)}`} />
            <StatCard label="Total saved" value={<Amount value={annual.data.totals.actualSavings} />} hint={`Invested ${formatMoney(annual.data.totals.actualInvestments)}`} />
            <StatCard label="Savings rate" value={`${annual.data.totals.savingsRatePercent}%`} hint="Saved + invested ÷ income" />
          </div>
          <ChartCard
            title="Yearly overview"
            description={annual.data.label}
            rows={annual.data.months}
            columns={[
              { key: 'label', label: 'Month' },
              { key: 'income', label: 'Income', money: true },
              { key: 'actualExpenses', label: 'Expenses', money: true },
              { key: 'actualSavings', label: 'Saved', money: true },
            ]}
          >
            <GroupedBarChart
              ariaLabel="Income, expenses and savings for each month of the year"
              data={annual.data.months}
              xKey="label"
              height={300}
              series={[
                { key: 'income', label: 'Income', color: SERIES.income },
                { key: 'actualExpenses', label: 'Expenses', color: SERIES.expenses },
                { key: 'actualSavings', label: 'Saved', color: SERIES.savings },
              ]}
            />
          </ChartCard>
          <Card>
            <CardContent className="p-0">
              <Table>
                <thead>
                  <tr>
                    <Th>Month</Th>
                    <Th className="text-right">Income</Th>
                    <Th className="text-right">Planned exp.</Th>
                    <Th className="text-right">Actual exp.</Th>
                    <Th className="hidden text-right sm:table-cell">Saved</Th>
                    <Th className="hidden text-right sm:table-cell">Invested</Th>
                    <Th className="hidden md:table-cell">Budget</Th>
                  </tr>
                </thead>
                <tbody>
                  {annual.data.months.map((m) => (
                    <tr key={`${m.year}-${m.month}`}>
                      <Td className="font-medium">
                        <Link className="hover:underline" to={`/portfolio?year=${m.year}&month=${m.month}`}>
                          {m.label}
                        </Link>
                      </Td>
                      <Td className="tabular text-right">{m.incomeRecorded ? formatMoney(m.income) : '—'}</Td>
                      <Td className="tabular text-right">{formatMoney(m.plannedExpenses)}</Td>
                      <Td className="tabular text-right">{formatMoney(m.actualExpenses)}</Td>
                      <Td className="tabular hidden text-right sm:table-cell">{formatMoney(m.actualSavings)}</Td>
                      <Td className="tabular hidden text-right sm:table-cell">{formatMoney(m.actualInvestments)}</Td>
                      <Td className="hidden md:table-cell">
                        <Badge variant={m.budgetStatus === 'APPROVED' ? 'good' : m.budgetStatus === 'DRAFT' ? 'warning' : 'secondary'}>{m.budgetStatus === 'NONE' ? 'None' : m.budgetStatus.toLowerCase()}</Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
