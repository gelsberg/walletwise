import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, Landmark, Pencil, Plus, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ChartCard } from '@/components/charts/chart-card';
import { GroupedBarChart, SERIES } from '@/components/charts/charts';
import { Amount, defaultYearFor, EmptyState, ErrorState, Field, PageHeader, StatCard, YearPicker } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/auth-context';
import { useSubmitKey } from '@/hooks/use-submit-key';
import { api, errorMessage } from '@/lib/api';
import { currentYearMonth, formatMoney, MONTHS } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { SalaryRecord, SalarySummary } from '@/lib/types';
import { cn } from '@/lib/utils';
import { moneyField, optionalMoneyField } from '@/lib/validation';

const salarySchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(2100),
    month: z.coerce.number().int().min(1).max(12),
    amountBasis: z.enum(['TAKE_HOME', 'GROSS']),
    takeHomeAmount: optionalMoneyField(),
    grossAmount: optionalMoneyField(),
    deductions: optionalMoneyField(),
    payDate: z.string().optional(),
    notes: z.string().max(500).optional(),
    incomeSources: z.array(
      z.object({
        type: z.enum(['BONUS', 'FREELANCE', 'STIPEND', 'RENTAL', 'INTEREST', 'ALLOWANCE', 'OTHER']),
        name: z.string().trim().min(1, 'Name this income').max(60),
        amount: moneyField(),
        isRecurring: z.boolean(),
      }),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.amountBasis === 'TAKE_HOME' && !v.takeHomeAmount) ctx.addIssue({ code: 'custom', path: ['takeHomeAmount'], message: 'Enter your take-home salary' });
    if (v.amountBasis === 'GROSS') {
      if (!v.grossAmount) ctx.addIssue({ code: 'custom', path: ['grossAmount'], message: 'Enter your gross salary' });
      if (v.grossAmount && v.deductions && Number(v.deductions) > Number(v.grossAmount)) ctx.addIssue({ code: 'custom', path: ['deductions'], message: 'Deductions cannot exceed gross salary' });
    }
  });
type SalaryIn = z.input<typeof salarySchema>;
type SalaryOut = z.output<typeof salarySchema>;

