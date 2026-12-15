import { useQuery } from '@tanstack/react-query';
import { Archive, CalendarClock, CircleCheck, Ellipsis, Plus, Target, Trash2 } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { Amount, EmptyState, ErrorState, PageHeader, StatCard } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Progress, Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { Goal } from '@/lib/types';
import { ContributionDialog, GOAL_TYPES, GoalFormDialog, GoalRemovalDialog, type GoalRemoval } from './goal-dialogs';

export function GoalsPage() {
  const [status, setStatus] = React.useState('ACTIVE');
  const [creating, setCreating] = React.useState(false);
  const [contributing, setContributing] = React.useState<Goal | null>(null);
  const [removal, setRemoval] = React.useState<GoalRemoval>(null);
  const list = useQuery({ queryKey: ['goals', status], queryFn: () => api<{ items: Goal[]; totals: { target: string; saved: string; activeCount: number } }>('/goals', { query: { status } }) });
  return (
    <div>
      <PageHeader title="Savings goals" description="Track what you’re saving for. Contributions are recorded separately from expenses." actions={<Button onClick={() => setCreating(true)}><Plus /> New goal</Button>} />
      <Tabs value={status} onValueChange={setStatus}>
        <TabsList aria-label="Goal status">
          <TabsTrigger value="ACTIVE">Active</TabsTrigger>
          <TabsTrigger value="COMPLETED">Completed</TabsTrigger>
          <TabsTrigger value="ARCHIVED">Archived</TabsTrigger>
        </TabsList>
      {/* The list is the panel for whichever tab is selected, so each tab points at real content. */}
      <TabsContent value={status} className="mt-4">
      {list.isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <div className="grid gap-4">
          {status === 'ACTIVE' && list.data.items.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              <StatCard label="Total saved" value={<Amount value={list.data.totals.saved} />} hint="Across active goals" />
              <StatCard label="Total target" value={<Amount value={list.data.totals.target} />} />
              <StatCard label="Active goals" value={list.data.totals.activeCount} />
            </div>
          )}
          {!list.data.items.length ? (
            <EmptyState icon={Target} title={status === 'ACTIVE' ? 'No active goals' : `No ${status.toLowerCase()} goals`} description="An emergency fund is a great first goal — about 6 months of essential costs." action={status === 'ACTIVE' ? <Button onClick={() => setCreating(true)}><Plus /> Create a goal</Button> : undefined} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {list.data.items.map((g) => (
                <Card key={g.id} className="flex flex-col">
                  <CardContent className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/goals/${g.id}`} className="font-semibold hover:underline">{g.name}</Link>
                        <p className="text-xs text-muted-foreground">{GOAL_TYPES.find((t) => t.value === g.type)?.label}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {g.targetReached ? <Badge variant="good"><CircleCheck /> Reached</Badge> : g.onTrack === false ? <Badge variant="warning">Behind</Badge> : g.onTrack ? <Badge variant="good">On track</Badge> : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" className="-mr-2" aria-label={`Actions for ${g.name}`}><Ellipsis /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {g.status !== 'ARCHIVED' && <DropdownMenuItem onSelect={() => setRemoval({ goal: g, mode: 'archive' })}><Archive /> Archive</DropdownMenuItem>}
                            <DropdownMenuItem destructive onSelect={() => setRemoval({ goal: g, mode: 'delete' })}><Trash2 /> Delete</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                    <p className="mt-4 text-2xl font-semibold tracking-tight"><Amount value={g.savedAmount} /></p>
                    <p className="tabular text-xs text-muted-foreground">of {formatMoney(g.targetAmount)} · {formatMoney(g.remainingAmount)} to go</p>
                    <Progress className="mt-3" value={g.progressPercent} tone={g.targetReached ? 'good' : 'primary'} label={`${g.name} progress`} />
                    <p className="mt-1 text-right text-xs font-medium tabular">{g.progressPercent}%</p>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div><dt className="text-muted-foreground">Monthly target</dt><dd className="font-medium tabular">{g.monthlyContributionTarget ? formatMoney(g.monthlyContributionTarget) : '—'}</dd></div>
                      <div><dt className="text-muted-foreground">Estimated finish</dt><dd className="font-medium">{g.targetReached ? 'Done' : g.estimatedCompletion ? formatDate(g.estimatedCompletion.date, { month: 'short', year: 'numeric' }) : '—'}</dd></div>
                    </dl>
                    {g.targetDate && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="size-3.5" /> Target {formatDate(g.targetDate)}</p>}
                    <div className="mt-auto flex gap-2 pt-4">
                      {g.status === 'ACTIVE' && <Button size="sm" className="flex-1" onClick={() => setContributing(g)}><Plus /> Add money</Button>}
                      <Button size="sm" variant="outline" className="flex-1" asChild><Link to={`/goals/${g.id}`}>Details</Link></Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">Estimated finish dates assume you keep contributing at your planned or recent pace. They are projections, not guarantees.</p>
        </div>
      )}
      </TabsContent>
      </Tabs>
      <GoalFormDialog goal={null} open={creating} onOpenChange={setCreating} />
      <ContributionDialog goal={contributing} open={Boolean(contributing)} onOpenChange={(o) => !o && setContributing(null)} />
      <GoalRemovalDialog removal={removal} onClose={() => setRemoval(null)} />
    </div>
  );
}
