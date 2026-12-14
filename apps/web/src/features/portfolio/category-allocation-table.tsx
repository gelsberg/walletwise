import { RotateCcw } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataCell as Cell, FilterChip, type SortDir, SortHeader, TableSearch, useColumnWidths } from '@/components/ui/data-table';
import { formatMoney } from '@/lib/format';
import type { CategoryRow } from '@/lib/types';
import { cn } from '@/lib/utils';

type Status = CategoryRow['status'];
type ColKey = 'name' | 'planned' | 'actual' | 'remaining' | 'used' | 'status';
type Sort = { key: ColKey; dir: SortDir } | null;

const STATUS: Record<Status, { label: string; variant: 'good' | 'warning' | 'critical' | 'secondary'; bar: string }> = {
  over: { label: 'Over budget', variant: 'critical', bar: 'bg-critical' },
  warning: { label: 'Nearly used', variant: 'warning', bar: 'bg-warning' },
  unplanned: { label: 'Unplanned', variant: 'warning', bar: 'bg-warning' },
  ok: { label: 'On track', variant: 'good', bar: 'bg-good' },
  unused: { label: 'Not started', variant: 'secondary', bar: 'bg-slate-300' },
};
/** Most urgent first — also the order of the filter chips and the status sort. */
const STATUS_ORDER: Status[] = ['over', 'warning', 'unplanned', 'ok', 'unused'];

const COLUMNS: { key: ColKey; label: string; numeric?: boolean; width: number; min: number }[] = [
  { key: 'name', label: 'Category', width: 240, min: 160 },
  { key: 'planned', label: 'Planned', numeric: true, width: 130, min: 112 },
  { key: 'actual', label: 'Actual', numeric: true, width: 130, min: 112 },
  { key: 'remaining', label: 'Remaining', numeric: true, width: 130, min: 112 },
  { key: 'used', label: 'Used', width: 180, min: 120 },
  // Last column fills the remaining width, so it has no resize handle.
  { key: 'status', label: 'Status', width: 140, min: 120 },
];
const RESIZABLE = COLUMNS.slice(0, -1);

const cents = (v: string | number) => Math.round(Number(v) * 100);

function sortValue(r: CategoryRow, key: ColKey): string | number {
  switch (key) {
    case 'name':
      return r.name.toLowerCase();
    case 'used':
      return r.percentUsed ?? -1;
    case 'status':
      return STATUS_ORDER.indexOf(r.status);
    default:
      return Number(r[key]);
  }
}

