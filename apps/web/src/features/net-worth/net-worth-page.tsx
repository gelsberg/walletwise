import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Scale, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ChartCard } from '@/components/charts/chart-card';
import { SERIES, TrendAreaChart } from '@/components/charts/charts';
import { Amount, ConfirmDialog, EmptyState, ErrorState, Field, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { useSubmitKey } from '@/hooks/use-submit-key';
import { ChangeLine } from './change-line';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatMoney, todayIso } from '@/lib/format';
import { categoriesFor, loanCategoryFor, NET_WORTH_CATEGORIES } from '@/lib/net-worth';
import { invalidateFinance } from '@/lib/query';
import type { NetWorthCategory, NetWorthItem, NetWorthKind, NetWorthOverview } from '@/lib/types';
import { cn } from '@/lib/utils';
import { moneyField, pastOrTodayDate } from '@/lib/validation';

/** What the add/edit dialog opens with: an item to edit, or a (possibly pre-filled) new one. */
type DialogState = { item: NetWorthItem } | { draft: { kind: NetWorthKind; category?: NetWorthCategory; name?: string; value?: string; note?: string } } | null;

/**
 * Net worth = what you own − what you owe, from values the user enters. Walletwise never links to a
 * bank, so the page says plainly that these are the user's own estimates and flags old values.
 */
export function NetWorthPage() {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [deleting, setDeleting] = React.useState<NetWorthItem | null>(null);
  const overview = useQuery({ queryKey: ['net-worth'], queryFn: () => api<NetWorthOverview>('/net-worth') });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/net-worth/items/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Removed');
      setDeleting(null);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const add = (kind: NetWorthKind = 'ASSET') => setDialog({ draft: { kind } });

  return (
    <div>
      <PageHeader
        title="Net worth"
        description="What you own minus what you owe."
        actions={overview.data?.items.length ? <Button onClick={() => add()}><Plus /> Add an item</Button> : undefined}
      />
      {overview.isPending ? (
        <div className="grid gap-5">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => overview.refetch()} />
      ) : !overview.data.items.length ? (
        <GettingStarted data={overview.data} onAdd={setDialog} />
      ) : (
        <div className="grid gap-5">
          <Summary data={overview.data} />
          {overview.data.history.length >= 2 && <HistoryChart history={overview.data.history} />}
          <div className="grid gap-5 lg:grid-cols-2">
            <ItemList kind="ASSET" data={overview.data} onEdit={(item) => setDialog({ item })} onDelete={setDeleting} onAdd={() => add('ASSET')} />
            <ItemList kind="LIABILITY" data={overview.data} onEdit={(item) => setDialog({ item })} onDelete={setDeleting} onAdd={() => add('LIABILITY')} />
          </div>
          <RecordHints hints={hintsFrom(overview.data)} onAdd={setDialog} />
        </div>
      )}
      <ItemDialog state={dialog} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Remove “${deleting?.name ?? ''}”?`}
        description="Your net worth will be worked out without it. Past months keep the totals they had."
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  );
}

function Summary({ data }: { data: NetWorthOverview }) {
  const t = data.totals;
  const net = Number(t.netWorth);
  const stale = data.items.filter((i) => i.stale).length;
  return (
    <section aria-label="Net worth summary" className="brand-surface grid gap-6 rounded-3xl p-6 sm:p-7 lg:grid-cols-[1.35fr_1fr] lg:gap-10">
      <div className="flex min-w-0 flex-col">
        <p className="text-[15px] font-medium text-white/80">Your net worth</p>
        <p className={cn('figure mt-1 text-[44px] leading-none sm:text-[52px]', net < 0 ? 'text-[#fcc7c7]' : 'text-white')}>{formatMoney(net)}</p>
        <ChangeLine change={data.change} className="mt-3 text-white/85" />
        <p className="mt-auto pt-5 text-[13px] leading-snug text-white/65">
          Worked out from values you entered. Walletwise doesn’t connect to your bank, so treat this as an estimate.
          {stale > 0 && ` ${stale} ${stale === 1 ? 'value hasn’t' : 'values haven’t'} been updated in over 3 months.`}
        </p>
      </div>
      <dl className="grid content-center rounded-2xl bg-white/[0.06] px-4 ring-1 ring-white/10">
        {[
          { label: 'What you own', value: t.assets },
          { label: 'What you owe', value: t.liabilities },
        ].map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-4 border-b border-white/10 py-3 last:border-b-0">
            <dt className="text-[13.5px] text-white/75">{r.label}</dt>
            <dd className="figure text-[18px] text-white"><Amount value={r.value} /></dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-[13.5px] font-semibold text-white">Net worth</dt>
          <dd className="figure text-[18px] text-white"><Amount value={t.netWorth} /></dd>
        </div>
      </dl>
    </section>
  );
}

function HistoryChart({ history }: { history: NetWorthOverview['history'] }) {
  // The area chart starts at zero; if net worth ever dipped below it, show owned vs owed instead.
  const anyNegative = history.some((h) => h.netWorth < 0);
  return (
    <ChartCard
      title="Change over time"
      description={`${history[0].label} – ${history[history.length - 1].label} · a month without updates keeps the previous total`}
      rows={history}
      columns={[
        { key: 'label', label: 'Month' },
        { key: 'assets', label: 'Own', money: true },
        { key: 'liabilities', label: 'Owe', money: true },
        { key: 'netWorth', label: 'Net worth', money: true },
      ]}
    >
      <TrendAreaChart
        height={220}
        ariaLabel={anyNegative ? 'What you own and what you owe each month' : 'Net worth each month'}
        data={history}
        xKey="label"
        series={
          anyNegative
            ? [
                { key: 'assets', label: 'Own', color: SERIES.savings },
                { key: 'liabilities', label: 'Owe', color: SERIES.expenses },
              ]
            : [{ key: 'netWorth', label: 'Net worth', color: SERIES.savings }]
        }
      />
    </ChartCard>
  );
}

function ItemList({
  kind,
  data,
  onEdit,
  onDelete,
  onAdd,
}: {
  kind: NetWorthKind;
  data: NetWorthOverview;
  onEdit: (i: NetWorthItem) => void;
  onDelete: (i: NetWorthItem) => void;
  onAdd: () => void;
}) {
  const items = data.items.filter((i) => i.kind === kind);
  const asset = kind === 'ASSET';
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>{asset ? 'What you own' : 'What you owe'}</CardTitle>
          <CardDescription>{asset ? 'Bank balances, investments, property, gold' : 'Loans and card balances still to pay'}</CardDescription>
        </div>
        <Amount value={asset ? data.totals.assets : data.totals.liabilities} className="figure shrink-0 text-[18px]" />
      </CardHeader>
      <CardContent className="pt-0">
        {items.length ? (
          <ul className="divide-y">
            {items.map((i) => {
              const meta = NET_WORTH_CATEGORIES[i.category];
              return (
                <li key={i.id} className="flex items-center gap-3 py-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <meta.icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{i.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {meta.label} · {i.stale ? <span className="font-medium text-warning-text">last updated {formatDate(i.valuedOn)}</span> : `as of ${formatDate(i.valuedOn)}`}
                    </p>
                  </div>
                  <Amount value={i.value} className="shrink-0 text-[14px] font-semibold" />
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon-sm" aria-label={`Update ${i.name}`} onClick={() => onEdit(i)}><Pencil /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${i.name}`} onClick={() => onDelete(i)}><Trash2 /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-start gap-3 py-4">
            <p className="text-sm text-muted-foreground">{asset ? 'Nothing added yet.' : 'No loans or card balances. If that’s right, there’s nothing to add.'}</p>
            <Button variant="outline" size="sm" onClick={onAdd}><Plus /> {asset ? 'Add something you own' : 'Add a loan or card'}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type Hint = { key: string; title: string; body: string; cta: string; draft: NonNullable<DialogState> };

