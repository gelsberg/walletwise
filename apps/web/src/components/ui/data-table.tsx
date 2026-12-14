import { ArrowDown, ArrowUp, ChevronsUpDown, Search, X } from 'lucide-react';
import * as React from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Building blocks for analytical tables (Portfolio allocations, Expenses): a toolbar search field,
 * filter chips, click-to-sort headers and drag-to-resize columns. See docs/DESIGN.md → Data tables.
 */

export type SortDir = 'asc' | 'desc';

export interface ResizableColumn {
  key: string;
  width: number;
  min: number;
}

/** Column widths kept in localStorage under `storageKey`; never below each column's `min`. */
export function useColumnWidths(storageKey: string, columns: ResizableColumn[]) {
  const defaults = React.useMemo(() => Object.fromEntries(columns.map((c) => [c.key, c.width])) as Record<string, number>, [columns]);
  const [widths, setWidths] = React.useState<Record<string, number>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Record<string, unknown>;
      const out = { ...defaults };
      for (const c of columns) if (typeof saved[c.key] === 'number') out[c.key] = Math.max(c.min, saved[c.key] as number);
      return out;
    } catch {
      return { ...defaults };
    }
  });
  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(widths));
    } catch {
      /* storage unavailable */
    }
  }, [storageKey, widths]);
  return {
    widths,
    setWidth: (key: string, w: number) => setWidths((prev) => ({ ...prev, [key]: w })),
    resetWidth: (key: string) => setWidths((prev) => ({ ...prev, [key]: defaults[key] })),
    resetAll: () => setWidths({ ...defaults }),
    customised: columns.some((c) => widths[c.key] !== c.width),
    total: columns.reduce((sum, c) => sum + widths[c.key], 0),
  };
}

export function TableSearch({ value, onChange, placeholder, label, className }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input className="h-9 pl-9 pr-8" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      {value && (
        <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => onChange('')} aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function FilterChip({ active, onClick, label, count, dot }: { active: boolean; onClick: () => void; label: string; count?: number; dot?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'border-transparent bg-primary text-primary-foreground' : 'border-input bg-card text-muted-foreground hover:text-foreground',
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', dot)} aria-hidden />}
      {label}
      {count !== undefined && <span className={cn('tabular', active ? 'opacity-80' : 'text-muted-foreground/80')}>{count}</span>}
    </button>
  );
}

/** Header cell: the label sorts on click; `resize` adds a drag handle on its right edge. */
export function SortHeader({
  label,
  align = 'left',
  dir,
  onSort,
  resize,
  className,
}: {
  label: string;
  align?: 'left' | 'right';
  dir: SortDir | null;
  onSort?: () => void;
  resize?: { width: number; min: number; onResize: (w: number) => void; onReset: () => void };
  className?: string;
}) {
  return (
    <th
      scope="col"
      aria-sort={onSort ? (dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none') : undefined}
      className={cn('relative h-10 border-b bg-muted/60 px-3 text-[12.5px] font-medium text-muted-foreground first:pl-5 last:pr-5', align === 'right' ? 'text-right' : 'text-left', className)}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn('-mx-1.5 inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', align === 'right' && 'flex-row-reverse', dir && 'text-foreground')}
        >
          <span className="truncate">{label}</span>
          {dir === 'asc' ? <ArrowUp className="size-3.5 shrink-0" aria-hidden /> : dir === 'desc' ? <ArrowDown className="size-3.5 shrink-0" aria-hidden /> : <ChevronsUpDown className="size-3.5 shrink-0 opacity-40" aria-hidden />}
        </button>
      ) : (
        <span className="truncate">{label}</span>
      )}
      {resize && <ResizeHandle label={label} {...resize} />}
    </th>
  );
}

export function DataCell({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('border-b px-3 py-3 align-middle first:pl-5 last:pr-5 [tbody>tr:last-child>&]:border-b-0', className)} {...props} />;
}

/** Drag (or ←/→ when focused) to resize; double-click resets the column. */
function ResizeHandle({ label, width, min, onResize, onReset }: { label: string; width: number; min: number; onResize: (w: number) => void; onReset: () => void }) {
  const [dragging, setDragging] = React.useState(false);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    setDragging(true);
    const move = (ev: PointerEvent) => onResize(Math.max(min, Math.round(startWidth + ev.clientX - startX)));
    const up = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.removeProperty('cursor');
      document.body.style.removeProperty('user-select');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      aria-valuenow={width}
      aria-valuemin={min}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onResize(Math.max(min, width - 16));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onResize(width + 16);
        }
      }}
      className="group absolute -right-1.5 top-0 z-10 flex h-full w-3 cursor-col-resize touch-none justify-center focus-visible:outline-none"
    >
      <span className={cn('my-2 w-px bg-border transition-colors group-hover:w-0.5 group-hover:bg-iris-strong group-focus-visible:w-0.5 group-focus-visible:bg-iris-strong', dragging && 'w-0.5 bg-iris-strong')} />
    </div>
  );
}
