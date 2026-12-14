import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog, Field } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Switch } from '@/components/ui/switch';
import { useSubmitKey } from '@/hooks/use-submit-key';
import { api, errorMessage } from '@/lib/api';
import { announceBudgetUpdates, type BudgetGoalUpdate } from '@/lib/budget-updates';
import { currentYearMonth, formatMoney, monthName, todayIso } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { Goal } from '@/lib/types';
import { suggestedMonthly } from '@/lib/goals';
import { cleanMoney, moneyField, optionalMoneyField, pastOrTodayDate } from '@/lib/validation';

export const GOAL_TYPES = [
  { value: 'EMERGENCY_FUND', label: 'Emergency fund' },
  { value: 'EDUCATION', label: 'Education' },
  { value: 'TRAVEL', label: 'Travel' },
  { value: 'VEHICLE', label: 'Vehicle' },
  { value: 'HOME', label: 'Home' },
  { value: 'GADGET', label: 'Gadget' },
  { value: 'LONG_TERM', label: 'Long-term savings' },
  { value: 'CUSTOM', label: 'Custom' },
] as const;

const goalSchema = z.object({
  name: z.string().trim().min(2, 'Name your goal').max(60),
  type: z.enum(['EMERGENCY_FUND', 'EDUCATION', 'TRAVEL', 'VEHICLE', 'HOME', 'GADGET', 'LONG_TERM', 'CUSTOM']),
  targetAmount: moneyField({ label: 'Target' }),
  monthlyTarget: optionalMoneyField(),
  targetDate: z.string().refine((v) => !v || v > todayIso(), 'Target date must be in the future'),
  priority: z.coerce.number().int().min(1).max(5),
  initialSaved: optionalMoneyField(),
  notes: z.string().max(300).optional(),
});
type GoalIn = z.input<typeof goalSchema>;
type GoalOut = z.output<typeof goalSchema>;

