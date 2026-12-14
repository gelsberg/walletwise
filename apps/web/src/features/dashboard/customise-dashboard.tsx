import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Lock } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { api, errorMessage } from '@/lib/api';
import type { Dashboard } from '@/lib/types';
import { cn } from '@/lib/utils';
import { resolveOrder, WIDGETS, type WidgetId } from './dashboard-layout';

const LABEL = Object.fromEntries(WIDGETS.map((w) => [w.id, w])) as Record<WidgetId, (typeof WIDGETS)[number]>;

/**
 * Show, hide and reorder dashboard cards. Up/down buttons rather than drag and drop, so it works the
 * same with a keyboard, a screen reader and a thumb.
 */
export function CustomiseDashboardDialog({ open, onOpenChange, layout }: { open: boolean; onOpenChange: (o: boolean) => void; layout: { order: string[]; hidden: string[] } }) {
  const queryClient = useQueryClient();
  const [order, setOrder] = React.useState<WidgetId[]>(() => resolveOrder(layout.order));
  const [hidden, setHidden] = React.useState<Set<WidgetId>>(() => new Set(layout.hidden as WidgetId[]));
  const [announcement, setAnnouncement] = React.useState('');
  React.useEffect(() => {
    if (!open) return;
    setOrder(resolveOrder(layout.order));
    setHidden(new Set(layout.hidden as WidgetId[]));
    setAnnouncement('');
  }, [open, layout]);

  const save = useMutation({
    mutationFn: (next: { order: WidgetId[]; hidden: WidgetId[] }) => api('/preferences', { method: 'PATCH', body: { dashboardOrder: next.order, dashboardHidden: next.hidden } }),
    onSuccess: async (_d, next) => {
      queryClient.setQueriesData<Dashboard>({ queryKey: ['dashboard'] }, (old) => (old ? { ...old, layout: { order: next.order, hidden: next.hidden } } : old));
      toast.success('Dashboard updated');
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey: ['preferences'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
    setAnnouncement(`${LABEL[next[target]].label} moved to position ${target + 1} of ${next.length}.`);
  };
  const toggle = (id: WidgetId, show: boolean) => {
    const next = new Set(hidden);
    if (show) next.delete(id);
    else next.add(id);
    setHidden(next);
  };
  const reset = () => {
    setOrder(WIDGETS.map((w) => w.id));
    setHidden(new Set());
    setAnnouncement('Restored the default layout. Save to keep it.');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Customise your dashboard</DialogTitle>
          <DialogDescription>Choose which cards to show and the order they appear in.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-2xl border">
          <li className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">Month summary</p>
              <p className="text-xs text-muted-foreground">Always shown first</p>
            </div>
            <Lock className="size-4 text-muted-foreground" aria-hidden />
          </li>
          {order.map((id, index) => {
            const w = LABEL[id];
            const shown = !hidden.has(id);
            const switchId = `widget-${id}`;
            return (
              <li key={id} className="flex items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <label htmlFor={switchId} className={cn('block text-[14px] font-medium', !shown && 'text-muted-foreground')}>
                    {w.label}
                  </label>
                  <p className="truncate text-xs text-muted-foreground">{shown ? w.description : 'Hidden'}</p>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${w.label} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${w.label} down`} disabled={index === order.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDown />
                </Button>
                <Switch id={switchId} checked={shown} onCheckedChange={(v) => toggle(id, v)} className="ml-1" />
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Reminders such as “Add your salary” still appear when something needs doing.</p>
        <p className="sr-only" aria-live="polite">{announcement}</p>
        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="ghost" onClick={reset}>Reset to default</Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="button" loading={save.isPending} onClick={() => save.mutate({ order, hidden: [...hidden] })}>Save</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