export function SalaryPage() {
  const { user } = useAuth();
  const [basis, setBasis] = React.useState<'CALENDAR' | 'INDIAN_FY'>(user?.preferences.yearBasis ?? 'CALENDAR');
  const [year, setYear] = React.useState(() => defaultYearFor(basis));
  const [editing, setEditing] = React.useState<SalaryRecord | null | 'new'>(null);
  const history = useQuery({ queryKey: ['salary', 'list'], queryFn: () => api<SalaryRecord[]>('/salary') });
  const summary = useQuery({ queryKey: ['salary', 'summary', year, basis], queryFn: () => api<SalarySummary>('/salary/summary', { query: { year, basis } }) });

  return (
    <div>
      <PageHeader
        title="Salary"
        description="Each month is stored separately, so past months never change when your salary does."
        actions={
          <>
            <YearPicker year={year} basis={basis} onChange={setYear} />
            <Tabs
              value={basis}
              onValueChange={(v) => {
                const b = v as typeof basis;
                setBasis(b);
                setYear(defaultYearFor(b));
              }}
            >
              <TabsList>
                <TabsTrigger value="CALENDAR">Calendar</TabsTrigger>
                <TabsTrigger value="INDIAN_FY">Financial year</TabsTrigger>
              </TabsList>
            </Tabs>
            <Button onClick={() => setEditing('new')}>
              <Plus /> Add month
            </Button>
          </>
        }
      />
      <div className="grid gap-5">
        {summary.data ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Annual income" value={<Amount value={summary.data.annualTotal} />} hint={`${summary.data.monthsRecorded} of 12 months recorded`} />
            <StatCard label="Take-home total" value={<Amount value={summary.data.annualTakeHome} />} />
            <StatCard label="Additional income" value={<Amount value={summary.data.annualAdditional} />} />
            <StatCard label="Monthly average" value={<Amount value={summary.data.averageMonthly} />} hint="Across recorded months" />
          </div>
        ) : (
          <Skeleton className="h-24 rounded-xl" />
        )}
        {summary.data && summary.data.monthsRecorded > 0 && (
          <ChartCard
            title="Monthly income"
            description={summary.data.label}
            rows={summary.data.months}
            columns={[{ key: 'label', label: 'Month' }, { key: 'total', label: 'Income', money: true }]}
          >
            <GroupedBarChart ariaLabel="Monthly income" height={220} data={summary.data.months.map((m) => ({ ...m, total: m.total ?? 0 }))} xKey="label" series={[{ key: 'total', label: 'Income', color: SERIES.income }]} />
          </ChartCard>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Salary history</CardTitle>
          </CardHeader>
          <CardContent>
            {history.isPending ? (
              <Skeleton className="h-40" />
            ) : history.isError ? (
              <ErrorState error={history.error} onRetry={() => history.refetch()} />
            ) : !history.data.length ? (
              <EmptyState icon={Landmark} title="No salary recorded" description="Add your first month to start planning." action={<Button onClick={() => setEditing('new')}><Plus /> Add salary</Button>} className="border-0" />
            ) : (
              <ul className="divide-y">
                {history.data.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{r.label}</p>
                      <p className="text-xs text-muted-foreground">
                        Take-home {formatMoney(r.takeHomeAmount)}
                        {r.grossAmount && ` · gross ${formatMoney(r.grossAmount)}`}
                        {Number(r.additionalIncome) > 0 && ` · + ${formatMoney(r.additionalIncome)} additional`}
                      </p>
                    </div>
                    {r.changeFromPreviousMonth && Number(r.changeFromPreviousMonth.amount) !== 0 && (
                      <Badge variant={Number(r.changeFromPreviousMonth.amount) > 0 ? 'good' : 'warning'}>
                        {Number(r.changeFromPreviousMonth.amount) > 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                        {formatMoney(r.changeFromPreviousMonth.amount, { signed: true })} ({r.changeFromPreviousMonth.percent}%)
                      </Badge>
                    )}
                    <Amount value={r.totalIncome} className="font-semibold" />
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${r.label}`} onClick={() => setEditing(r)}>
                      <Pencil />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <SalaryFormDialog record={editing === 'new' ? null : editing} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
    </div>
  );
}

function SalaryFormDialog({ record, open, onOpenChange }: { record: SalaryRecord | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const now = currentYearMonth();
  const form = useForm<SalaryIn, unknown, SalaryOut>({ resolver: zodResolver(salarySchema) });
  const sources = useFieldArray({ control: form.control, name: 'incomeSources' });
  const year = form.watch('year');
  const month = form.watch('month');

  React.useEffect(() => {
    if (!open) return;
    if (record) {
      form.reset({
        year: record.year,
        month: record.month,
        amountBasis: record.amountBasis,
        takeHomeAmount: record.takeHomeAmount.replace(/\.00$/, ''),
        grossAmount: record.grossAmount?.replace(/\.00$/, '') ?? '',
        deductions: record.deductions?.replace(/\.00$/, '') ?? '',
        payDate: record.payDate ?? '',
        notes: record.notes ?? '',
        incomeSources: record.incomeSources.map((s) => ({ type: s.type as never, name: s.name, amount: s.amount.replace(/\.00$/, ''), isRecurring: s.isRecurring })),
      });
    } else {
      form.reset({ year: now.year, month: now.month, amountBasis: 'TAKE_HOME', takeHomeAmount: '', grossAmount: '', deductions: '', payDate: '', notes: '', incomeSources: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record]);

  // New month: prefill from the latest earlier month (salary + recurring income).
  React.useEffect(() => {
    if (!open || record || !year || !month) return;
    let cancelled = false;
    api<{ defaults: { amountBasis: 'TAKE_HOME' | 'GROSS'; takeHomeAmount: string; grossAmount: string | null; deductions: string | null; incomeSources: { type: string; name: string; amount: string; isRecurring: boolean }[] } | null }>(`/salary/defaults/${year}/${month}`)
      .then(({ defaults }) => {
        if (cancelled || !defaults || form.getValues('takeHomeAmount') || form.getValues('grossAmount')) return;
        form.setValue('amountBasis', defaults.amountBasis);
        form.setValue('takeHomeAmount', defaults.takeHomeAmount.replace(/\.00$/, ''));
        if (defaults.grossAmount) form.setValue('grossAmount', defaults.grossAmount.replace(/\.00$/, ''));
        if (defaults.deductions) form.setValue('deductions', defaults.deductions.replace(/\.00$/, ''));
        form.setValue('incomeSources', defaults.incomeSources.map((s) => ({ ...s, type: s.type as never, amount: s.amount.replace(/\.00$/, '') })));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, year, month]);

  const submitKey = useSubmitKey(open);
  const mutation = useMutation({
    mutationFn: (v: SalaryOut) => {
      const body = {
        amountBasis: v.amountBasis,
        ...(v.amountBasis === 'TAKE_HOME'
          ? { takeHomeAmount: v.takeHomeAmount, grossAmount: v.grossAmount || undefined }
          : { grossAmount: v.grossAmount, deductions: v.deductions || '0' }),
        payDate: v.payDate || undefined,
        notes: v.notes || undefined,
        incomeSources: v.incomeSources,
      };
      return record ? api(`/salary/${record.id}`, { method: 'PATCH', body }) : api('/salary', { method: 'POST', body: { ...body, year: v.year, month: v.month }, idempotencyKey: submitKey.key });
    },
    onSuccess: async () => {
      submitKey.renew();
      toast.success(record ? 'Salary updated' : 'Salary added');
      onOpenChange(false);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api(`/salary/${record!.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Salary record deleted');
      onOpenChange(false);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const e = form.formState.errors;
  const basis = form.watch('amountBasis');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{record ? `Edit ${record.label}` : 'Add monthly salary'}</DialogTitle>
          <DialogDescription>{record ? 'Only this month changes. Approved budgets keep the income they were approved with.' : 'One record per month. Values are pre-filled from your last month.'}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Month" htmlFor="sal-month">
              <NativeSelect id="sal-month" disabled={Boolean(record)} {...form.register('month')}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Year" htmlFor="sal-year">
              <NativeSelect id="sal-year" disabled={Boolean(record)} {...form.register('year')}>
                {Array.from({ length: 6 }, (_, i) => now.year - 4 + i).map((y) => <option key={y} value={y}>{y}</option>)}
              </NativeSelect>
            </Field>
          </div>
          <Tabs value={basis} onValueChange={(v) => form.setValue('amountBasis', v as 'TAKE_HOME' | 'GROSS')}>
            <TabsList className="w-full">
              <TabsTrigger value="TAKE_HOME" className="flex-1">Take-home</TabsTrigger>
              <TabsTrigger value="GROSS" className="flex-1">Gross + deductions</TabsTrigger>
            </TabsList>
          </Tabs>
          {basis === 'TAKE_HOME' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Take-home salary" htmlFor="sal-th" error={e.takeHomeAmount?.message}>
                <MoneyInput id="sal-th" aria-invalid={!!e.takeHomeAmount} {...form.register('takeHomeAmount')} />
              </Field>
              <Field label="Gross salary" htmlFor="sal-gross" optional error={e.grossAmount?.message}>
                <MoneyInput id="sal-gross" {...form.register('grossAmount')} />
              </Field>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Gross salary" htmlFor="sal-gross2" error={e.grossAmount?.message}>
                <MoneyInput id="sal-gross2" aria-invalid={!!e.grossAmount} {...form.register('grossAmount')} />
              </Field>
              <Field label="Monthly deductions" htmlFor="sal-ded" hint="PF, TDS, professional tax — take-home is calculated for you" error={e.deductions?.message}>
                <MoneyInput id="sal-ded" {...form.register('deductions')} />
              </Field>
            </div>
          )}
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Additional income</p>
              <Button type="button" variant="ghost" size="sm" onClick={() => sources.append({ type: 'OTHER', name: '', amount: '', isRecurring: false })}>
                <Plus /> Add
              </Button>
            </div>
            {sources.fields.length === 0 && <p className="text-xs text-muted-foreground">Bonus, freelance work, allowances…</p>}
            {sources.fields.map((f, i) => (
              <div key={f.id} className="grid grid-cols-[1fr_7rem_auto] gap-2 sm:grid-cols-[8rem_1fr_8rem_auto_auto] sm:items-center">
                <NativeSelect aria-label="Income type" className="hidden sm:block" {...form.register(`incomeSources.${i}.type`)}>
                  {['BONUS', 'FREELANCE', 'STIPEND', 'RENTAL', 'INTEREST', 'ALLOWANCE', 'OTHER'].map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}
                </NativeSelect>
                <Input aria-label="Income name" placeholder="Name" aria-invalid={!!e.incomeSources?.[i]?.name} {...form.register(`incomeSources.${i}.name`)} />
                <MoneyInput aria-label="Income amount" aria-invalid={!!e.incomeSources?.[i]?.amount} {...form.register(`incomeSources.${i}.amount`)} />
                <label className="hidden items-center gap-1.5 text-xs sm:flex">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" {...form.register(`incomeSources.${i}.isRecurring`)} /> Monthly
                </label>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove income" onClick={() => sources.remove(i)}><Trash2 /></Button>
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pay date" htmlFor="sal-paydate" optional>
              <Input id="sal-paydate" type="date" {...form.register('payDate')} />
            </Field>
            <Field label="Notes" htmlFor="sal-notes" optional>
              <Textarea id="sal-notes" rows={1} className="min-h-10" {...form.register('notes')} />
            </Field>
          </div>
          <DialogFooter className={cn(record && 'sm:justify-between')}>
            {record && (
              <Button type="button" variant="ghost" className="text-destructive" loading={remove.isPending} onClick={() => remove.mutate()}>
                <Trash2 /> Delete month
              </Button>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" loading={mutation.isPending}>{record ? 'Save changes' : 'Add salary'}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
