import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import * as React from 'react';
import { MonthPicker } from '@/components/common';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Table, Td, Th } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { currentYearMonth, formatMoney, monthName, shiftMonth } from '@/lib/format';
import type { MonthSnapshot } from '@/lib/types';
import { cn } from '@/lib/utils';

type YM = { year: number; month: number };
const snapshotQuery = (m: YM) => ({ queryKey: ['portfolio', m.year, m.month], queryFn: () => api<MonthSnapshot>(`/portfolio/${m.year}/${m.month}`) });
const n = (v: string | number | null | undefined) => Number(v ?? 0);

/** Two months side by side: what was planned and what was actually spent, per category. */
export function CompareMonths() {
  const [b, setB] = React.useState<YM>(currentYearMonth());
  const [a, setA] = React.useState<YM>(shiftMonth(currentYearMonth(), -1));
  const left = useQuery(snapshotQuery(a));
  const right = useQuery(snapshotQuery(b));
  const currency = right.data?.currency ?? left.data?.currency;
  const money = (v: number) => formatMoney(v, { currency });

  const rows = React.useMemo(() => {
    if (!left.data || !right.data) return [];
    const byId = new Map<string, { name: string; a?: MonthSnapshot['categories'][number]; b?: MonthSnapshot['categories'][number] }>();
    for (const c of left.data.categories) byId.set(c.categoryId, { name: c.name, a: c });
    for (const c of right.data.categories) byId.set(c.categoryId, { ...(byId.get(c.categoryId) ?? { name: c.name }), name: c.name, b: c });
    return [...byId.values()]
      .filter((r) => n(r.a?.planned) || n(r.a?.actual) || n(r.b?.planned) || n(r.b?.actual))
      .sort((x, y) => Math.abs(n(y.b?.actual) - n(y.a?.actual)) - Math.abs(n(x.b?.actual) - n(x.a?.actual)));
  }, [left.data, right.data]);

  const label = (m: YM) => `${monthName(m.month, true)} ${m.year}`;
  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle>Compare months</CardTitle>
          <CardDescription>Planned and actual spending per category, biggest changes first.</CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <MonthPicker value={a} onChange={setA} />
          <span className="text-muted-foreground">vs</span>
          <MonthPicker value={b} onChange={setB} />
        </div>
      </CardHeader>
      <CardContent>
        {left.isPending || right.isPending ? (
          <Skeleton className="h-48 rounded-xl" />
        ) : left.isError || right.isError ? (
          <p className="text-sm text-muted-foreground">Couldn’t load one of these months. Try again later.</p>
        ) : !rows.length ? (
          <p className="text-sm text-muted-foreground">No budget or spending in these months yet.</p>
        ) : (
          <Table>
            <caption className="sr-only">
              Spending by category, {label(a)} compared with {label(b)}
            </caption>
            <thead>
              <tr>
                <Th>Category</Th>
                <Th className="text-right">{label(a)} spent / planned</Th>
                <Th className="text-right">{label(b)} spent / planned</Th>
                <Th className="text-right">Change in spending</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const change = n(r.b?.actual) - n(r.a?.actual);
                return (
                  <tr key={r.name}>
                    <Td className="font-medium">{r.name}</Td>
                    <Td className="tabular text-right">
                      {money(n(r.a?.actual))} <span className="text-muted-foreground">/ {money(n(r.a?.planned))}</span>
                    </Td>
                    <Td className="tabular text-right">
                      {money(n(r.b?.actual))} <span className="text-muted-foreground">/ {money(n(r.b?.planned))}</span>
                    </Td>
                    <Td className={cn('tabular text-right', change > 0 ? 'text-critical' : change < 0 ? 'text-good' : 'text-muted-foreground')}>
                      {change === 0 ? (
                        'No change'
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {change > 0 ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />}
                          {change > 0 ? 'Up' : 'Down'} {money(Math.abs(change))}
                        </span>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <Td className="font-semibold">Total spending</Td>
                <Td className="tabular text-right font-semibold">{money(n(left.data.totals.actualExpenses))}</Td>
                <Td className="tabular text-right font-semibold">{money(n(right.data.totals.actualExpenses))}</Td>
                <Td className="tabular text-right font-semibold">
                  {(() => {
                    const d = n(right.data.totals.actualExpenses) - n(left.data.totals.actualExpenses);
                    return d === 0 ? 'No change' : `${d > 0 ? 'Up' : 'Down'} ${money(Math.abs(d))}`;
                  })()}
                </Td>
              </tr>
            </tfoot>
          </Table>
        )}
        {[
          [a, left.data],
          [b, right.data],
        ].map(([m, data]) =>
          data && (data as MonthSnapshot).elapsedFraction > 0 && (data as MonthSnapshot).elapsedFraction < 1 ? (
            <p key={`${(m as YM).year}-${(m as YM).month}`} className="mt-3 text-xs text-muted-foreground">
              {monthName((m as YM).month)} is still in progress ({Math.round((data as MonthSnapshot).elapsedFraction * 100)}% of the month gone), so its spending will keep growing. Compare it again at month end.
            </p>
          ) : null,
        )}
      </CardContent>
    </Card>
  );
}