/** "42000.00" → "42000" for a friendlier pre-filled amount. */
const plain = (v: string) => String(Number(v));

/** Starting points from what Walletwise already knows, minus anything already added under that name. */
function hintsFrom(data: NetWorthOverview): Hint[] {
  const r = data.fromRecords;
  const added = new Set(data.items.map((i) => i.name.trim().toLowerCase()));
  const hints: Hint[] = [];
  if (r?.goalSavings) {
    hints.push({
      key: 'goals',
      title: `Goal savings: ${formatMoney(r.goalSavings)}`,
      body: 'Money you’ve put aside for your savings goals.',
      cta: 'Add as savings',
      draft: { draft: { kind: 'ASSET', category: 'CASH', name: 'Goal savings', value: plain(r.goalSavings) } },
    });
  }
  if (r?.investmentContributions) {
    hints.push({
      key: 'investments',
      title: `Investments: ${formatMoney(r.investmentContributions)} put in`,
      body: 'What you’ve invested so far. Update it to today’s value if you know it.',
      cta: 'Add as investments',
      draft: { draft: { kind: 'ASSET', category: 'INVESTMENTS', name: 'Investments', value: plain(r.investmentContributions) } },
    });
  }
  for (const loan of r?.loans ?? []) {
    hints.push({
      key: `loan-${loan.name}`,
      title: `${loan.name}: ${formatMoney(loan.monthlyPayment)} a month`,
      body: 'Add how much is still left to repay.',
      cta: 'Add the balance',
      draft: { draft: { kind: 'LIABILITY', category: loanCategoryFor(loan.name), name: loan.name } },
    });
  }
  return hints.filter((h) => !('draft' in h.draft) || !added.has((h.draft.draft.name ?? '').toLowerCase()));
}

