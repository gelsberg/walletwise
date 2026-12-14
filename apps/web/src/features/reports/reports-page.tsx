import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Lightbulb } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Amount, defaultYearFor, ErrorState, HealthBadge, MonthPicker, PageHeader, StatCard, YearPicker } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Table, Td, Th } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/auth-context';
import { useMonthParam } from '@/hooks/use-month';
import { api, download, errorMessage } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import type { MonthlyReport, YearlyReport } from '@/lib/types';
import { cn } from '@/lib/utils';

function ExportButtons({ query }: { query: Record<string, string | number> }) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const go = async (format: 'csv' | 'pdf') => {
    setBusy(format);
    try {
      await download('/reports/export', { ...query, format });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={() => go('csv')} loading={busy === 'csv'}><Download /> CSV</Button>
      <Button onClick={() => go('pdf')} loading={busy === 'pdf'}><FileText /> PDF</Button>
    </div>
  );
}

function Insights({ items }: { items: string[] }) {
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Lightbulb className="size-4 text-amber-500" /> Financial insights</CardTitle></CardHeader>
      <CardContent>
        <ul className="grid gap-2 text-sm">{items.map((i) => <li key={i}>• {i}</li>)}</ul>
      </CardContent>
    </Card>
  );
}

export function ReportsPage() {
  const { user } = useAuth();
  const [tab, setTab] = React.useState('monthly');
  const [month, setMonth] = useMonthParam();
  const [basis, setBasis] = React.useState<'CALENDAR' | 'INDIAN_FY'>(user?.preferences.yearBasis ?? 'CALENDAR');
  const [year, setYear] = React.useState(() => defaultYearFor(basis));
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <PageHeader
        title="Reports"
        description="Monthly and annual summaries you can download as PDF or CSV."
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
        <MonthlyReportView month={month} />
      </TabsContent>
      <TabsContent value="annual" className="mt-0">
        <AnnualReportView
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

function MonthlyReportView({ month }: { month: { year: number; month: number } }) {
  const report = useQuery({ queryKey: ['reports', 'monthly', month], queryFn: () => api<MonthlyReport>('/reports/monthly', { query: month }) });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {report.data ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <HealthBadge health={report.data.health} />
            <span className="text-sm text-muted-foreground">{report.data.health.reasons.join(' ')}</span>
          </div>
        ) : (
          <span />
        )}
        <ExportButtons query={{ type: 'monthly', year: month.year, month: month.month }} />
      </div>
      {report.isPending ? <Skeleton className="h-96 rounded-xl" /> : report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Monthly income" value={<Amount value={report.data.income.total} />} />
            <StatCard label="Actual spending" value={<Amount value={report.data.totals.actualExpenses} />} hint={`Planned ${formatMoney(report.data.totals.plannedExpenses)}`} />
            <StatCard label="Savings contributions" value={<Amount value={report.data.totals.actualSavings} />} hint={`Planned ${formatMoney(report.data.totals.plannedSavings)}`} />
            <StatCard label="Investment contributions" value={<Amount value={report.data.totals.actualInvestments} />} hint={`Planned ${formatMoney(report.data.totals.plannedInvestments)}`} />
          </div>
          <Insights items={report.data.insights} />
          <Card>
            <CardHeader><CardTitle>Category comparison & deviations</CardTitle></CardHeader>
            <CardContent className="p-0">
              {report.data.deviations.length ? (
                <Table>
                  <thead><tr><Th>Category</Th><Th className="text-right">Planned</Th><Th className="text-right">Actual</Th><Th className="text-right">Deviation</Th></tr></thead>
                  <tbody>
                    {report.data.deviations.map((d) => (
                      <tr key={d.category}>
                        <Td className="font-medium">{d.category} {d.status === 'over' && <Badge variant="critical" className="ml-1">Over</Badge>}{d.status === 'unplanned' && <Badge variant="warning" className="ml-1">Unplanned</Badge>}</Td>
                        <Td className="tabular text-right">{formatMoney(d.planned)}</Td>
                        <Td className="tabular text-right">{formatMoney(d.actual)}</Td>
                        <Td className={cn('tabular text-right font-medium', Number(d.deviation) > 0 ? 'text-red-600' : 'text-good-text')}>{formatMoney(d.deviation, { signed: true })}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : <p className="px-5 py-6 text-center text-sm text-muted-foreground">No categories to compare.</p>}
            </CardContent>
          </Card>
          {report.data.goals.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Goal progress</CardTitle></CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">{report.data.goals.map((g) => <li key={g.name} className="flex justify-between py-2"><span>{g.name}</span><span className="tabular text-muted-foreground">{formatMoney(g.saved)} / {formatMoney(g.target)} · {g.progressPercent}%</span></li>)}</ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function AnnualReportView({ year, basis, onBasisChange }: { year: number; basis: 'CALENDAR' | 'INDIAN_FY'; onBasisChange: (b: 'CALENDAR' | 'INDIAN_FY') => void }) {
  const report = useQuery({ queryKey: ['reports', 'yearly', year, basis], queryFn: () => api<YearlyReport>('/reports/yearly', { query: { year, basis } }) });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={basis} onValueChange={(v) => onBasisChange(v as typeof basis)}>
          <TabsList>
            <TabsTrigger value="CALENDAR">Calendar year</TabsTrigger>
            <TabsTrigger value="INDIAN_FY">Financial year (Apr–Mar)</TabsTrigger>
          </TabsList>
        </Tabs>
        <ExportButtons query={{ type: 'yearly', year, basis }} />
      </div>
      {report.isPending ? <Skeleton className="h-96 rounded-xl" /> : report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Income" value={<Amount value={report.data.totals.income} />} />
            <StatCard label="Expenses" value={<Amount value={report.data.totals.actualExpenses} />} />
            <StatCard label="Saved" value={<Amount value={report.data.totals.actualSavings} />} />
            <StatCard label="Invested" value={<Amount value={report.data.totals.actualInvestments} />} hint={`${report.data.totals.savingsRatePercent}% savings rate`} />
          </div>
          <Insights items={report.data.insights} />
          <Card>
            <CardHeader><CardTitle>Spending by category</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <thead><tr><Th>Category</Th><Th className="text-right">Actual</Th><Th className="text-right">Planned</Th><Th className="text-right">Share</Th></tr></thead>
                <tbody>{report.data.categories.map((c) => <tr key={c.categoryId}><Td>{c.name}</Td><Td className="tabular text-right">{formatMoney(c.actual)}</Td><Td className="tabular text-right">{formatMoney(c.planned)}</Td><Td className="tabular text-right">{c.sharePercent}%</Td></tr>)}</tbody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
