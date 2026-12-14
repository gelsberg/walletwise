import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-xl bg-muted', className)} {...props} />;
}

export function Separator({ className }: { className?: string }) {
  return <div role="separator" className={cn('h-px w-full bg-border', className)} />;
}

/** Progress bar. `value` is a server-computed percentage. */
export function Progress({ value, className, tone = 'primary', label }: { value: number; className?: string; tone?: 'primary' | 'good' | 'warning' | 'critical'; label?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500',
          tone === 'primary' && 'bg-iris-strong',
          tone === 'good' && 'bg-good',
          tone === 'warning' && 'bg-warning',
          tone === 'critical' && 'bg-critical',
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

const ALERT_STYLES = {
  info: { icon: Info, cls: 'border-sky-200 bg-sky-50 text-sky-900 [&_svg]:text-sky-600' },
  success: { icon: CircleCheck, cls: 'border-emerald-200 bg-emerald-50 text-emerald-900 [&_svg]:text-emerald-600' },
  warning: { icon: TriangleAlert, cls: 'border-warning/35 bg-warning-soft text-warning-text [&_svg]:text-warning' },
  critical: { icon: CircleAlert, cls: 'border-red-200 bg-red-50 text-red-900 [&_svg]:text-red-600' },
} as const;

export function Alert({ tone = 'info', title, children, className, action }: { tone?: keyof typeof ALERT_STYLES; title?: string; children?: React.ReactNode; className?: string; action?: React.ReactNode }) {
  const { icon: Icon, cls } = ALERT_STYLES[tone];
  return (
    <div role={tone === 'critical' ? 'alert' : 'status'} className={cn('flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-[13.5px]', cls, className)}>
      <Icon className="mt-[3px] size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'opacity-90')}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  );
}
export function Th({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn('h-10 whitespace-nowrap border-b bg-muted/60 px-3 text-left align-middle text-[12.5px] font-medium text-muted-foreground first:pl-5 last:pr-5', className)} {...props} />;
}
export function Td({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('border-b px-3 py-3 align-middle first:pl-5 last:pr-5 [tr:last-child>&]:border-b-0', className)} {...props} />;
}
