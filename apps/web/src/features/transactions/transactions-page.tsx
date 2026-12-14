import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronLeft, ChevronRight, Download, Ellipsis, FileUp, Pencil, Plus, Receipt, RotateCcw, Trash2, Upload } from 'lucide-react';
import * as React from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { CategoryIcon } from '@/components/category-icon';
import { Amount, ConfirmDialog, EmptyState, ErrorState, MonthPicker, PageHeader } from '@/components/common';
import { useQuickAdd } from '@/components/layout/quick-add';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataCell as Cell, FilterChip, type SortDir, SortHeader, TableSearch, useColumnWidths } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { NativeSelect } from '@/components/ui/input';
import { Alert, Skeleton, Table, Td, Th } from '@/components/ui/misc';
import { useCategories } from '@/hooks/use-categories';
import { useMonthParam } from '@/hooks/use-month';
import { api, download, errorMessage } from '@/lib/api';
import { formatDate, formatMoney, humanize, monthName, PAYMENT_METHODS, paymentLabel, todayIso } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { ImportResult, RecurringItem, Transaction, TransactionList } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ExpenseFormDialog } from './expense-form-dialog';

export function TransactionsPage() {
  const [params] = useSearchParams();
  const [month, setMonth] = useMonthParam();
  const urlSearch = params.get('search');
  // A search arriving from the top-bar command menu looks across all months.
  const [allMonths, setAllMonths] = React.useState(Boolean(urlSearch));
  React.useEffect(() => {
    if (urlSearch) setAllMonths(true);
  }, [urlSearch]);
  const [importOpen, setImportOpen] = React.useState(false);
  const { openQuickAdd } = useQuickAdd();
  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Every rupee you spend, by category and payment method."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(v) => {
                setAllMonths(false);
                setMonth(v);
              }}
              className={cn(allMonths && 'opacity-50')}
            />
            <Button variant={allMonths ? 'default' : 'outline'} onClick={() => setAllMonths((v) => !v)} aria-pressed={allMonths}>
              All time
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload /> Import CSV
            </Button>
            <Button onClick={openQuickAdd}>
              <Plus strokeWidth={2.25} /> Add expense
            </Button>
          </>
        }
      />
      <div className="grid gap-4">
        <DueRecurring />
        <ExpenseList month={month} allMonths={allMonths} />
      </div>
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

type ColKey = 'description' | 'category' | 'date' | 'method' | 'amount';
type ServerSort = 'description' | 'category' | 'date' | 'paymentMethod' | 'amount';
const SORT_FIELD: Record<ColKey, ServerSort> = { description: 'description', category: 'category', date: 'date', method: 'paymentMethod', amount: 'amount' };
/** Description fills the spare width; the rest are fixed and resizable. */
const DESCRIPTION_MIN = 220;
const ACTIONS_WIDTH = 56;
const RESIZABLE: { key: Exclude<ColKey, 'description'>; label: string; width: number; min: number; numeric?: boolean }[] = [
  { key: 'category', label: 'Category', width: 210, min: 150 },
  { key: 'date', label: 'Date', width: 130, min: 110 },
  { key: 'method', label: 'Method', width: 150, min: 110 },
  { key: 'amount', label: 'Amount', width: 140, min: 112, numeric: true },
];
const KINDS = [
  { value: '', label: 'All' },
  { value: 'recurring', label: 'Recurring' },
  { value: 'refunds', label: 'Refunds' },
] as const;