function RecordHints({ hints, onAdd }: { hints: Hint[]; onAdd: (s: DialogState) => void }) {
  if (!hints.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>From your Walletwise records</CardTitle>
        <CardDescription>A quick start. You can change any value before saving.</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <ul className="divide-y">
          {hints.map((h) => (
            <li key={h.key} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">{h.title}</p>
                <p className="text-xs text-muted-foreground">{h.body}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => onAdd(h.draft)}>{h.cta}</Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** First visit: what this is, and starting points from what Walletwise already knows. */
function GettingStarted({ data, onAdd }: { data: NetWorthOverview; onAdd: (s: DialogState) => void }) {
  return (
    <div className="grid gap-5">
      <EmptyState
        icon={Scale}
        title="See what you’re worth"
        description="Add what you own (bank balances, investments, property, gold) and what you owe (loans, card balances). Your best estimates are fine, and you can update them any time."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => onAdd({ draft: { kind: 'ASSET' } })}><Plus /> Add something you own</Button>
            <Button variant="outline" onClick={() => onAdd({ draft: { kind: 'LIABILITY' } })}>Add a loan or card</Button>
          </div>
        }
      />
      <RecordHints hints={hintsFrom(data)} onAdd={onAdd} />
    </div>
  );
}

const schema = z.object({
  kind: z.enum(['ASSET', 'LIABILITY']),
  category: z.string().min(1, 'Choose a type'),
  name: z.string().trim().min(1, 'Give it a name').max(80),
  value: moneyField({ allowZero: true, label: 'Value' }),
  valuedOn: pastOrTodayDate,
  note: z.string().trim().max(200).optional(),
});
type In = z.input<typeof schema>;
type Out = z.output<typeof schema>;

function ItemDialog({ state, onClose }: { state: DialogState; onClose: () => void }) {
  const queryClient = useQueryClient();
  const open = state !== null;
  const editing = state && 'item' in state ? state.item : null;
  const form = useForm<In, unknown, Out>({ resolver: zodResolver(schema) });
  React.useEffect(() => {
    if (!state) return;
    if ('item' in state) {
      const i = state.item;
      form.reset({ kind: i.kind, category: i.category, name: i.name, value: i.value, valuedOn: i.valuedOn, note: i.note ?? '' });
    } else {
      const d = state.draft;
      form.reset({ kind: d.kind, category: d.category ?? categoriesFor(d.kind)[0].value, name: d.name ?? '', value: d.value ?? '', valuedOn: todayIso(), note: d.note ?? '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const submitKey = useSubmitKey(state);
  const mutation = useMutation({
    mutationFn: (v: Out) =>
      editing
        ? api(`/net-worth/items/${editing.id}`, { method: 'PATCH', body: { category: v.category, name: v.name, value: v.value, valuedOn: v.valuedOn, note: v.note ?? '' } })
        : api('/net-worth/items', { method: 'POST', body: { ...v, note: v.note || undefined }, idempotencyKey: submitKey.key }),
    onSuccess: async () => {
      submitKey.renew();
      toast.success(editing ? 'Updated' : 'Added');
      onClose();
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const kind = form.watch('kind') ?? 'ASSET';
  const category = form.watch('category') as NetWorthCategory | undefined;
  const asset = kind === 'ASSET';
  const e = form.formState.errors;
  const setKind = (k: NetWorthKind) => {
    form.setValue('kind', k);
    form.setValue('category', categoriesFor(k)[0].value);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{editing ? `Update ${editing.name}` : asset ? 'Add something you own' : 'Add something you owe'}</DialogTitle>
          <DialogDescription>Your best estimate is fine. You can update it whenever the value changes.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          {!editing && (
            <div role="radiogroup" aria-label="Type of item" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
              {(
                [
                  ['ASSET', 'I own it'],
                  ['LIABILITY', 'I owe it'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                  className={cn(
                    'h-9 rounded-full text-[13.5px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    kind === k && 'bg-card text-foreground shadow-[0_1px_2px_rgba(61,18,54,0.1),0_0_0_1px_rgba(61,18,54,0.05)]',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <Field label="Type" htmlFor="nw-category" error={e.category?.message}>
            <NativeSelect id="nw-category" {...form.register('category')}>
              {categoriesFor(kind).map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Name" htmlFor="nw-name" error={e.name?.message}>
            <Input id="nw-name" placeholder={category ? NET_WORTH_CATEGORIES[category]?.example : undefined} {...form.register('name')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={asset ? 'Worth today' : 'Still owed'} htmlFor="nw-value" error={e.value?.message}>
              <MoneyInput
                id="nw-value"
                aria-invalid={!!e.value}
                {...form.register('value', {
                  // A new value is today's value, unless the person picks another date.
                  onChange: () => editing && !form.formState.dirtyFields.valuedOn && form.setValue('valuedOn', todayIso()),
                })}
              />
            </Field>
            <Field label="As of" htmlFor="nw-date" error={e.valuedOn?.message}>
              <Input id="nw-date" type="date" max={todayIso()} {...form.register('valuedOn')} />
            </Field>
          </div>
          <Field label="Note" htmlFor="nw-note" optional error={e.note?.message}>
            <Input id="nw-note" placeholder={asset ? 'e.g. Market value from the bank app' : 'e.g. 18 EMIs left'} {...form.register('note')} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>{editing ? 'Save' : 'Add'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
