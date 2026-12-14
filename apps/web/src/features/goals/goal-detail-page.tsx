import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeft, CircleCheck, Pencil, Plus, Trash2 } from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Amount, ErrorState, PageHeader, StatCard } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, Progress, Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { announceBudgetUpdates, type BudgetGoalUpdate } from '@/lib/budget-updates';
import { invalidateFinance } from '@/lib/query';
import type { GoalDetail } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ContributionDialog, GoalFormDialog, GoalRemovalDialog, type GoalRemoval } from './goal-dialogs';

export function GoalDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const goal = useQuery({ queryKey: ['goals', 'detail', id], queryFn: () => api<GoalDetail>(`/goals/${id}`) });
  const [editing, setEditing] = React.useState(false);
  const [contributing, setContributing] = React.useState(false);
  const [removal, setRemoval] = React.useState<GoalRemoval>(null);
  const action = useMutation({
    mutationFn: (kind: 'complete' | 'reactivate' | { removeContribution: string }) => {
      if (kind === 'complete') return api(`/goals/${id}/complete`, { method: 'POST' });
      if (kind === 'reactivate') return api(`/goals/${id}`, { method: 'PATCH', body: { status: 'ACTIVE' } });
      return api(`/goals/${id}/contributions/${kind.removeContribution}`, { method: 'DELETE' });
    },
    onSuccess: async (data) => {
      if (goal.data) announceBudgetUpdates((data as { budgetUpdates?: BudgetGoalUpdate[] } | undefined)?.budgetUpdates, goal.data.name, navigate);
      await invalidateFinance(queryClient);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (goal.isPending) return <Skeleton className="h-96 rounded-xl" />;
  if (goal.isError) return <ErrorState error={goal.error} onRetry={() => goal.refetch()} />;
  const g = goal.data;
  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link to="/goals"><ArrowLeft /> Goals</Link></Button>
      <PageHeader
        title={g.name}
        description={<Badge variant={g.status === 'ACTIVE' ? 'default' : g.status === 'COMPLETED' ? 'good' : 'secondary'}>{g.status.toLowerCase()}</Badge>}
        actions={
          <>
            {g.status === 'ACTIVE' && <Button onClick={() => setContributing(true)}><Plus /> Add money</Button>}
            <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>
            {g.status === 'ACTIVE' && <Button variant="outline" onClick={() => action.mutate('complete')} loading={action.isPending && action.variables === 'complete'}><CircleCheck /> Mark completed</Button>}
            {g.status !== 'ACTIVE' && <Button variant="outline" onClick={() => action.mutate('reactivate')}>Reactivate</Button>}
            {g.status !== 'ARCHIVED' && <Button variant="ghost" onClick={() => setRemoval({ goal: g, mode: 'archive' })}><Archive /> Archive</Button>}
            <Button variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => setRemoval({ goal: g, mode: 'delete' })}><Trash2 /> Delete</Button>
          </>
        }
      />
      {g.targetReached && g.status === 'ACTIVE' && <Alert tone="success" className="mb-4" title="Target reached 🎉">You’ve saved the full amount. Mark the goal as completed when you’re ready.</Alert>}
      <Card className="mb-4">
        <CardContent className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <p className="text-3xl font-semibold tracking-tight"><Amount value={g.savedAmount} /> <span className="text-base font-normal text-muted-foreground">of {formatMoney(g.targetAmount)}</span></p>
            <p className="text-sm font-medium tabular">{g.progressPercent}%</p>
          </div>
          <Progress className="mt-3 h-3" value={g.progressPercent} tone={g.targetReached ? 'good' : 'primary'} label="Goal progress" />
        </CardContent>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Remaining" value={<Amount value={g.remainingAmount} />} />
        <StatCard label="Monthly target" value={g.monthlyContributionTarget ? <Amount value={g.monthlyContributionTarget} /> : '—'} hint={g.requiredMonthly && g.monthlyTarget ? `Needed by date: ${formatMoney(g.requiredMonthly)}` : g.targetDate ? `To reach by ${formatDate(g.targetDate)}` : 'Set a date or monthly amount'} />
        <StatCard label="Recent average" value={<Amount value={g.recentMonthlyAverage} />} hint="Per month, last 3 months" />
        <StatCard label="Estimated completion" value={g.targetReached ? 'Reached' : g.estimatedCompletion ? formatDate(g.estimatedCompletion.date, { month: 'short', year: 'numeric' }) : '—'} hint={g.estimatedCompletion ? `About ${g.estimatedCompletion.months} month(s) at ${g.estimatedCompletion.basis === 'monthly_target' ? 'your monthly target' : 'your recent pace'} — not guaranteed` : 'Add contributions to estimate'} />
      </div>
      <Card>
        <CardHeader><CardTitle>Contribution history</CardTitle></CardHeader>
        <CardContent>
          {g.contributions.length ? (
            <ul className="divide-y">
              {g.contributions.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="w-28 text-muted-foreground">{formatDate(c.date)}</span>
                  <span className="flex-1 text-muted-foreground">{c.type === 'OPENING_BALANCE' ? 'Saved before tracking (opening balance)' : c.note ?? (c.type === 'WITHDRAWAL' ? 'Withdrawal' : 'Contribution')}</span>
                  <span className={cn('tabular font-medium', c.type === 'WITHDRAWAL' ? 'text-red-600' : 'text-good-text')}>{c.type === 'WITHDRAWAL' ? '−' : '+'}{formatMoney(c.amount)}</span>
                  <Button variant="ghost" size="icon-sm" aria-label="Delete contribution" onClick={() => action.mutate({ removeContribution: c.id })}><Trash2 /></Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">No contributions yet.</p>
          )}
        </CardContent>
      </Card>
      <GoalFormDialog goal={g} open={editing} onOpenChange={setEditing} />
      <ContributionDialog goal={g} open={contributing} onOpenChange={setContributing} />
      <GoalRemovalDialog removal={removal} onClose={() => setRemoval(null)} onDeleted={() => navigate('/goals', { replace: true })} />
    </div>
  );
}
