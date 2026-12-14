import { Check, ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import * as React from 'react';
import { inputClass } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const MAX_VISIBLE = 100;

/**
 * Free-text input with a suggestion list: type anything, or open the list (chevron, ↓, or focus)
 * and pick one. Suggestions filter as you type. The value is always plain text.
 */
export function Combobox({
  id: inputId,
  value,
  onChange,
  options,
  placeholder,
  className,
  maxLength,
  disabled,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
  maxLength?: number;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
}) {
  const id = React.useId();
  const listId = `${id}-list`;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  // Show every option when the box is empty or holds an exact option; otherwise filter by the typed text.
  const query = value.trim().toLowerCase();
  const exact = options.some((o) => o.toLowerCase() === query);
  const matches = !query || exact ? options : options.filter((o) => o.toLowerCase().includes(query));
  // Long lists (e.g. every city in a state) render only the first matches; typing narrows them down.
  const visible = matches.slice(0, MAX_VISIBLE);
  React.useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-opt-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, id]);

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    setActive(-1);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive((i) => (visible.length ? (i + 1) % visible.length : -1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive((i) => (visible.length ? (i <= 0 ? visible.length - 1 : i - 1) : -1));
    } else if (e.key === 'Enter' && open && active >= 0 && visible[active]) {
      e.preventDefault();
      choose(visible[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <Popover.Root open={open && visible.length > 0} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <div className={cn('relative', className)}>
          <input
            ref={inputRef}
            id={inputId}
            role="combobox"
            aria-expanded={open && visible.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid}
            className={cn(inputClass, 'h-full pr-9')}
            placeholder={placeholder}
            maxLength={maxLength}
            disabled={disabled}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? 'Hide suggestions' : 'Show suggestions'}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setOpen((o) => !o);
              inputRef.current?.focus();
            }}
          >
            <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
          </button>
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (inputRef.current?.parentElement?.contains(e.target as Node)) e.preventDefault();
          }}
          className="z-50 w-[var(--radix-popper-anchor-width)] rounded-xl border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-pop)]"
        >
          <ul id={listId} role="listbox" aria-label={ariaLabel ? `${ariaLabel} suggestions` : 'Suggestions'} className="max-h-72 overflow-y-auto">
            {visible.map((o, i) => {
              const selected = o === value;
              return (
                <li
                  key={o}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  onMouseEnter={() => setActive(i)}
                  className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[13.5px]', i === active && 'bg-muted')}
                >
                  <Check className={cn('size-4 shrink-0 text-iris-strong', !selected && 'invisible')} aria-hidden />
                  {o}
                </li>
              );
            })}
            {matches.length > visible.length && <li className="px-2.5 py-2 text-xs text-muted-foreground">Keep typing to narrow down {matches.length.toLocaleString('en-IN')} results</li>}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