function ExpenseList({ month, allMonths }: { month: { year: number; month: number }; allMonths: boolean }) {
  const [params, setParams] = useSearchParams();
  const categories = useCategories('EXPENSE');
  const queryClient = useQueryClient();
  const urlSearch = params.get('search');
  const [search, setSearch] = React.useState(urlSearch ?? '');
  React.useEffect(() => {
    if (urlSearch) setSearch(urlSearch);
  }, [urlSearch]);
  const debouncedSearch = useDebounced(search);
  const [page, setPage] = React.useState(1);
  const [editing, setEditing] = React.useState<Transaction | null>(null);
  const [deleting, setDeleting] = React.useState<Transaction | null>(null);
  const cols = useColumnWidths('sw-expenses-cols', RESIZABLE);
  const categoryId = params.get('categoryId') ?? '';
  const paymentMethod = params.get('paymentMethod') ?? '';
  const kind = params.get('kind') ?? '';
  const sortBy = (params.get('sortBy') ?? 'date') as ServerSort;
  const sortOrder = (params.get('sortOrder') === 'asc' ? 'asc' : 'desc') as SortDir;
  const setParamsFor = (entries: Record<string, string>) => {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [key, value] of Object.entries(entries)) {
          if (value) n.set(key, value);
          else n.delete(key);
        }
        return n;
      },
      { replace: true },
    );
    setPage(1);
  };
  React.useEffect(() => setPage(1), [debouncedSearch, month.year, month.month, allMonths]);

  // Text sorts A → Z first, date and amount newest / largest first; a third click returns to newest first.
  const cycleSort = (col: ColKey) => {
    const field = SORT_FIELD[col];
    const first: SortDir = col === 'date' || col === 'amount' ? 'desc' : 'asc';
    if (sortBy !== field) setParamsFor({ sortBy: field, sortOrder: first });
    else if (sortOrder === first) setParamsFor({ sortBy: field, sortOrder: first === 'asc' ? 'desc' : 'asc' });
    else setParamsFor({ sortBy: '', sortOrder: '' });
  };
  const dirFor = (col: ColKey): SortDir | null => (sortBy === SORT_FIELD[col] ? sortOrder : null);

  const query = {
    page,
    pageSize: 20,
    year: allMonths ? undefined : month.year,
    month: allMonths ? undefined : month.month,
    categoryId: categoryId || undefined,
    paymentMethod: paymentMethod || undefined,
    recurringOnly: kind === 'recurring' ? true : undefined,
    type: kind === 'refunds' ? 'REFUND' : undefined,
    search: debouncedSearch || undefined,
    sortBy,
    sortOrder,
  };
  const list = useQuery({
    queryKey: ['transactions', query],
    queryFn: () => api<TransactionList>('/transactions', { query }),
    placeholderData: keepPreviousData,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Expense deleted');
      setDeleting(null);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const filtered = Boolean(categoryId || paymentMethod || kind || debouncedSearch);
  const clearFilters = () => {
    setSearch('');
    setParamsFor({ categoryId: '', paymentMethod: '', kind: '', search: '' });
  };
  const period = allMonths ? 'All time' : `${monthName(month.month)} ${month.year}`;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{period}</CardTitle>
          <CardDescription>Click a column to sort, drag its edge to resize.</CardDescription>
        </CardHeader>

        {/* Toolbar: every filter on the left; only "Reset columns" sits on the right */}
        <div className="flex flex-col gap-3 border-b px-5 pb-4 lg:flex-row lg:flex-wrap lg:items-center">
          <TableSearch className="w-full lg:w-[440px]" value={search} onChange={setSearch} placeholder="Search description, merchant or category…" label="Search description, merchant or category" />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <NativeSelect aria-label="Filter by category" className="h-9 sm:w-44" value={categoryId} onChange={(e) => setParamsFor({ categoryId: e.target.value })}>
              <option value="">All categories</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Filter by payment method" className="h-9 sm:w-40" value={paymentMethod} onChange={(e) => setParamsFor({ paymentMethod: e.target.value })}>
              <option value="">All methods</option>
              {PAYMENT_METHODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
            {/* Phones have no column headers, so sorting lives here */}
            <NativeSelect
              aria-label="Sort by"
              className="col-span-2 h-9 md:hidden"
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [by, order] = e.target.value.split(':');
                setParamsFor({ sortBy: by === 'date' && order === 'desc' ? '' : by, sortOrder: by === 'date' && order === 'desc' ? '' : order });
              }}
            >
              <option value="date:desc">Newest first</option>
              <option value="date:asc">Oldest first</option>
              <option value="amount:desc">Largest first</option>
              <option value="amount:asc">Smallest first</option>
            </NativeSelect>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
            {KINDS.map((k) => (
              <FilterChip key={k.value} active={kind === k.value} onClick={() => setParamsFor({ kind: k.value })} label={k.label} />
            ))}
          </div>
          {cols.customised && (
            <Button variant="ghost" size="sm" className="hidden self-start md:inline-flex lg:ml-auto lg:self-auto" onClick={cols.resetAll}>
              <RotateCcw /> Reset columns
            </Button>
          )}
        </div>

        {list.isPending ? (
          <div className="grid gap-2 p-5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10 rounded-lg" />
            ))}
          </div>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} className="m-5" />
        ) : list.data.items.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={filtered ? 'No matching expenses' : 'No expenses recorded'}
            description={filtered ? 'Try clearing the filters or search.' : 'Add expenses manually or import a CSV from your bank.'}
            action={filtered ? <Button variant="outline" onClick={clearFilters}>Clear filters</Button> : undefined}
            className="border-0"
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden w-full overflow-x-auto md:block">
              <table className="w-full table-fixed text-sm" style={{ minWidth: DESCRIPTION_MIN + cols.total + ACTIONS_WIDTH }}>
                <colgroup>
                  <col />
                  {RESIZABLE.map((c) => (
                    <col key={c.key} style={{ width: cols.widths[c.key] }} />
                  ))}
                  <col style={{ width: ACTIONS_WIDTH }} />
                </colgroup>
                <thead>
                  <tr>
                    <SortHeader label="Description" dir={dirFor('description')} onSort={() => cycleSort('description')} />
                    {RESIZABLE.map((c) => (
                      <SortHeader
                        key={c.key}
                        label={c.label}
                        align={c.numeric ? 'right' : 'left'}
                        dir={dirFor(c.key)}
                        onSort={() => cycleSort(c.key)}
                        resize={{ width: cols.widths[c.key], min: c.min, onResize: (w) => cols.setWidth(c.key, w), onReset: () => cols.resetWidth(c.key) }}
                      />
                    ))}
                    <th className="h-10 border-b bg-muted/60 pr-4">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className={cn(list.isPlaceholderData && 'opacity-60')}>
                  {list.data.items.map((t) => (
                    <tr key={t.id} className="transition-colors hover:bg-muted/40">
                      <Cell>
                        <p className="truncate font-medium" title={t.description}>
                          {t.description}
                        </p>
                        <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                          {t.merchant && <span className="truncate">{t.merchant}</span>}
                          {t.isRecurring && <Badge variant="secondary">Recurring</Badge>}
                          {t.source === 'CSV_IMPORT' && <Badge variant="outline">Imported</Badge>}
                        </p>
                      </Cell>
                      <Cell>
                        <span className="flex min-w-0 items-center gap-2">
                          <CategoryIcon icon={t.category.icon} size="sm" />
                          <span className="truncate">{t.category.name}</span>
                        </span>
                      </Cell>
                      <Cell className="truncate text-muted-foreground">{formatDate(t.date)}</Cell>
                      <Cell className="truncate text-muted-foreground">{paymentLabel(t.paymentMethod)}</Cell>
                      <Cell className={cn('tabular text-right font-medium', t.type === 'REFUND' && 'text-good-text')}>
                        {t.type === 'REFUND' ? '+' : ''}
                        {formatMoney(t.amount)}
                      </Cell>
                      <Cell className="pr-4 text-right">
                        <RowMenu onEdit={() => setEditing(t)} onDelete={() => setDeleting(t)} />
                      </Cell>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/40 font-semibold">
                    <Cell className="border-b-0 border-t">
                      Net spent{' '}
                      <span className="font-normal text-muted-foreground">
                        · {list.data.total} expense{list.data.total === 1 ? '' : 's'}
                        {Number(list.data.totals.refunds) > 0 && <> · after {formatMoney(list.data.totals.refunds)} refunds</>}
                      </span>
                    </Cell>
                    <Cell className="border-b-0 border-t" colSpan={3} />
                    <Cell className="tabular border-b-0 border-t text-right">{formatMoney(list.data.totals.net)}</Cell>
                    <Cell className="border-b-0 border-t" />
                  </tr>
                </tfoot>
              </table>
            </div>
            {/* Mobile list */}
            <ul className="divide-y md:hidden">
              {list.data.items.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                  <CategoryIcon icon={t.category.icon} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(t.date, { day: 'numeric', month: 'short' })} · {paymentLabel(t.paymentMethod)}
                    </p>
                  </div>
                  <span className={cn('tabular text-sm font-semibold', t.type === 'REFUND' && 'text-good-text')}>{formatMoney(t.amount)}</span>
                  <RowMenu onEdit={() => setEditing(t)} onDelete={() => setDeleting(t)} />
                </li>
              ))}
              <li className="flex items-center justify-between bg-muted/40 px-4 py-3 text-sm font-semibold">
                <span>
                  Net spent <span className="font-normal text-muted-foreground">· {list.data.total}</span>
                </span>
                <Amount value={list.data.totals.net} />
              </li>
            </ul>
            {list.data.totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-5 py-3 text-sm">
                <span className="text-muted-foreground">
                  Page {list.data.page} of {list.data.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    <ChevronLeft /> Previous
                  </Button>
                  <Button variant="outline" size="sm" disabled={page >= list.data.totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next <ChevronRight />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => download('/reports/export', { type: 'transactions', format: 'csv', year: month.year, month: allMonths ? undefined : month.month }).catch((e) => toast.error(errorMessage(e)))}
        >
          <Download /> Export {allMonths ? `${month.year}` : 'this month'} as CSV
        </Button>
      </div>
      <ExpenseFormDialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} transaction={editing} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this expense?"
        description={deleting ? `${deleting.description} · ${formatMoney(deleting.amount)} on ${formatDate(deleting.date)}` : undefined}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  );
}

function RowMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Expense actions">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem destructive onSelect={onDelete}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Recurring expenses are set up from the expense form ("Recurring expense"). There is no separate
 * tab: this strip appears only when one is due, so it can be logged (or stopped) in one click.
 */
function DueRecurring() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['recurring'], queryFn: () => api<RecurringItem[]>('/recurring') });
  const log = useMutation({
    // One key per item and due date: logging the same due payment twice returns the first record.
    mutationFn: (r: RecurringItem) => api<Transaction>(`/recurring/${r.id}/log`, { method: 'POST', body: {}, idempotencyKey: `log-${r.id}-${r.nextDueDate}` }),
    onSuccess: async (t) => {
      toast.success(`Logged ${t.description} · ${formatMoney(t.amount)}`);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const stop = useMutation({
    mutationFn: (id: string) => api(`/recurring/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Recurring expense stopped');
      await queryClient.invalidateQueries({ queryKey: ['recurring'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const today = todayIso();
  const due = (list.data ?? []).filter((r) => r.active && r.nextDueDate <= today);
  if (!due.length) return null;
  return (
    <Alert tone="info" title={`${due.length} recurring expense${due.length === 1 ? ' is' : 's are'} due`}>
      <ul className="mt-2 grid gap-2">
        {due.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <CategoryIcon icon={r.category.icon} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{r.description}</span>
              <span className="ml-2 inline-flex items-center gap-1 text-xs opacity-80">
                <CalendarClock className="size-3.5" aria-hidden /> {humanize(r.frequency)} · due {formatDate(r.nextDueDate)}
              </span>
            </span>
            <Amount value={r.amount} className="font-semibold" />
            <Button size="sm" loading={log.isPending && log.variables?.id === r.id} onClick={() => log.mutate(r)}>
              Log payment
            </Button>
            <Button size="sm" variant="ghost" loading={stop.isPending && stop.variables === r.id} onClick={() => stop.mutate(r.id)}>
              Stop
            </Button>
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<ImportResult | null>(null);
  React.useEffect(() => {
    if (open) {
      setFile(null);
      setPreview(null);
    }
  }, [open]);
  const run = useMutation({
    mutationFn: ({ dryRun }: { dryRun: boolean }) => {
      const body = new FormData();
      body.append('file', file!);
      return api<ImportResult>(`/transactions/import${dryRun ? '?dryRun=true' : ''}`, { method: 'POST', body });
    },
    onSuccess: async (result) => {
      if (result.dryRun) {
        setPreview(result);
      } else {
        toast.success(`Imported ${result.imported} expense${result.imported === 1 ? '' : 's'}${result.duplicates.length ? ` · ${result.duplicates.length} duplicates skipped` : ''}`);
        onOpenChange(false);
        await invalidateFinance(queryClient);
      }
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Import expenses from CSV</DialogTitle>
          <DialogDescription>
            Columns: <code className="text-xs">date, description, amount</code> (or debit/withdrawal), optionally category, payment_method, merchant. Dates like 2026-12-01 or 01/12/2026. Rows already imported are skipped automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center hover:bg-muted/50">
            <FileUp className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">{file ? file.name : 'Choose a .csv file (max 1 MB)'}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f && f.size > 1024 * 1024) {
                  toast.error('That file is larger than 1 MB');
                  return;
                }
                setFile(f);
                setPreview(null);
              }}
            />
          </label>
          <Button variant="link" size="sm" className="justify-self-start px-0" onClick={() => download('/transactions/import/template', undefined, 'walletwise-import-template.csv').catch((e) => toast.error(errorMessage(e)))}>
            <Download /> Download template
          </Button>
          {preview && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs text-muted-foreground">Ready</p><p className="font-semibold">{preview.importable}</p></div>
                <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Duplicates</p><p className="font-semibold">{preview.duplicates.length}</p></div>
                <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Skipped</p><p className="font-semibold">{preview.skipped.length}</p></div>
                <div className="rounded-lg bg-red-50 p-3"><p className="text-xs text-muted-foreground">Errors</p><p className="font-semibold">{preview.errors.length}</p></div>
              </div>
              {preview.errors.length > 0 && (
                <Alert tone="warning" title="Rows with problems (they won’t be imported)">
                  <ul className="max-h-24 overflow-auto text-xs">
                    {preview.errors.slice(0, 10).map((e) => (
                      <li key={e.line}>Line {e.line}: {e.reason}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              {preview.preview.length > 0 && (
                <div className="max-h-56 overflow-auto rounded-lg border">
                  <Table>
                    <thead>
                      <tr><Th>Date</Th><Th>Description</Th><Th>Category</Th><Th className="text-right">Amount</Th></tr>
                    </thead>
                    <tbody>
                      {preview.preview.map((p, i) => (
                        <tr key={i}><Td className="whitespace-nowrap">{p.date}</Td><Td>{p.description}</Td><Td>{p.category}</Td><Td className="tabular text-right">{formatMoney(p.amount)}</Td></tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
              <p className="text-sm">Total to import: <span className="font-semibold">{formatMoney(preview.totalAmount)}</span></p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          {!preview ? (
            <Button disabled={!file} loading={run.isPending} onClick={() => run.mutate({ dryRun: true })}>Preview import</Button>
          ) : (
            <Button disabled={!preview.importable} loading={run.isPending} onClick={() => run.mutate({ dryRun: false })}>
              Import {preview.importable} expense{preview.importable === 1 ? '' : 's'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
