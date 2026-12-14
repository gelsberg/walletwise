import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, History } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { Amount, EmptyState, ErrorState, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type { BudgetListItem, BudgetPlan, BudgetVersion } from '@/lib/types';
import { CompareMonths } from './compare-months';

const STATUS_VARIANT = { APPROVED: 'good', SUPERSEDED: 'secondary', DRAFT: 'warning', DISCARDED: 'secondary' } as const;

export function BudgetHistoryPage() {
  const list = useQuery({ queryKey: ['budgets', 'list'], queryFn: () => api<BudgetListItem[]>('/budgets') });
  const [openPlan, setOpenPlan] = React.useState<string | null>(null);
  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link to="/budget">
          <ArrowLeft /> Budget planner
        </Link>
      </Button>
      <PageHeader title="Budget history" description="Every approved budget and revision is kept exactly as it was approved." />
      {list.isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState icon={History} title="No budgets yet" description="Budgets you generate and approve will appear here." action={<Button asChild><Link to="/budget">Plan a budget</Link></Button>} />
      ) : (
        <div className="grid gap-3">
          <CompareMonths />
          {list.data.map((b) => (
            <Card key={b.id}>
              <button className="w-full text-left" onClick={() => setOpenPlan(openPlan === b.id ? null : b.id)} aria-expanded={openPlan === b.id}>
                <CardContent className="flex items-center gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{b.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.versionCount} version{b.versionCount === 1 ? '' : 's'}
                      {b.approvedAt && ` · approved v${b.approvedVersionNumber} on ${formatDate(b.approvedAt)}`}
                      {b.hasDraft && ' · draft in progress'}
                    </p>
                  </div>
                  <div className="hidden text-right text-sm sm:block">
                    <p className="text-xs text-muted-foreground">Allocated</p>
                    <Amount value={b.totalAllocated} className="font-medium" />
                  </div>
                  <Badge variant={b.status === 'APPROVED' ? 'good' : 'warning'}>{b.status === 'APPROVED' ? 'Approved' : 'Draft'}</Badge>
                  <ChevronRight className={`size-4 text-muted-foreground transition-transform ${openPlan === b.id ? 'rotate-90' : ''}`} />
                </CardContent>
              </button>
              {openPlan === b.id && <PlanVersions planId={b.id} />}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function PlanVersions({ planId }: { planId: string }) {
  const plan = useQuery({ queryKey: ['budgets', planId], queryFn: () => api<BudgetPlan>(`/budgets/${planId}`) });
  const [versionId, setVersionId] = React.useState<string | null>(null);
  const version = useQuery({
    queryKey: ['budgets', planId, 'version', versionId],
    queryFn: () => api<BudgetVersion>(`/budgets/${planId}/versions/${versionId}`),
    enabled: Boolean(versionId),
  });
  if (plan.isPending) return <Skeleton className="m-4 h-20" />;
  if (plan.isError) return <ErrorState className="m-4" error={plan.error} />;
  return (
    <div className="border-t px-4 py-2">
      <ul className="divide-y">
        {plan.data.versions.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <span className="font-medium">v{v.versionNumber}</span>
            <Badge variant={STATUS_VARIANT[v.status]}>{v.status.toLowerCase()}</Badge>
            {v.basedOnVersion && <span className="text-xs text-muted-foreground">from v{v.basedOnVersion}</span>}
            <span className="flex-1 text-xs text-muted-foreground">{v.approvedAt ? `Approved ${formatDate(v.approvedAt)}` : `Created ${formatDate(v.createdAt)}`}</span>
            <Amount value={v.totalAllocated} className="text-sm" />
            <Button variant="outline" size="sm" onClick={() => setVersionId(v.id)}>
              View
            </Button>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(versionId)} onOpenChange={(o) => !o && setVersionId(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {plan.data.label} · v{version.data?.versionNumber}
            </DialogTitle>
            <DialogDescription>
              Income <Amount value={version.data?.totalIncome} /> · allocated <Amount value={version.data?.totalAllocated} /> · unallocated <Amount value={version.data?.unallocated} />
            </DialogDescription>
          </DialogHeader>
          {version.isPending ? (
            <Skeleton className="h-48" />
          ) : version.data ? (
            <ul className="divide-y">
              {version.data.allocations.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <CategoryIcon icon={a.category.icon} size="sm" />
                  <span className={`flex-1 ${a.isSelected ? '' : 'text-muted-foreground line-through'}`}>{a.label}</span>
                  {!a.isSelected && a.exclusionReason && <span className="text-xs text-muted-foreground">{a.exclusionReason}</span>}
                  <Amount value={a.amount} className="font-medium" />
                </li>
              ))}
            </ul>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
