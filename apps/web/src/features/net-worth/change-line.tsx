import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import type { NetWorthChange } from '@/lib/types';
import { cn } from '@/lib/utils';

/** "↑ ₹35,000 since November 2026": direction in words and an arrow, never colour alone. */
export function ChangeLine({ change, className }: { change: NetWorthChange | null; className?: string }) {
  if (!change) return <p className={cn('text-[14px]', className)}>Update your values each month to see how this changes.</p>;
  if (change.amount === 0) return <p className={cn('text-[14px]', className)}>No change since {change.since}.</p>;
  const up = change.amount > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={cn('flex items-center gap-1.5 text-[14px]', className)}>
      <Icon className="size-4 shrink-0" aria-hidden />
      <span>
        {up ? 'Up' : 'Down'} <span className="tabular font-semibold">{formatMoney(Math.abs(change.amount))}</span> since {change.since}
      </span>
    </p>
  );
}
