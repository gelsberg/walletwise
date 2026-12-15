import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, CircleAlert, Info, Settings2, ShieldAlert, Trash2, TriangleAlert } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import type { Notification } from '@/lib/types';
import { cn } from '@/lib/utils';

const ICON = { INFO: Info, WARNING: TriangleAlert, CRITICAL: CircleAlert } as const;
const TONE = { INFO: 'bg-sky-50 text-sky-700', WARNING: 'bg-amber-50 text-amber-700', CRITICAL: 'bg-red-50 text-red-700' } as const;

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['notifications', 'list'], queryFn: () => api<{ items: Notification[]; unreadCount: number }>('/notifications') });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const readAll = useMutation({ mutationFn: () => api('/notifications/read-all', { method: 'POST' }), onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });
  const read = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Budget alerts, reminders and security notices."
        actions={
          <>
            <Button variant="outline" asChild><Link to="/settings?tab=notifications"><Settings2 /> Configure</Link></Button>
            <Button variant="outline" onClick={() => readAll.mutate()} disabled={!list.data?.unreadCount} loading={readAll.isPending}><CheckCheck /> Mark all read</Button>
          </>
        }
      />
      {list.isPending ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.items.length ? (
        <EmptyState icon={Bell} title="You’re all caught up" description="Alerts appear here when you near a budget limit, overspend, or have reminders due." />
      ) : (
        <Card>
          <ul className="divide-y">
            {list.data.items.map((n) => {
              // Security notices get a shield so they stand out from budget alerts.
              const Icon = n.type === 'SECURITY' ? ShieldAlert : ICON[n.severity];
              return (
                <li key={n.id} className={cn('flex gap-3 px-4 py-3.5', !n.readAt && 'bg-accent/30')}>
                  <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full', TONE[n.severity])}><Icon className="size-4" aria-label={n.type === 'SECURITY' ? 'Security' : undefined} /></span>
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      if (!n.readAt) read.mutate(n.id);
                      if (n.link) navigate(n.link);
                    }}
                  >
                    <p className={cn('text-sm', !n.readAt ? 'font-semibold' : 'font-medium')}>{n.title}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{formatRelative(n.createdAt)}</p>
                  </button>
                  {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" role="img" aria-label="Unread" />}
                  <Button variant="ghost" size="icon-sm" aria-label="Delete notification" onClick={() => remove.mutate(n.id)}><Trash2 /></Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
