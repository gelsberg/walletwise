import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, TrendingUp } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Amount, ConfirmDialog, EmptyState, ErrorState, Field, MonthPicker, PageHeader, StatCard } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { Alert, Skeleton } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { useMonthParam } from '@/hooks/use-month';
import { useSubmitKey } from '@/hooks/use-submit-key';
import { api, errorMessage } from '@/lib/api';
import { formatDate, todayIso } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { Investment } from '@/lib/types';
import { moneyField, pastOrTodayDate } from '@/lib/validation';

const INSTRUMENTS = [
  { value: 'MUTUAL_FUND_SIP', label: 'Mutual fund SIP' },
  { value: 'PPF', label: 'PPF' },
  { value: 'EPF_VOLUNTARY', label: 'EPF / VPF' },
  { value: 'NPS', label: 'NPS' },
  { value: 'STOCKS', label: 'Stocks' },
  { value: 'FIXED_DEPOSIT', label: 'Fixed deposit' },
  { value: 'RECURRING_DEPOSIT', label: 'Recurring deposit' },
  { value: 'GOLD', label: 'Gold' },
  { value: 'OTHER', label: 'Other' },
] as const;
const instrumentLabel = (v: string) => INSTRUMENTS.find((i) => i.value === v)?.label ?? v;

const schema = z.object({
  instrument: z.enum(INSTRUMENTS.map((i) => i.value) as [string, ...string[]]),
  name: z.string().trim().min(1, 'Name it').max(80),
  amount: moneyField(),
  date: pastOrTodayDate,
  note: z.string().max(200).optional(),
});
type In = z.input<typeof schema>;
type Out = z.output<typeof schema>;

export function InvestmentsPage() {
  const [month, setMonth] = useMonthParam();
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Investment | null>(null);
  const list = useQuery({ queryKey: ['investments', month], queryFn: () => api<{ items: Investment[]; total: string; byInstrument: { instrument: string; amount: string }[] }>('/investments', { query: month }) });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/investments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Contribution removed');
      setDeleting(null);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div>
      <PageHeader title="Investments" description="Money you’ve put into investments. Tracked separately — never counted as spending." actions={<><MonthPicker value={month} onChange={setMonth} /><Button onClick={() => setOpen(true)}><Plus /> Record investment</Button></>} />
      <Alert tone="info" className="mb-4">Walletwise records contributions only. It doesn’t value your holdings or predict returns, and nothing here is investment advice.</Alert>
      {list.isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Invested this month" emphasis value={<Amount value={list.data.total} />} hint={`${list.data.items.length} contribution(s)`} />
            {list.data.byInstrument.slice(0, 2).map((b) => <StatCard key={b.instrument} label={instrumentLabel(b.instrument)} value={<Amount value={b.amount} />} />)}
          </div>
          {!list.data.items.length ? (
            <EmptyState icon={TrendingUp} title="No investment contributions this month" description="Record SIPs, PPF deposits and other contributions as you make them." action={<Button onClick={() => setOpen(true)}><Plus /> Record investment</Button>} />
          ) : (
            <Card>
              <ul className="divide-y">
                {list.data.items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><TrendingUp className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{i.name}</p>
                      <p className="text-xs text-muted-foreground">{instrumentLabel(i.instrument)} · {formatDate(i.date)}</p>
                    </div>
                    <Amount value={i.amount} className="font-semibold" />
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${i.name}`} onClick={() => setDeleting(i)}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
      <InvestmentDialog open={open} onOpenChange={setOpen} />
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this contribution?" confirmLabel="Delete" destructive loading={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting.id)} />
    </div>
  );
}

function InvestmentDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<In, unknown, Out>({ resolver: zodResolver(schema) });
  React.useEffect(() => {
    if (open) form.reset({ instrument: 'MUTUAL_FUND_SIP', name: '', amount: '', date: todayIso(), note: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submitKey = useSubmitKey(open);
  const mutation = useMutation({
    mutationFn: (v: Out) => api('/investments', { method: 'POST', body: { ...v, note: v.note || undefined }, idempotencyKey: submitKey.key }),
    onSuccess: async () => {
      submitKey.renew();
      toast.success('Investment recorded');
      onOpenChange(false);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Record an investment</DialogTitle>
          <DialogDescription>Log money you actually invested.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <Field label="Instrument" htmlFor="inv-inst">
            <NativeSelect id="inv-inst" {...form.register('instrument')}>
              {INSTRUMENTS.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Name" htmlFor="inv-name" error={e.name?.message}>
            <Input id="inv-name" placeholder="e.g. Nifty 50 index fund" {...form.register('name')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount" htmlFor="inv-amount" error={e.amount?.message}>
              <MoneyInput id="inv-amount" aria-invalid={!!e.amount} {...form.register('amount')} />
            </Field>
            <Field label="Date" htmlFor="inv-date" error={e.date?.message}>
              <Input id="inv-date" type="date" max={todayIso()} {...form.register('date')} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
