import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, MessageSquare, Plus, Trash2 } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ConfirmDialog, EmptyState, ErrorState, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import type { Conversation } from '@/lib/types';

/** Saved Walletwise AI conversations. Each row opens that chat at `/assistant/:id`. */
export function AssistantHistoryPage() {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['assistant', 'status'], queryFn: () => api<{ storesConversations: boolean }>('/assistant/status') });
  const conversations = useQuery({ queryKey: ['assistant', 'conversations'], queryFn: () => api<Conversation[]>('/assistant/conversations') });
  const [pendingDelete, setPendingDelete] = React.useState<Conversation | 'all' | null>(null);

  const remove = useMutation({
    mutationFn: (target: Conversation | 'all') => api(target === 'all' ? '/assistant/conversations' : `/assistant/conversations/${target.id}`, { method: 'DELETE' }),
    onSuccess: (_d, target) => {
      setPendingDelete(null);
      toast.success(target === 'all' ? 'All conversations deleted' : 'Conversation deleted');
      void queryClient.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const list = conversations.data ?? [];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow={
          <Link to="/assistant" className="inline-flex items-center gap-1 hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Walletwise AI
          </Link>
        }
        title="Chat history"
        actions={
          <>
            {list.length > 1 && (
              <Button variant="outline" onClick={() => setPendingDelete('all')}>
                <Trash2 /> Delete all
              </Button>
            )}
            <Button asChild>
              <Link to="/assistant"><Plus /> New chat</Link>
            </Button>
          </>
        }
      />

      {conversations.isPending ? (
        <Card className="divide-y">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="px-5 py-4"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-2 h-3 w-1/4" /></div>
          ))}
        </Card>
      ) : conversations.isError ? (
        <ErrorState error={conversations.error} onRetry={() => conversations.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No conversations yet"
          description={
            status.data && !status.data.storesConversations
              ? 'Chat history is turned off in your privacy settings, so conversations aren’t saved.'
              : 'Questions you ask Walletwise AI are saved here so you can pick them up later.'
          }
          action={
            status.data && !status.data.storesConversations ? (
              <Button asChild variant="outline"><Link to="/settings?tab=privacy">Privacy settings</Link></Button>
            ) : (
              <Button asChild><Link to="/assistant"><Plus /> Start a chat</Link></Button>
            )
          }
        />
      ) : (
        <Card className="divide-y overflow-hidden">
          {list.map((c) => (
            <div key={c.id} className="group flex items-center gap-2 pr-3 transition-colors hover:bg-muted/60">
              <Link to={`/assistant/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-iris-soft text-iris-strong">
                  <MessageSquare className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c._count ? `${c._count.messages} message${c._count.messages === 1 ? '' : 's'} · ` : ''}
                    {formatRelative(c.updatedAt)}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
              <Button variant="ghost" size="icon-sm" aria-label={`Delete “${c.title}”`} onClick={() => setPendingDelete(c)}>
                <Trash2 />
              </Button>
            </div>
          ))}
        </Card>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={pendingDelete === 'all' ? 'Delete all conversations?' : 'Delete this conversation?'}
        description={pendingDelete === 'all' ? 'Every saved Walletwise AI chat will be removed. This can’t be undone.' : pendingDelete ? `“${pendingDelete.title}” will be removed. This can’t be undone.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete)}
      />
    </div>
  );
}
