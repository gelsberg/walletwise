import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  CircleAlert,
  CircleCheck,
  Ellipsis,
  FileBarChart,
  History,
  Info,
  Landmark,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { Popover } from 'radix-ui';
import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { CategoryIcon } from '@/components/category-icon';
import { Amount, ConfirmDialog, EmptyState, ErrorState, Field, MonthPicker, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input, NativeSelect } from '@/components/ui/input';
import { Alert, Progress, Skeleton } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { useCategories } from '@/hooks/use-categories';
import { useMonthParam } from '@/hooks/use-month';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatDate, formatMoney, monthName, shiftMonth } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { Allocation, AllocationSummary, BudgetPlan, BudgetVersion, Kind, SalaryRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { cleanMoney } from '@/lib/validation';
import { AllocationProgressList, MonthGuide } from './month-guide';

export interface EditableAllocation {
  key: string;
  id?: string;
  categoryId: string;
  label: string;
  kind: Kind;
  amount: string;
  isSelected: boolean;
  exclusionReason: string;
  savingsGoalId: string | null;
  isMandatory: boolean;
  source: Allocation['source'];
  explanation: string | null;
  suggestedAmount: string | null;
  icon: string;
}

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const EXCLUSION_REASONS = ['Already paid this month', 'Not applicable this month', 'Paid by someone else', 'Covered from savings'];

function toEditable(v: BudgetVersion): EditableAllocation[] {
  return v.allocations.map((a) => ({
    key: a.id,
    id: a.id,
    categoryId: a.category.id,
    label: a.label,
    kind: a.kind,
    amount: a.amount.replace(/\.00$/, ''),
    isSelected: a.isSelected,
    exclusionReason: a.exclusionReason ?? '',
    savingsGoalId: a.savingsGoalId,
    isMandatory: a.isMandatory,
    source: a.source,
    explanation: a.explanation,
    suggestedAmount: a.suggestedAmount,
    icon: a.category.icon,
  }));
}

function toPayload(items: EditableAllocation[]) {
  return items.map((a) => ({
    id: a.id,
    categoryId: a.categoryId,
    label: a.label.trim(),
    kind: a.kind,
    amount: cleanMoney(a.amount) || '0',
    isSelected: a.isSelected,
    exclusionReason: !a.isSelected && a.isMandatory ? a.exclusionReason.trim() || null : null,
    savingsGoalId: a.savingsGoalId,
  }));
}

export function BudgetPage() {
  const [month, setMonth] = useMonthParam();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const key = ['budgets', 'month', month.year, month.month];

  const salary = useQuery({
    queryKey: ['salary', 'month', month.year, month.month],
    queryFn: () => api<{ record: SalaryRecord | null }>(`/salary/month/${month.year}/${month.month}`),
  });
  const budget = useQuery({
    queryKey: key,
    queryFn: () => api<{ budget: BudgetPlan | null }>(`/budgets/month/${month.year}/${month.month}`),
  });

  const setPlan = (plan: BudgetPlan | null) => {
    queryClient.setQueryData(key, { budget: plan });
    void invalidateFinance(queryClient);
  };

  const prevMonth = shiftMonth(month, -1);
  const previous = useQuery({
    queryKey: ['budgets', 'month', prevMonth.year, prevMonth.month],
    queryFn: () => api<{ budget: BudgetPlan | null }>(`/budgets/month/${prevMonth.year}/${prevMonth.month}`),
  });
  const canCopy = Boolean(previous.data?.budget?.approvedVersion);
  const copy = useMutation({
    mutationFn: () => api<BudgetPlan>('/budgets/copy-previous', { method: 'POST', body: month }),
    onSuccess: (plan) => {
      setPlan(plan);
      toast.success(`Copied ${monthName(prevMonth.month)}’s budget. Review it and approve when you’re happy.`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const generate = useMutation({
    mutationFn: () => api<BudgetPlan>('/budgets/generate', { method: 'POST', body: month }),
    onSuccess: (plan) => {
      setPlan(plan);
      toast.success('Suggestions ready — review and approve when you’re happy');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Coming from onboarding with ?generate=1: build the first budget automatically.
  const autoGenerated = React.useRef(false);
  React.useEffect(() => {
    if (params.get('generate') === '1' && budget.data && !budget.data.budget && salary.data?.record && !autoGenerated.current) {
      autoGenerated.current = true;
      generate.mutate();
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          n.delete('generate');
          return n;
        },
        { replace: true },
      );
    }
  }, [params, budget.data, salary.data, generate, setParams]);

  const plan = budget.data?.budget ?? null;

  return (
    <div>
      <PageHeader
        title="Budget planner"
        description="Walletwise suggests where your salary should go. Adjust it, then approve."
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <Button asChild variant="outline">
              <Link to="/budget/history">
                <History /> History
              </Link>
            </Button>
          </>
        }
      />
      {budget.isPending || salary.isPending ? (
        <div className="grid gap-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      ) : budget.isError ? (
        <ErrorState error={budget.error} onRetry={() => budget.refetch()} />
      ) : !salary.data?.record && !plan ? (
        <EmptyState
          icon={Landmark}
          title={`Add your ${monthName(month.month)} salary first`}
          description="Budgets are built from your actual income. Record this month’s salary and we’ll suggest a plan."
          action={
            <Button asChild>
              <Link to="/salary">Add salary</Link>
            </Button>
          }
        />
      ) : !plan ? (
        <EmptyState
          icon={Sparkles}
          title={`Plan ${monthName(month.month)} ${month.year}`}
          description={`Based on your ${formatMoney(salary.data!.record!.totalIncome)} income, commitments, lifestyle and goals.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => generate.mutate()} loading={generate.isPending} disabled={copy.isPending}>
                <Sparkles /> Generate budget
              </Button>
              {canCopy && (
                <Button variant="outline" onClick={() => copy.mutate()} loading={copy.isPending} disabled={generate.isPending}>
                  <Copy /> Copy {monthName(prevMonth.month)}’s budget
                </Button>
              )}
            </div>
          }
        />
      ) : plan.draftVersion ? (
        <DraftEditor key={`${plan.draftVersion.id}-${plan.draftVersion.updatedAt ?? plan.draftVersion.createdAt}`} plan={plan} draft={plan.draftVersion} onPlan={setPlan} />
      ) : plan.approvedVersion ? (
        <ApprovedView plan={plan} version={plan.approvedVersion} onPlan={setPlan} />
      ) : null}
    </div>
  );
}

// ───────────────────────────── Approved view ─────────────────────────────

function ApprovedView({ plan, version, onPlan }: { plan: BudgetPlan; version: BudgetVersion; onPlan: (p: BudgetPlan) => void }) {
  const navigate = useNavigate();
  const revise = useMutation({
    mutationFn: () => api<BudgetPlan>(`/budgets/${plan.id}/revisions`, { method: 'POST' }),
    onSuccess: (p) => {
      onPlan(p);
      toast.success('Editing a copy. Your approved budget stays in place until you approve the changes.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const regenerate = useMutation({
    mutationFn: () => api<BudgetPlan>(`/budgets/${plan.id}/regenerate`, { method: 'POST' }),
    onSuccess: (p) => {
      onPlan(p);
      toast.success('New suggestions ready to review');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="grid gap-4">
      <Card>
        <CardContent className="flex flex-col gap-5 p-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-good-soft text-good-text">
              <CircleCheck className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold">Your {plan.label} budget is approved</p>
              <p className="mt-0.5 max-w-xl text-sm text-muted-foreground">
                {version.note ? `${version.note} ` : ''}Approved on {formatDate(version.approvedAt)}. Editing makes a new version, so this one stays on record.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
            <Button asChild variant="outline">
              <Link to={`/budget?year=${shiftMonth(plan, 1).year}&month=${shiftMonth(plan, 1).month}`}>
                Plan {monthName(shiftMonth(plan, 1).month)}
              </Link>
            </Button>
            <Button onClick={() => revise.mutate()} loading={revise.isPending}>
              <Pencil /> Edit budget
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More budget actions" disabled={regenerate.isPending || revise.isPending}>
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <MenuAction icon={FileBarChart} title={`See how ${monthName(plan.month)} went`} description="Planned versus actual, in Reports" onSelect={() => navigate(`/reports?year=${plan.year}&month=${plan.month}`)} />
                <MenuAction icon={RefreshCw} title="Rebuild suggestions" description="Start a new draft from your latest salary, commitments and goals" onSelect={() => regenerate.mutate()} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardContent>
      </Card>
      <MonthGuide plan={plan} version={version} currency={plan.currency} />
      <AllocationProgressList plan={plan} version={version} currency={plan.currency} />
    </div>
  );
}

const KIND_LABEL: Record<Kind, string> = { EXPENSE: 'Expense', SAVINGS: 'Savings', INVESTMENT: 'Investment' };

// ───────────────────────────── Summary ─────────────────────────────

function SummaryStrip({ income, allocated, unallocated, percent, summary, live }: { income: string; allocated: string; unallocated: string; percent: number; summary?: AllocationSummary; live?: boolean }) {
  const over = Number(unallocated) < 0;
  return (
    <Card className={cn(over && 'border-red-200')}>
      <CardContent className="@container grid gap-4 p-5">
        {/* Narrow card: one row per figure (label left, amount right). Wide card: three columns. Amounts are never truncated. */}
        <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-3 @md:gap-3">
          <div className="flex items-baseline justify-between gap-3 @md:block">
            <p className="text-xs font-medium text-muted-foreground">Available income</p>
            <p className="figure whitespace-nowrap text-xl font-semibold @md:mt-1.5 @lg:text-2xl">
              <Amount value={income} />
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-3 @md:block @md:text-center">
            <p className="text-xs font-medium text-muted-foreground">Allocated</p>
            <p className="figure whitespace-nowrap text-xl font-semibold @md:mt-1.5 @lg:text-2xl">
              <Amount value={allocated} />
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-3 @md:block @md:text-right">
            <p className="text-xs font-medium text-muted-foreground">{over ? 'Over-allocated' : 'Unallocated'}</p>
            <p className={cn('figure whitespace-nowrap text-xl font-semibold @md:mt-1.5 @lg:text-2xl', over ? 'text-red-600' : 'text-iris-strong')}>
              <Amount value={over ? String(Math.abs(Number(unallocated))) : unallocated} />
            </p>
          </div>
        </div>
        <div>
          <Progress value={percent} tone={over ? 'critical' : 'primary'} label="Share of income allocated" />
          <div className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground @xl:flex-row @xl:items-center @xl:justify-between">
            <span>{percent}% of income allocated</span>
            {summary && (
              <span className="tabular @xl:text-right">
                Expenses {formatMoney(summary.expenses)} · Savings {formatMoney(summary.savings)} · Investments {formatMoney(summary.investments)}
              </span>
            )}
          </div>
          {live && <p className="sr-only" aria-live="polite">{`${percent}% allocated`}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

// ───────────────────────────── Draft editor ─────────────────────────────

function DraftEditor({ plan, draft, onPlan }: { plan: BudgetPlan; draft: BudgetVersion; onPlan: (p: BudgetPlan | null) => void }) {
  const [items, setItems] = React.useState<EditableAllocation[]>(() => toEditable(draft));
  const [dirty, setDirty] = React.useState(false);
  const [preview, setPreview] = React.useState<AllocationSummary>(draft.summary);
  const [addOpen, setAddOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [approveErrors, setApproveErrors] = React.useState<AllocationSummary | null>(null);

  const invalidKeys = new Set(items.filter((a) => !MONEY.test(cleanMoney(a.amount) || '0') || !a.label.trim()).map((a) => a.key));

  const update = (key: string, patch: Partial<EditableAllocation>) => {
    setItems((prev) => prev.map((a) => (a.key === key ? { ...a, ...patch } : a)));
    setDirty(true);
    setApproveErrors(null);
  };

  // Live, server-side totals & validation (debounced). Nothing is saved.
  React.useEffect(() => {
    if (!dirty || invalidKeys.size) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<AllocationSummary>(`/budgets/${plan.id}/preview`, { method: 'POST', body: { allocations: toPayload(items) }, signal: controller.signal })
        .then(setPreview)
        .catch((e) => {
          if ((e as Error).name !== 'AbortError') console.warn(e);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, dirty, plan.id]);

  const save = useMutation({
    mutationFn: () => api<BudgetPlan>(`/budgets/${plan.id}`, { method: 'PATCH', body: { allocations: toPayload(items) } }),
  });
  const approve = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync();
      return api<BudgetPlan>(`/budgets/${plan.id}/approve`, { method: 'POST' });
    },
    onSuccess: (p) => {
      toast.success(`${p.label} budget approved`);
      onPlan(p);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 422 && e.details && typeof e.details === 'object') {
        setApproveErrors(e.details as AllocationSummary);
      } else if (e instanceof ApiError && e.status === 409) {
        toast.warning(e.message);
        void api<BudgetPlan>(`/budgets/${plan.id}`).then(onPlan);
      } else {
        toast.error(errorMessage(e));
      }
    },
  });
  const regenerate = useMutation({
    mutationFn: () => api<BudgetPlan>(`/budgets/${plan.id}/regenerate`, { method: 'POST' }),
    onSuccess: (p) => {
      onPlan(p);
      toast.success('Suggestions rebuilt from your latest data');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const restore = useMutation({
    mutationFn: () => api<BudgetPlan>(`/budgets/${plan.id}/restore`, { method: 'POST' }),
    onSuccess: (p) => {
      onPlan(p);
      toast.success('Amounts reset to the suggestions');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const discard = useMutation({
    mutationFn: () => api<{ budget: BudgetPlan | null }>(`/budgets/${plan.id}/draft`, { method: 'DELETE' }),
    onSuccess: (r) => {
      setDiscardOpen(false);
      onPlan(r.budget);
      toast.success('Draft discarded');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const saveDraft = () =>
    save.mutate(undefined, {
      onSuccess: (p) => {
        toast.success('Draft saved');
        onPlan(p);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  const groups: { title: string; description: string; filter: (a: EditableAllocation) => boolean }[] = [
    { title: 'Commitments & essentials', description: 'Paid first. Untick one only with a reason.', filter: (a) => a.isMandatory },
    { title: 'Savings & investments', description: 'Money you plan to put aside. It counts once you record it.', filter: (a) => !a.isMandatory && a.kind !== 'EXPENSE' },
    { title: 'Spending money', description: 'Everyday spending. Trim or untick freely.', filter: (a) => !a.isMandatory && a.kind === 'EXPENSE' },
  ];
  const engineWarnings = draft.warnings ?? [];
  const errors = approveErrors?.errors ?? preview.errors;
  const errorKeys = new Set(errors.map((e) => e.allocationKey).filter(Boolean));
  const busy = save.isPending || approve.isPending || regenerate.isPending || restore.isPending;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
          <Badge variant="warning">Draft</Badge>
          <span className="text-muted-foreground">
            {draft.note ? `${draft.note} ` : ''}
            {draft.basedOnVersion ? 'You’re editing a copy. Your approved budget stays in place until you approve this one.' : 'Not approved yet. Adjust the amounts, then approve.'}
          </span>
          {dirty && (
            <span className="inline-flex items-center gap-1.5 font-medium text-warning-text">
              <span className="size-1.5 rounded-full bg-warning" aria-hidden /> Unsaved changes
            </span>
          )}
        </div>

        {engineWarnings.length > 0 && (
          <div className="grid gap-2">
            {engineWarnings
              .filter((w) => w.severity !== 'info')
              .map((w) => (
                <Alert key={w.code} tone={w.severity === 'critical' ? 'critical' : 'warning'}>
                  {w.message}
                </Alert>
              ))}
            {engineWarnings.some((w) => w.severity === 'info') && (
              <details className="rounded-xl border bg-card px-4 py-3 text-sm">
                <summary className="flex cursor-pointer items-center gap-2 font-medium">
                  <Info className="size-4 text-sky-600" /> How this budget was built
                </summary>
                <ul className="mt-2 grid gap-1.5 text-muted-foreground">
                  {engineWarnings
                    .filter((w) => w.severity === 'info')
                    .map((w) => (
                      <li key={w.code}>• {w.message}</li>
                    ))}
                </ul>
              </details>
            )}
          </div>
        )}

        {groups.map((g) => {
          const rows = items.filter(g.filter);
          if (!rows.length) return null;
          return (
            <Card key={g.title}>
              <CardHeader>
                <CardTitle>{g.title}</CardTitle>
                <CardDescription>{g.description}</CardDescription>
              </CardHeader>
              <CardContent className="px-3 sm:px-5">
                <ul className="divide-y">
                  {rows.map((a) => (
                    <AllocationRow
                      key={a.key}
                      a={a}
                      invalid={invalidKeys.has(a.key)}
                      hasError={errorKeys.has(a.key)}
                      onChange={(patch) => update(a.key, patch)}
                      onRemove={() => {
                        setItems((prev) => prev.filter((x) => x.key !== a.key));
                        setDirty(true);
                      }}
                    />
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })}
        <Button variant="outline" className="justify-self-start" onClick={() => setAddOpen(true)}>
          <Plus /> Add custom category
        </Button>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="grid gap-3">
          <SummaryStrip income={preview.totalIncome} allocated={preview.totalSelected} unallocated={preview.unallocated} percent={preview.allocatedPercent} live />
          {(errors.length > 0 || preview.warnings.length > 0) && (
            <Card>
              <CardContent className="grid gap-2 p-4 text-sm">
                {errors.map((e, i) => (
                  <p key={`e${i}`} className="flex gap-2 text-red-700">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" /> {e.message}
                  </p>
                ))}
                {preview.warnings.map((w, i) => (
                  <p key={`w${i}`} className="flex gap-2 text-amber-800">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {w.message}
                  </p>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardContent className="grid gap-2 p-4">
              <Button size="lg" onClick={() => approve.mutate()} loading={approve.isPending} disabled={busy || invalidKeys.size > 0 || !preview.canApprove}>
                <CircleCheck /> Approve budget
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={saveDraft} loading={save.isPending && !approve.isPending} disabled={busy || !dirty || invalidKeys.size > 0}>
                  <Save /> {dirty ? 'Save draft' : 'Draft saved'}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label="More budget actions" disabled={busy}>
                      <Ellipsis />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    <MenuAction icon={RotateCcw} title="Reset to suggestions" description="Undo your edits and go back to the suggested amounts" onSelect={() => restore.mutate()} />
                    <MenuAction icon={RefreshCw} title="Rebuild suggestions" description="Recalculate from your latest salary, commitments and goals" onSelect={() => regenerate.mutate()} />
                    <DropdownMenuSeparator />
                    <MenuAction
                      icon={Trash2}
                      destructive
                      title="Discard draft"
                      description={plan.approvedVersion ? 'Throw away these edits and keep your approved budget' : 'Throw away this draft'}
                      onSelect={() => setDiscardOpen(true)}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {!preview.canApprove && !invalidKeys.size && <p className="text-center text-xs text-muted-foreground">Fix the issues above to approve.</p>}
              {invalidKeys.size > 0 && <p className="text-center text-xs text-destructive">Fix the highlighted amounts.</p>}
            </CardContent>
          </Card>
          <p className="px-1 text-xs text-muted-foreground">Suggestions are budgeting guidance worked out from your own numbers, not investment advice.</p>
        </div>
      </aside>

      <AddAllocationDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onAdd={(a) => {
          setItems((prev) => [...prev, a]);
          setDirty(true);
        }}
      />
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard this draft?"
        description={plan.approvedVersion ? `Your approved v${plan.approvedVersion.versionNumber} stays in place.` : 'You can generate a new budget at any time.'}
        confirmLabel="Discard"
        destructive
        loading={discard.isPending}
        onConfirm={() => discard.mutate()}
      />
    </div>
  );
}

/** Small lock shown next to required commitments (rent, EMIs…). */
function RequiredMark() {
  return (
    <span className="inline-flex shrink-0 text-muted-foreground" title="Required commitment">
      <Lock className="size-3" aria-hidden />
      <span className="sr-only">Required commitment</span>
    </span>
  );
}

/** ⓘ next to a suggested amount: the reasoning opens in a small popover instead of taking a row of its own. */
function WhyThisAmount({ text }: { text: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label="Why this amount?" title="Why this amount?" className="inline-flex shrink-0 rounded-full p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-iris-strong">
          <Info className="size-3.5" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" align="start" sideOffset={6} collisionPadding={12} className="z-50 max-w-72 rounded-xl border bg-popover px-3.5 py-2.5 text-xs leading-relaxed text-popover-foreground shadow-[var(--shadow-pop)]">
          <p className="mb-0.5 font-medium text-foreground">Why this amount?</p>
          {text}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MenuAction({ icon: Icon, title, description, onSelect, destructive }: { icon: React.ElementType; title: string; description: string; onSelect: () => void; destructive?: boolean }) {
  return (
    <DropdownMenuItem destructive={destructive} onSelect={onSelect} className="h-auto items-start gap-2.5 py-2">
      <Icon className="mt-0.5" />
      <span className="grid gap-0.5">
        <span className="font-medium">{title}</span>
        <span className={cn('text-xs', destructive ? 'text-destructive/80' : 'text-muted-foreground')}>{description}</span>
      </span>
    </DropdownMenuItem>
  );
}

export function AllocationRow({ a, invalid, hasError, onChange, onRemove }: { a: EditableAllocation; invalid: boolean; hasError: boolean; onChange: (p: Partial<EditableAllocation>) => void; onRemove: () => void }) {
  const changed = a.suggestedAmount !== null && Number(cleanMoney(a.amount) || 0) !== Number(a.suggestedAmount);
  const unresolved = a.isMandatory && !a.isSelected && !a.exclusionReason.trim();
  const custom = a.source === 'USER';
  const subline = a.kind !== 'EXPENSE' ? KIND_LABEL[a.kind] : custom ? 'Your category' : null;
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <Checkbox className="mt-2.5" checked={a.isSelected} onCheckedChange={(v) => onChange({ isSelected: v === true })} aria-label={`Include ${a.label}`} />
        <CategoryIcon icon={a.icon} size="sm" className={cn('mt-1.5 hidden sm:inline-flex', !a.isSelected && 'opacity-50')} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <div className={cn('min-w-0 flex-1', !a.isSelected && 'opacity-60')}>
              {custom ? (
                <Input value={a.label} onChange={(e) => onChange({ label: e.target.value })} className="h-8 max-w-56" aria-label="Category label" />
              ) : (
                <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                  <span className={cn('truncate', !a.isSelected && 'line-through decoration-slate-400')}>{a.label}</span>
                  {a.isMandatory && <RequiredMark />}
                  {a.explanation && <WhyThisAmount text={a.explanation} />}
                </p>
              )}
              {subline && <p className="mt-0.5 text-xs text-muted-foreground">{subline}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <div className="w-32 sm:w-40">
                <MoneyInput value={a.amount} onChange={(e) => onChange({ amount: e.target.value })} disabled={!a.isSelected} aria-label={`${a.label} amount`} aria-invalid={invalid} className="h-9 text-right" />
              </div>
              {custom && (
                <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${a.label}`}>
                  <Trash2 />
                </Button>
              )}
            </div>
          </div>
          {changed && a.isSelected && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Suggested {formatMoney(a.suggestedAmount)}{' '}
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => onChange({ amount: a.suggestedAmount!.replace(/\.00$/, '') })}>
                Use suggestion
              </button>
            </p>
          )}
          {invalid && <p className="mt-1.5 text-xs text-destructive">Enter a valid amount (up to 2 decimals).</p>}
          {a.isMandatory && !a.isSelected && (
            <div className={cn('mt-3 rounded-lg border p-3', unresolved || hasError ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50')}>
              <p className="flex items-center gap-1.5 text-xs font-medium text-amber-900">
                <TriangleAlert className="size-3.5" /> This is a required commitment. Why are you leaving it out this month?
              </p>
              <Combobox
                className="mt-2 h-9 [&_input]:bg-card"
                options={EXCLUSION_REASONS}
                placeholder="Pick a common reason or type your own…"
                maxLength={200}
                value={a.exclusionReason}
                onChange={(v) => onChange({ exclusionReason: v })}
                aria-label="Exclusion reason"
                aria-invalid={unresolved || hasError || undefined}
              />
              <button type="button" className="mt-2 text-xs font-medium text-primary hover:underline" onClick={() => onChange({ isSelected: true, exclusionReason: '' })}>
                Keep it in the budget instead
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function AddAllocationDialog({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: (a: EditableAllocation) => void }) {
  const categories = useCategories();
  const [categoryId, setCategoryId] = React.useState('');
  const [label, setLabel] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setCategoryId('');
      setLabel('');
      setAmount('');
      setError(null);
    }
  }, [open]);
  const category = categories.data?.find((c) => c.id === categoryId);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Add a custom category</DialogTitle>
          <DialogDescription>Add a line the suggestions didn’t include. Actual spending is tracked by category.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = cleanMoney(amount);
            if (!category) return setError('Choose a category');
            if (!label.trim()) return setError('Give it a name');
            if (!MONEY.test(clean) || Number(clean) <= 0) return setError('Enter a valid amount');
            onAdd({
              key: `new-${Date.now()}`,
              categoryId: category.id,
              label: label.trim(),
              kind: category.kind,
              amount: clean,
              isSelected: true,
              exclusionReason: '',
              savingsGoalId: null,
              isMandatory: false,
              source: 'USER',
              explanation: null,
              suggestedAmount: null,
              icon: category.icon,
            });
            onOpenChange(false);
          }}
        >
          <Field label="Category" htmlFor="add-cat">
            <NativeSelect
              id="add-cat"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                const c = categories.data?.find((x) => x.id === e.target.value);
                if (c && !label) setLabel(c.name);
              }}
            >
              <option value="">Choose…</option>
              {(['EXPENSE', 'SAVINGS', 'INVESTMENT'] as const).map((k) => (
                <optgroup key={k} label={KIND_LABEL[k]}>
                  {categories.data
                    ?.filter((c) => c.kind === k)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Name" htmlFor="add-label">
            <Input id="add-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Gym membership" />
          </Field>
          <Field label="Monthly amount" htmlFor="add-amount">
            <MoneyInput id="add-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <Plus /> Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