export function GoalFormDialog({ goal, open, onOpenChange }: { goal: Goal | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const form = useForm<GoalIn, unknown, GoalOut>({ resolver: zodResolver(goalSchema) });
  const [addToBudget, setAddToBudget] = React.useState(true);
  const submitKey = useSubmitKey(open);
  const thisMonth = monthName(currentYearMonth().month);
  React.useEffect(() => {
    if (!open) return;
    form.reset({
      name: goal?.name ?? '',
      type: (goal?.type as GoalIn['type']) ?? 'CUSTOM',
      targetAmount: goal?.targetAmount.replace(/\.00$/, '') ?? '',
      monthlyTarget: goal?.monthlyTarget?.replace(/\.00$/, '') ?? '',
      targetDate: goal?.targetDate ?? '',
      priority: goal?.priority ?? 3,
      initialSaved: '',
      notes: goal?.notes ?? '',
    });
    setAddToBudget(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, goal]);
  const mutation = useMutation({
    mutationFn: (v: GoalOut) => {
      if (goal) {
        return api(`/goals/${goal.id}`, {
          method: 'PATCH',
          body: { name: v.name, type: v.type, targetAmount: v.targetAmount, monthlyTarget: v.monthlyTarget || null, targetDate: v.targetDate || null, priority: v.priority, notes: v.notes },
        });
      }
      return api<{ budgetUpdates?: BudgetGoalUpdate[] }>('/goals', {
        method: 'POST',
        body: { ...v, monthlyTarget: v.monthlyTarget || undefined, targetDate: v.targetDate || undefined, initialSaved: v.initialSaved || undefined, notes: v.notes || undefined, addToBudget },
        idempotencyKey: submitKey.key,
      });
    },
    onSuccess: async (result, v) => {
      submitKey.renew();
      const updates = (result as { budgetUpdates?: BudgetGoalUpdate[] } | undefined)?.budgetUpdates;
      if (!updates?.length) toast.success(goal ? 'Goal updated' : 'Goal created');
      announceBudgetUpdates(updates, v.name, navigate);
      onOpenChange(false);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const e = form.formState.errors;
  const watched = form.watch();
  const num = (v: string | undefined) => {
    const n = Number(cleanMoney(v ?? ''));
    return Number.isFinite(n) ? n : 0;
  };
  // Already saved: the opening amount for a new goal, the recorded savings for an existing one.
  const plan = suggestedMonthly(num(watched.targetAmount), goal ? Number(goal.savedAmount) : num(watched.initialSaved), watched.targetDate ?? '', todayIso());
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{goal ? 'Edit goal' : 'New savings goal'}</DialogTitle>
          <DialogDescription>Set a target, and optionally a date or monthly amount. Estimates are projections, not guarantees.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Goal name" htmlFor="g-name" error={e.name?.message} className="col-span-2 sm:col-span-1">
              <Input id="g-name" placeholder="e.g. New laptop" {...form.register('name')} />
            </Field>
            <Field label="Type" htmlFor="g-type" className="col-span-2 sm:col-span-1">
              <NativeSelect id="g-type" {...form.register('type')}>
                {GOAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Target amount" htmlFor="g-target" error={e.targetAmount?.message}>
              <MoneyInput id="g-target" aria-invalid={!!e.targetAmount} {...form.register('targetAmount')} />
            </Field>
            <Field label="Target date" htmlFor="g-date" optional error={e.targetDate?.message}>
              <Input id="g-date" type="date" min={todayIso()} {...form.register('targetDate')} />
            </Field>
            <Field
              label="Monthly contribution"
              htmlFor="g-monthly"
              optional
              error={e.monthlyTarget?.message}
              hint={
                plan ? (
                  <span aria-live="polite">
                    {formatMoney(plan.amount)}/month reaches it by the date ({formatMoney(plan.remaining)} over {plan.months} {plan.months === 1 ? 'month' : 'months'}).{' '}
                    {cleanMoney(watched.monthlyTarget ?? '') !== String(plan.amount) && (
                      <button type="button" className="font-medium text-iris-strong underline-offset-4 hover:underline" onClick={() => form.setValue('monthlyTarget', String(plan.amount), { shouldValidate: true })}>
                        Use this
                      </button>
                    )}
                  </span>
                ) : (
                  'Add a target date and we’ll work this out'
                )
              }
            >
              <MoneyInput id="g-monthly" {...form.register('monthlyTarget')} />
            </Field>
            <Field label="Priority" htmlFor="g-priority" hint="Higher priority goals are funded first">
              <NativeSelect id="g-priority" {...form.register('priority')}>
                <option value={1}>1 — Highest</option>
                <option value={2}>2 — High</option>
                <option value={3}>3 — Normal</option>
                <option value={4}>4 — Low</option>
                <option value={5}>5 — Lowest</option>
              </NativeSelect>
            </Field>
            {!goal && (
              <Field label="Already saved" htmlFor="g-initial" optional hint="Recorded as an opening contribution" error={e.initialSaved?.message} className="col-span-2">
                <MoneyInput id="g-initial" {...form.register('initialSaved')} />
              </Field>
            )}
            <Field label="Notes" htmlFor="g-notes" optional className="col-span-2">
              <Textarea id="g-notes" rows={2} {...form.register('notes')} />
            </Field>
            {!goal && (
              <label className="col-span-2 flex items-start justify-between gap-4 rounded-xl border bg-muted/40 px-3.5 py-3">
                <span>
                  <span className="block text-sm font-medium">Add to my {thisMonth} budget</span>
                  <span className="block text-xs text-muted-foreground">Sets aside the monthly amount from money that isn’t planned yet or from flexible spending. Your commitments are never touched.</span>
                </span>
                <Switch checked={addToBudget} onCheckedChange={setAddToBudget} aria-label={`Add to my ${thisMonth} budget`} />
              </label>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>{goal ? 'Save' : 'Create goal'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const contributionSchema = z.object({
  amount: moneyField(),
  date: pastOrTodayDate,
  type: z.enum(['CONTRIBUTION', 'WITHDRAWAL']),
  note: z.string().max(200).optional(),
});
type ContribIn = z.input<typeof contributionSchema>;
type ContribOut = z.output<typeof contributionSchema>;

export function ContributionDialog({ goal, open, onOpenChange }: { goal: Goal | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<ContribIn, unknown, ContribOut>({ resolver: zodResolver(contributionSchema) });
  React.useEffect(() => {
    if (open) form.reset({ amount: goal?.monthlyContributionTarget?.replace(/\.00$/, '') ?? '', date: todayIso(), type: 'CONTRIBUTION', note: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, goal]);
  const contribKey = useSubmitKey(open);
  const mutation = useMutation({
    mutationFn: (v: ContribOut) => api(`/goals/${goal!.id}/contributions`, { method: 'POST', body: { ...v, note: v.note || undefined }, idempotencyKey: contribKey.key }),
    onSuccess: async (_d, v) => {
      contribKey.renew();
      toast.success(v.type === 'WITHDRAWAL' ? 'Withdrawal recorded' : `Saved ${formatMoney(v.amount)} towards ${goal?.name}`);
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
          <DialogTitle>Record a contribution</DialogTitle>
          <DialogDescription>Only money you’ve actually moved into savings counts as saved.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          <Field label="Type" htmlFor="c-type">
            <NativeSelect id="c-type" {...form.register('type')}>
              <option value="CONTRIBUTION">Contribution (money saved)</option>
              <option value="WITHDRAWAL">Withdrawal (money taken out)</option>
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount" htmlFor="c-amount" error={e.amount?.message}>
              <MoneyInput id="c-amount" autoFocus aria-invalid={!!e.amount} {...form.register('amount')} />
            </Field>
            <Field label="Date" htmlFor="c-date" error={e.date?.message}>
              <Input id="c-date" type="date" max={todayIso()} {...form.register('date')} />
            </Field>
          </div>
          <Field label="Note" htmlFor="c-note" optional>
            <Input id="c-note" placeholder="e.g. Moved to savings account" {...form.register('note')} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type GoalRemoval = { goal: Pick<Goal, 'id' | 'name' | 'savedAmount'>; mode: 'archive' | 'delete' } | null;

/** Confirms archiving (history kept) or permanently deleting (history erased) a goal. */
export function GoalRemovalDialog({ removal, onClose, onDeleted }: { removal: GoalRemoval; onClose: () => void; onDeleted?: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: ({ goal, mode }: NonNullable<GoalRemoval>) =>
      api<{ budgetUpdates?: BudgetGoalUpdate[] }>(mode === 'delete' ? `/goals/${goal.id}/permanent` : `/goals/${goal.id}`, { method: 'DELETE' }),
    onSuccess: async (data, { goal, mode }) => {
      onClose();
      if (mode === 'delete') {
        // Drop the cached detail first so an open detail page doesn't refetch a goal that no longer exists.
        queryClient.removeQueries({ queryKey: ['goals', 'detail', goal.id] });
        onDeleted?.();
      }
      toast.success(mode === 'delete' ? `“${goal.name}” deleted` : `“${goal.name}” archived`);
      announceBudgetUpdates(data?.budgetUpdates, goal.name, navigate);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const goal = removal?.goal;
  const hasSavings = goal ? Number(goal.savedAmount) > 0 : false;
  const deleting = removal?.mode === 'delete';
  return (
    <ConfirmDialog
      open={Boolean(removal)}
      onOpenChange={(open) => !open && !mutation.isPending && onClose()}
      title={deleting ? 'Delete this goal permanently?' : 'Archive this goal?'}
      description={
        !goal ? undefined : deleting ? (
          <>
            “{goal.name}”{hasSavings ? <> and its {formatMoney(goal.savedAmount)} of saved contributions</> : null} will be permanently deleted.
            {hasSavings && ' Those contributions will no longer count as savings in My Portfolio or reports.'} This can’t be undone.
            {hasSavings && ' To keep the history, archive it instead.'}
          </>
        ) : (
          'Its history is kept. You can reactivate it later from the Archived tab.'
        )
      }
      confirmLabel={deleting ? 'Delete permanently' : 'Archive'}
      destructive={deleting}
      loading={mutation.isPending}
      onConfirm={() => removal && mutation.mutate(removal)}
    />
  );
}
