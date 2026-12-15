import { CalendarDays, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleDashed, type LucideIcon, RefreshCw, TriangleAlert } from 'lucide-react';
import { Popover } from 'radix-ui';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/api';
import { currentYearMonth, formatMoney, monthName, shiftMonth } from '@/lib/format';
import type { Health } from '@/lib/types';
import { cn } from '@/lib/utils';

export function PageHeader({ title, eyebrow, description, actions, className }: { title: React.ReactNode; eyebrow?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-6 flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-[13px] font-medium text-muted-foreground">{eyebrow}</p>}
        {/* leading-9 matches the 36px action buttons, so title and actions share one row line */}
        <h1 className="text-[26px] font-extrabold leading-9 tracking-[-0.03em] sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[15px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className={cn('flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end', eyebrow && 'md:mt-6')}>{actions}</div>}
    </div>
  );
}

/** Money with tabular digits. `tone` colours the text only for signed deltas. */
export function Amount({ value, className, signed, decimals, tone }: { value: string | number | null | undefined; className?: string; signed?: boolean; decimals?: boolean; tone?: 'auto' }) {
  const n = Number(value);
  return (
    <span className={cn('tabular', tone === 'auto' && n < 0 && 'text-red-600', tone === 'auto' && n > 0 && signed && 'text-good-text', className)}>
      {formatMoney(value, { signed, decimals })}
    </span>
  );
}

/**
 * Month selector: arrows step one month; the label opens a year + month grid so any month in any
 * year is two clicks away.
 */
export function MonthPicker({ value, onChange, className }: { value: { year: number; month: number }; onChange: (v: { year: number; month: number }) => void; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const [year, setYear] = React.useState(value.year);
  const today = currentYearMonth();
  const pick = (v: { year: number; month: number }) => {
    onChange(v);
    setOpen(false);
  };
  return (
    <div className={cn('inline-flex h-11 items-center rounded-full border border-input bg-card p-1 shadow-card', className)}>
      <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => onChange(shiftMonth(value, -1))}>
        <ChevronLeft />
      </Button>
      <Popover.Root
        open={open}
        onOpenChange={(o) => {
          if (o) setYear(value.year);
          setOpen(o);
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            className="flex h-8 min-w-32 items-center justify-center gap-2 rounded-full px-2 text-[14px] font-semibold tabular transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
            aria-label={`${monthName(value.month)} ${value.year}, choose month`}
          >
            <CalendarDays className="size-4 text-iris-strong" aria-hidden />
            <span aria-live="polite">
              {monthName(value.month)} {value.year}
            </span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="center" sideOffset={8} className="z-50 w-64 rounded-xl border bg-popover p-3 text-popover-foreground shadow-[var(--shadow-pop)]">
            <div className="mb-2 flex items-center justify-between">
              <Button variant="ghost" size="icon-sm" aria-label="Previous year" onClick={() => setYear((y) => y - 1)}>
                <ChevronLeft />
              </Button>
              <span className="text-[14px] font-semibold tabular" aria-live="polite">
                {year}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label="Next year" onClick={() => setYear((y) => y + 1)}>
                <ChevronRight />
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label={`Months of ${year}`}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                const selected = year === value.year && m === value.month;
                const isToday = year === today.year && m === today.month;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => pick({ year, month: m })}
                    aria-pressed={selected}
                    aria-label={`${monthName(m)} ${year}`}
                    className={cn(
                      'h-9 rounded-lg text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                      !selected && isToday && 'text-iris-strong ring-1 ring-inset ring-border',
                    )}
                  >
                    {monthName(m, true)}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 border-t pt-2">
              <Button variant="ghost" size="sm" className="w-full" onClick={() => pick(today)}>
                This month
              </Button>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => onChange(shiftMonth(value, 1))}>
        <ChevronRight />
      </Button>
    </div>
  );
}

/** The year a calendar / Apr–Mar financial-year view should open on today. */
export function defaultYearFor(basis: 'CALENDAR' | 'INDIAN_FY') {
  const now = new Date();
  return basis === 'INDIAN_FY' && now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
}

