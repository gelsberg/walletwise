import { Check, ChevronDown, Search } from 'lucide-react';
import { Popover } from 'radix-ui';
import * as React from 'react';
import { inputClass } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface SearchOption {
  value: string;
  /** Shown in the list and searched. */
  label: string;
  /** Shown on the closed control when shorter text reads better (e.g. "🇮🇳 +91"). Defaults to label. */
  display?: string;
  /** Extra search terms that aren't shown (e.g. a currency code). */
  keywords?: string;
}

const MAX_VISIBLE = 100;

/**
 * Pick exactly one value from a long list: a select-style button that opens a searchable list.
 * Type to filter, ↑/↓ to move, Enter to choose, Esc to close.
 */
export function SearchSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyText = 'No matches',
  disabled,
  className,
  contentClassName,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
}: {
  id?: string;
  value: string | null;
  onChange: (value: string) => void;
  options: SearchOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  contentClassName?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
}) {
  const listId = React.useId();
  const listRef = React.useRef<HTMLUListElement>(null);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const selected = options.find((o) => o.value === value) ?? null;

  const q = query.trim().toLowerCase();
  const matches = q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.keywords?.toLowerCase().includes(q)) : options;
  const visible = matches.slice(0, MAX_VISIBLE);

  React.useEffect(() => {
    if (!open) return;
    setQuery('');
    const index = Math.max(0, options.findIndex((o) => o.value === value));
    setActive(index < MAX_VISIBLE ? index : 0);
  }, [open, options, value]);

  React.useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, open]);

  const choose = (o: SearchOption) => {
    onChange(o.value);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (visible.length ? (i + 1) % visible.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (visible.length ? (i <= 0 ? visible.length - 1 : i - 1) : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (visible[active]) choose(visible[active]);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild disabled={disabled}>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          className={cn(inputClass, 'items-center justify-between gap-2 text-left', className)}
        >
          <span className={cn('truncate', !selected && 'text-muted-foreground')}>{selected ? (selected.display ?? selected.label) : placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className={cn('z-50 w-[max(var(--radix-popper-anchor-width),16rem)] rounded-xl border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-pop)]', contentClassName)}
        >
          <div className="flex items-center gap-2 border-b px-2.5 pb-1">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              aria-label={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
              className="h-9 w-full bg-transparent text-[13.5px] outline-none placeholder:text-slate-400"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" aria-label={ariaLabel} className="max-h-72 overflow-y-auto pt-1">
            {visible.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={o.value === value}
                onClick={() => choose(o)}
                onMouseEnter={() => setActive(i)}
                className={cn('flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px]', i === active && 'bg-muted')}
              >
                <Check className={cn('size-4 shrink-0 text-iris-strong', o.value !== value && 'invisible')} aria-hidden />
                <span className="truncate">{o.label}</span>
              </li>
            ))}
            {visible.length === 0 && <li className="px-2.5 py-2 text-[13px] text-muted-foreground">{emptyText}</li>}
            {matches.length > visible.length && <li className="px-2.5 py-2 text-xs text-muted-foreground">Keep typing to narrow down {matches.length.toLocaleString('en-IN')} results</li>}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