export function CategoryAllocationTable({ rows, year, month }: { rows: CategoryRow[]; year: number; month: number }) {
  const [query, setQuery] = React.useState('');
  const [statuses, setStatuses] = React.useState<Set<Status>>(new Set());
  const [sort, setSort] = React.useState<Sort>(null);
  const cols = useColumnWidths('sw-portfolio-category-cols', RESIZABLE);

  const counts = React.useMemo(() => {
    const c = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<Status, number>;
    rows.forEach((r) => c[r.status]++);
    return c;
  }, [rows]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = rows.filter((r) => (!q || r.name.toLowerCase().includes(q)) && (!statuses.size || statuses.has(r.status)));
    if (sort) {
      out.sort((a, b) => {
        const x = sortValue(a, sort.key);
        const y = sortValue(b, sort.key);
        const cmp = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return out;
  }, [rows, query, statuses, sort]);

  const totals = React.useMemo(() => {
    const t = visible.reduce((acc, r) => ({ planned: acc.planned + cents(r.planned), actual: acc.actual + cents(r.actual), remaining: acc.remaining + cents(r.remaining) }), { planned: 0, actual: 0, remaining: 0 });
    return { planned: t.planned / 100, actual: t.actual / 100, remaining: t.remaining / 100, used: t.planned > 0 ? Math.round((t.actual / t.planned) * 100) : null };
  }, [visible]);

  const filtered = Boolean(query.trim()) || statuses.size > 0;
  const clearFilters = () => {
    setQuery('');
    setStatuses(new Set());
  };

  const toggleStatus = (s: Status) =>
    setStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  // Numbers sort high → low first, text A → Z first; a third click clears the sort.
  const cycleSort = (key: ColKey, numeric?: boolean) =>
    setSort((prev) => {
      const first: SortDir = numeric || key === 'used' ? 'desc' : 'asc';
      if (!prev || prev.key !== key) return { key, dir: first };
      if (prev.dir === first) return { key, dir: first === 'asc' ? 'desc' : 'asc' };
      return null;
    });

  return (
    <div>
      {/* Toolbar: everything left-aligned; only "Reset columns" sits on the right */}
      <div className="flex flex-col gap-3 border-b px-5 pb-4 lg:flex-row lg:flex-wrap lg:items-center">
        <TableSearch className="w-full lg:w-[440px]" value={query} onChange={setQuery} placeholder="Search categories…" label="Search categories" />
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
          <FilterChip active={!statuses.size} onClick={() => setStatuses(new Set())} label="All" count={rows.length} />
          {STATUS_ORDER.filter((s) => counts[s] > 0).map((s) => (
            <FilterChip key={s} active={statuses.has(s)} onClick={() => toggleStatus(s)} label={STATUS[s].label} count={counts[s]} dot={STATUS[s].bar} />
          ))}
        </div>
        {cols.customised && (
          <Button variant="ghost" size="sm" className="self-start lg:ml-auto lg:self-auto" onClick={cols.resetAll}>
            <RotateCcw /> Reset columns
          </Button>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full table-fixed text-sm" style={{ minWidth: cols.total + COLUMNS[COLUMNS.length - 1].min }}>
          <colgroup>
            {RESIZABLE.map((c) => (
              <col key={c.key} style={{ width: cols.widths[c.key] }} />
            ))}
            <col />
          </colgroup>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <SortHeader
                  key={c.key}
                  label={c.label}
                  align={c.numeric ? 'right' : 'left'}
                  dir={sort?.key === c.key ? sort.dir : null}
                  onSort={() => cycleSort(c.key, c.numeric)}
                  resize={
                    c.key === 'status'
                      ? undefined
                      : { width: cols.widths[c.key], min: c.min, onResize: (w) => cols.setWidth(c.key, w), onReset: () => cols.resetWidth(c.key) }
                  }
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const pct = r.percentUsed;
              return (
                <tr key={r.categoryId} className="transition-colors hover:bg-muted/40">
                  <Cell>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CategoryIcon icon={r.icon} size="sm" />
                      <div className="min-w-0">
                        <Link to={`/transactions?categoryId=${r.categoryId}&year=${year}&month=${month}`} className="block truncate font-medium hover:underline" title={r.name}>
                          {r.name}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {r.transactionCount} expense{r.transactionCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  </Cell>
                  <Cell className="tabular text-right">{formatMoney(r.planned)}</Cell>
                  <Cell className="tabular text-right">{formatMoney(r.actual)}</Cell>
                  <Cell className={cn('tabular text-right font-medium', Number(r.remaining) < 0 && 'text-red-600')}>{formatMoney(r.remaining)}</Cell>
                  <Cell>
                    {pct !== null ? (
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${r.name} budget used`}>
                          <div className={cn('h-full rounded-full', STATUS[r.status].bar)} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                        <span className={cn('tabular w-11 shrink-0 text-right text-xs', pct > 100 ? 'font-semibold text-red-600' : 'text-muted-foreground')}>{pct}%</span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </Cell>
                  <Cell>
                    <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                  </Cell>
                </tr>
              );
            })}
            {!visible.length && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-5 py-10 text-center">
                  <p className="text-sm text-muted-foreground">No categories match these filters.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
          {visible.length > 0 && (
            <tfoot>
              <tr className="bg-muted/40 font-semibold">
                <Cell className="border-b-0 border-t">
                  {filtered ? (
                    <>
                      Total <span className="font-normal text-muted-foreground">· {visible.length} of {rows.length}</span>
                    </>
                  ) : (
                    'Total expenses'
                  )}
                </Cell>
                <Cell className="tabular border-b-0 border-t text-right">{formatMoney(totals.planned)}</Cell>
                <Cell className="tabular border-b-0 border-t text-right">{formatMoney(totals.actual)}</Cell>
                <Cell className={cn('tabular border-b-0 border-t text-right', totals.remaining < 0 && 'text-red-600')}>{formatMoney(totals.remaining)}</Cell>
                <Cell className="tabular border-b-0 border-t text-xs font-medium text-muted-foreground">{totals.used !== null ? `${totals.used}% used` : ''}</Cell>
                <Cell className="border-b-0 border-t" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