/** Same pill as MonthPicker, stepping a whole year (calendar or Apr–Mar financial year). */
export function YearPicker({ year, basis, onChange }: { year: number; basis: 'CALENDAR' | 'INDIAN_FY'; onChange: (y: number) => void }) {
  const label = basis === 'INDIAN_FY' ? `FY ${year}–${String((year + 1) % 100).padStart(2, '0')}` : String(year);
  return (
    <div className="inline-flex h-11 items-center rounded-full border border-input bg-card p-1 shadow-card">
      <Button variant="ghost" size="icon-sm" aria-label="Previous year" onClick={() => onChange(year - 1)}>
        <ChevronLeft />
      </Button>
      <span className="flex min-w-32 items-center justify-center gap-2 px-1 text-[14px] font-semibold tabular" aria-live="polite">
        <CalendarDays className="size-4 text-iris-strong" aria-hidden />
        {label}
      </span>
      <Button variant="ghost" size="icon-sm" aria-label="Next year" onClick={() => onChange(year + 1)}>
        <ChevronRight />
      </Button>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }: { icon: LucideIcon; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-card px-6 py-12 text-center', className)}>
      <span className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-iris-soft text-iris-strong">
        <Icon className="size-5" aria-hidden />
      </span>
      <h3 className="text-base font-bold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-[13.5px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-red-50/60 px-6 py-10 text-center', className)}>
      <CircleAlert className="mb-2 size-6 text-red-600" aria-hidden />
      <p className="text-sm font-medium text-red-900">Couldn’t load this</p>
      <p className="mt-1 text-sm text-red-800/80">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}

/**
 * KPI tile: label → figure → hint, all left-aligned on one baseline grid.
 * `icon` adds a small tinted chip in the corner; `emphasis` marks the one figure a screen is
 * about with a soft lilac surface and plum figure.
 */
export function StatCard({ label, value, hint, className, emphasis, icon: Icon }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: LucideIcon; className?: string; emphasis?: boolean }) {
  return (
    <div className={cn('relative flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card px-4 py-4 shadow-card sm:px-5 sm:py-5', emphasis && 'tint-lilac border-transparent', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span className="inline-flex size-8 items-center justify-center rounded-full bg-iris-soft text-iris-strong" aria-hidden>
            <Icon className="size-4" />
          </span>
        )}
      </div>
      <p className={cn('figure mt-1.5 text-[22px] leading-7 sm:text-[26px] sm:leading-8', emphasis && 'text-iris-strong')}>{value}</p>
      {hint && <div className="mt-1 text-xs leading-snug text-muted-foreground">{hint}</div>}
    </div>
  );
}

const HEALTH = {
  HEALTHY: { icon: CircleCheck, cls: 'bg-good-soft text-good-text', dot: 'bg-good' },
  WATCH: { icon: TriangleAlert, cls: 'bg-warning-soft text-warning-text', dot: 'bg-warning' },
  AT_RISK: { icon: CircleAlert, cls: 'bg-red-50 text-red-700', dot: 'bg-critical' },
  NO_BUDGET: { icon: CircleDashed, cls: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
} as const;

/** Status always pairs icon + label, never colour alone. */
export function HealthBadge({ health, className }: { health: Pick<Health, 'status' | 'label' | 'score'>; className?: string }) {
  const { icon: Icon, cls } = HEALTH[health.status];
  return (
    <span className={cn('inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold', cls, className)}>
      <Icon className="size-3.5" aria-hidden />
      {health.label}
      {health.score !== null && <span className="tabular font-medium">· {health.score}</span>}
    </span>
  );
}

export function Field({ label, htmlFor, error, hint, children, className, optional }: { label: string; htmlFor?: string; error?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string; optional?: boolean }) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {optional && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive,
  loading,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h2 className={cn('mb-3 text-[16px] font-bold text-foreground', className)}>{children}</h2>;
}
