import { toast } from 'sonner';
import { formatMoney } from '@/lib/format';

/** What the server changed in budgets after a goal was saved, completed, archived or deleted. */
export interface BudgetGoalUpdate {
  planId: string;
  year: number;
  month: number;
  label: string;
  target: 'draft' | 'approved';
  outcome: 'added' | 'increased' | 'decreased' | 'removed' | 'no_room' | 'unchanged';
  amount: string | null;
  requested: string | null;
}

/** One short toast per change, with a shortcut to the affected month in the planner. */
export function announceBudgetUpdates(updates: BudgetGoalUpdate[] | undefined, goalName: string, open: (path: string) => void) {
  for (const u of updates ?? []) {
    const path = `/budget?year=${u.year}&month=${u.month}`;
    const action = { label: 'View budget', onClick: () => open(path) };
    const amount = u.amount ? formatMoney(u.amount) : '';
    switch (u.outcome) {
      case 'added':
      case 'increased': {
        const partial = u.requested && u.amount && Number(u.amount) < Number(u.requested);
        const text = `${u.outcome === 'added' ? 'Added to' : 'Updated in'} your ${u.label} budget: ${amount}/month for “${goalName}”.`;
        if (partial) toast.warning(`${text} That’s what fits. It needs ${formatMoney(u.requested!)}.`, { action });
        else toast.success(text, { action });
        break;
      }
      case 'decreased':
        toast.success(`“${goalName}” lowered to ${amount}/month in your ${u.label} budget. The difference went to flexible spending.`, { action });
        break;
      case 'removed':
        toast.success(`“${goalName}” taken out of your ${u.label} budget. Its money went to flexible spending.`, { action });
        break;
      case 'no_room':
        toast.warning(`No spare room in your ${u.label} budget for “${goalName}”. Lower another category to make space.`, { action: { label: 'Open planner', onClick: () => open(path) } });
        break;
    }
  }
}
