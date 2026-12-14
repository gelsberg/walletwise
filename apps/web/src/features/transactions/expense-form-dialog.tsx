import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Field } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { useCategories } from '@/hooks/use-categories';
import { useSubmitKey } from '@/hooks/use-submit-key';
import { api, errorMessage } from '@/lib/api';
import { PAYMENT_METHODS, todayIso } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { Transaction } from '@/lib/types';
import { moneyField, pastOrTodayDate } from '@/lib/validation';

interface CategorySuggestion {
  categoryId: string;
  source: 'history' | 'keyword';
  basedOn: string;
}

const suggestionReason = (s: CategorySuggestion) =>
  s.source === 'history' ? `Suggested from your earlier “${s.basedOn}” expense. Change it if needed.` : `Suggested because it mentions “${s.basedOn}”. Change it if needed.`;

export const expenseSchema = z.object({
  amount: moneyField(),
  categoryId: z.string().uuid('Choose a category'),
  date: pastOrTodayDate,
  description: z.string().trim().min(1, 'Add a short description').max(140, 'Keep it under 140 characters'),
  merchant: z.string().trim().max(80).optional(),
  paymentMethod: z.enum(['UPI', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'BANK_TRANSFER', 'OTHER']),
  type: z.enum(['EXPENSE', 'REFUND']),
  isRecurring: z.boolean(),
  recurrenceFrequency: z.enum(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']),
});
type ExpenseForm = z.input<typeof expenseSchema>;
type ExpenseValues = z.output<typeof expenseSchema>;

export function ExpenseFormDialog({ open, onOpenChange, transaction }: { open: boolean; onOpenChange: (o: boolean) => void; transaction?: Transaction | null }) {
  const queryClient = useQueryClient();
  const categories = useCategories('EXPENSE');
  const editing = Boolean(transaction);
  const defaults = React.useMemo<ExpenseForm>(
    () => ({
      amount: transaction?.amount ?? '',
      categoryId: transaction?.category.id ?? '',
      date: transaction?.date ?? todayIso(),
      description: transaction?.description ?? '',
      merchant: transaction?.merchant ?? '',
      paymentMethod: (transaction?.paymentMethod as ExpenseForm['paymentMethod']) ?? 'UPI',
      type: transaction?.type ?? 'EXPENSE',
      isRecurring: transaction?.isRecurring ?? false,
      recurrenceFrequency: 'MONTHLY',
    }),
    [transaction],
  );
  const form = useForm<ExpenseForm, unknown, ExpenseValues>({ resolver: zodResolver(expenseSchema), defaultValues: defaults });
  React.useEffect(() => {
    if (open) form.reset(defaults);
  }, [open, defaults, form]);

  // Suggest a category from the description, unless the person picked one themselves.
  const categoryChosen = React.useRef(false);
  const [suggestion, setSuggestion] = React.useState<CategorySuggestion | null>(null);
  React.useEffect(() => {
    categoryChosen.current = editing;
    setSuggestion(null);
  }, [open, editing]);
  const description = form.watch('description');
  React.useEffect(() => {
    if (!open || editing || categoryChosen.current) return;
    const text = (description ?? '').trim();
    if (text.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ suggestion: CategorySuggestion | null }>('/categories/suggest', { query: { q: text }, signal: controller.signal })
        .then(({ suggestion: s }) => {
          if (!s || categoryChosen.current || !categories.data?.some((c) => c.id === s.categoryId)) return;
          setSuggestion(s);
          form.setValue('categoryId', s.categoryId, { shouldValidate: form.formState.isSubmitted });
        })
        .catch(() => undefined); // a suggestion is a convenience; failures stay silent
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [description, open, editing, categories.data, form]);

  const submitKey = useSubmitKey(open);
  const mutation = useMutation({
    mutationFn: (values: ExpenseValues) => {
      const body = { ...values, merchant: values.merchant || undefined };
      if (editing) {
        const { recurrenceFrequency: _f, ...rest } = body;
        return api<Transaction>(`/transactions/${transaction!.id}`, { method: 'PATCH', body: rest });
      }
      return api<Transaction>('/transactions', { method: 'POST', body: values.isRecurring ? body : { ...body, recurrenceFrequency: undefined }, idempotencyKey: submitKey.key });
    },
    onSuccess: async () => {
      submitKey.renew();
      toast.success(editing ? 'Expense updated' : 'Expense added');
      onOpenChange(false);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const errors = form.formState.errors;
  const recurring = form.watch('isRecurring');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit expense' : 'Add expense'}</DialogTitle>
          <DialogDescription>Record money you spent. Savings and investments are tracked separately.</DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount" htmlFor="exp-amount" error={errors.amount?.message}>
              <MoneyInput id="exp-amount" placeholder="0" autoFocus aria-invalid={!!errors.amount} {...form.register('amount')} />
            </Field>
            <Field label="Date" htmlFor="exp-date" error={errors.date?.message}>
              <Input id="exp-date" type="date" max={todayIso()} aria-invalid={!!errors.date} {...form.register('date')} />
            </Field>
          </div>
          <Field label="Description" htmlFor="exp-desc" error={errors.description?.message}>
            <Input id="exp-desc" placeholder="e.g. Weekly groceries" aria-invalid={!!errors.description} {...form.register('description')} />
          </Field>
          <Field
            label="Category"
            htmlFor="exp-category"
            error={errors.categoryId?.message}
            hint={suggestion && form.watch('categoryId') === suggestion.categoryId ? <span aria-live="polite">{suggestionReason(suggestion)}</span> : undefined}
          >
            <NativeSelect
              id="exp-category"
              aria-invalid={!!errors.categoryId}
              {...form.register('categoryId', { onChange: () => (categoryChosen.current = true) })}
            >
              <option value="">Choose a category</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment method" htmlFor="exp-method">
              <NativeSelect id="exp-method" {...form.register('paymentMethod')}>
                {PAYMENT_METHODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Merchant" htmlFor="exp-merchant" optional>
              <Input id="exp-merchant" placeholder="e.g. BigBasket" {...form.register('merchant')} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" htmlFor="exp-type">
              <NativeSelect id="exp-type" {...form.register('type')}>
                <option value="EXPENSE">Expense</option>
                <option value="REFUND">Refund (reduces spending)</option>
              </NativeSelect>
            </Field>
            {!editing && recurring && (
              <Field label="Repeats" htmlFor="exp-freq">
                <NativeSelect id="exp-freq" {...form.register('recurrenceFrequency')}>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="YEARLY">Yearly</option>
                </NativeSelect>
              </Field>
            )}
          </div>
          <div className="flex items-start gap-2.5">
            <Controller
              control={form.control}
              name="isRecurring"
              render={({ field }) => <Checkbox id="exp-recurring" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />}
            />
            <div className="grid gap-0.5">
              <Label htmlFor="exp-recurring">Recurring expense</Label>
              <p className="text-xs text-muted-foreground">{editing ? 'Marks this expense as recurring.' : 'We’ll remind you when the next one is due.'}</p>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              {editing ? 'Save changes' : 'Add expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
