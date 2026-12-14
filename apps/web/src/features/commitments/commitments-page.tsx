import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { CategoryIcon } from '@/components/category-icon';
import { Amount, ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, StatCard } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { useSubmitKey } from '@/hooks/use-submit-key';
import { api, errorMessage } from '@/lib/api';
import { formatMoney, humanize } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { Commitment, CommitmentList } from '@/lib/types';
import { moneyField } from '@/lib/validation';

const TYPES = ['RENT', 'HOSTEL_FEES', 'FOOD', 'TRANSPORT', 'UTILITIES', 'MOBILE_INTERNET', 'EMI', 'FAMILY_SUPPORT', 'SUBSCRIPTION', 'INSURANCE', 'EDUCATION', 'OTHER'] as const;
const TYPE_LABEL: Record<string, string> = { HOSTEL_FEES: 'Hostel / PG fees', MOBILE_INTERNET: 'Mobile & internet', EMI: 'Loan EMI', FAMILY_SUPPORT: 'Family support' };
const label = (t: string) => TYPE_LABEL[t] ?? humanize(t);

const schema = z
  .object({
    name: z.string().trim().min(1, 'Name this commitment').max(60),
    type: z.enum(TYPES),
    kind: z.enum(['FIXED', 'ESTIMATED']),
    amount: moneyField(),
    frequency: z.enum(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']),
    dueDay: z.string().refine((v) => v === '' || (Number(v) >= 1 && Number(v) <= 31), 'Day must be 1–31'),
    startDate: z.string(),
    endDate: z.string(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { path: ['endDate'], message: 'End date must be after start date' });
type FormIn = z.input<typeof schema>;
type FormOut = z.output<typeof schema>;

export function CommitmentsPage() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['commitments'], queryFn: () => api<CommitmentList>('/commitments') });
  const [editing, setEditing] = React.useState<Commitment | 'new' | null>(null);
  const [archiving, setArchiving] = React.useState<Commitment | null>(null);
  const archive = useMutation({
    mutationFn: (id: string) => api(`/commitments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Commitment removed. Past budgets keep their record.');
      setArchiving(null);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div>
      <PageHeader
        title="Commitments"
        description="Fixed obligations and essential estimates. Your budget reserves these first."
        actions={<Button onClick={() => setEditing('new')}><Plus /> Add commitment</Button>}
      />
      {list.isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Fixed commitments" value={<Amount value={list.data.totals.monthlyFixed} />} hint="Per month" />
            <StatCard label="Essential estimates" value={<Amount value={list.data.totals.monthlyEstimated} />} hint="Food, transport…" />
            <StatCard label="Total committed" emphasis value={<Amount value={list.data.totals.monthlyTotal} />} hint="Monthly equivalent" />
          </div>
          {!list.data.items.length ? (
            <EmptyState icon={Repeat} title="No commitments yet" description="Add rent, EMIs, family support and other regular payments." action={<Button onClick={() => setEditing('new')}><Plus /> Add commitment</Button>} />
          ) : (
            <Card>
              <ul className="divide-y">
                {list.data.items.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <CategoryIcon icon={c.category.icon} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{c.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {label(c.type)} · {humanize(c.frequency)}
                        {c.frequency !== 'MONTHLY' && ` (${formatMoney(c.monthlyAmount)}/month)`}
                        {c.dueDay && ` · due on day ${c.dueDay}`}
                        {c.endDate && ` · ends ${c.endDate}`}
                      </p>
                    </div>
                    <Badge variant={c.kind === 'FIXED' ? 'secondary' : 'outline'}>{c.kind === 'FIXED' ? 'Fixed' : 'Estimate'}</Badge>
                    <Amount value={c.amount} className="font-semibold" />
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}><Pencil /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${c.name}`} onClick={() => setArchiving(c)}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
      <CommitmentDialog commitment={editing === 'new' ? null : editing} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Remove ${archiving?.name}?`}
        description="Future budgets won’t include it. Approved budgets are unchanged."
        confirmLabel="Remove"
        destructive
        loading={archive.isPending}
        onConfirm={() => archiving && archive.mutate(archiving.id)}
      />
    </div>
  );
}

function CommitmentDialog({ commitment, open, onOpenChange }: { commitment: Commitment | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<FormIn, unknown, FormOut>({ resolver: zodResolver(schema) });
  React.useEffect(() => {
    if (!open) return;
    form.reset({
      name: commitment?.name ?? '',
      type: (commitment?.type as FormIn['type']) ?? 'RENT',
      kind: commitment?.kind ?? 'FIXED',
      amount: commitment?.amount.replace(/\.00$/, '') ?? '',
      frequency: (commitment?.frequency as FormIn['frequency']) ?? 'MONTHLY',
      dueDay: commitment?.dueDay ? String(commitment.dueDay) : '',
      startDate: commitment?.startDate ?? '',
      endDate: commitment?.endDate ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, commitment]);
  const submitKey = useSubmitKey(open);
  const mutation = useMutation({
    mutationFn: (v: FormOut) => {
      const body = {
        ...v,
        dueDay: v.dueDay ? Number(v.dueDay) : commitment ? null : undefined,
        startDate: v.startDate || (commitment ? null : undefined),
        endDate: v.endDate || (commitment ? null : undefined),
      };
      return commitment ? api(`/commitments/${commitment.id}`, { method: 'PATCH', body }) : api('/commitments', { method: 'POST', body, idempotencyKey: submitKey.key });
    },
    onSuccess: async () => {
      submitKey.renew();
      toast.success(commitment ? 'Commitment updated' : 'Commitment added');
      onOpenChange(false);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{commitment ? 'Edit commitment' : 'Add commitment'}</DialogTitle>
          <DialogDescription>Changes apply to budgets you generate from now on.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <Field label="Name" htmlFor="cm-name" error={e.name?.message}>
            <Input id="cm-name" placeholder="e.g. Flat rent" {...form.register('name')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" htmlFor="cm-type">
              <NativeSelect id="cm-type" {...form.register('type', { onChange: (ev) => form.setValue('kind', ['FOOD', 'TRANSPORT'].includes(ev.target.value) ? 'ESTIMATED' : 'FIXED') })}>
                {TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Kind" htmlFor="cm-kind" hint="Estimates are for variable essentials">
              <NativeSelect id="cm-kind" {...form.register('kind')}>
                <option value="FIXED">Fixed amount</option>
                <option value="ESTIMATED">Estimate</option>
              </NativeSelect>
            </Field>
            <Field label="Amount" htmlFor="cm-amount" error={e.amount?.message}>
              <MoneyInput id="cm-amount" aria-invalid={!!e.amount} {...form.register('amount')} />
            </Field>
            <Field label="Frequency" htmlFor="cm-freq">
              <NativeSelect id="cm-freq" {...form.register('frequency')}>
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </NativeSelect>
            </Field>
            <Field label="Due day" htmlFor="cm-due" optional error={e.dueDay?.message}>
              <Input id="cm-due" inputMode="numeric" placeholder="1–31" {...form.register('dueDay')} />
            </Field>
            <div />
            <Field label="Starts" htmlFor="cm-start" optional>
              <Input id="cm-start" type="date" {...form.register('startDate')} />
            </Field>
            <Field label="Ends" htmlFor="cm-end" optional hint="e.g. last EMI" error={e.endDate?.message}>
              <Input id="cm-end" type="date" {...form.register('endDate')} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>{commitment ? 'Save' : 'Add commitment'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
