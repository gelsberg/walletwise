import { Cookie, CornerDownLeft, type LucideIcon, Mail, MessageSquareHeart, Moon, Plus, Search, ShieldCheck, Sun } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { NAV_SECTIONS, SECONDARY_NAV, SETTINGS_NAV } from './nav';
import { useQuickAdd } from './quick-add';

interface Item {
  id: string;
  group: string;
  label: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Top-bar search field. Opens the command menu on click, ⌘K / Ctrl+K, or "/". */
export function CommandMenu({ onFeedback }: { onFeedback: () => void }) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      {/* Desktop / tablet: a search field */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-10 w-full items-center gap-2.5 rounded-full border border-input bg-card px-4 text-left text-[13.5px] text-muted-foreground shadow-card transition-colors hover:border-slate-300 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex"
        aria-label="Search or jump to"
        aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 truncate">Search expenses, pages and actions…</span>
        <kbd className="hidden rounded-md border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground md:inline">{isMac ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      {/* Phone: an icon button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex size-10 items-center justify-center rounded-full border border-input bg-card shadow-card sm:hidden"
        aria-label="Search or jump to"
      >
        <Search className="size-[18px]" />
      </button>
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#2b1426]/45 backdrop-blur-[2px]" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed inset-x-3 top-[12vh] z-50 mx-auto flex max-h-[70dvh] max-w-xl flex-col overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-pop)] focus:outline-none"
          >
            <DialogPrimitive.Title className="sr-only">Search or jump to</DialogPrimitive.Title>
            {open && <Palette onClose={() => setOpen(false)} onFeedback={onFeedback} />}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}

function Palette({ onClose, onFeedback }: { onClose: () => void; onFeedback: () => void }) {
  const navigate = useNavigate();
  const { openQuickAdd } = useQuickAdd();
  const { theme, toggle } = useTheme();
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  const items = React.useMemo<Item[]>(() => {
    const go = (to: string) => () => navigate(to);
    const q = query.trim();
    const actions: Item[] = [
      { id: 'add-expense', group: 'Actions', label: 'Add expense', icon: Plus, keywords: 'new spend log', run: openQuickAdd },
      { id: 'record-investment', group: 'Actions', label: 'Record an investment', icon: Plus, keywords: 'sip mutual fund stock', run: go('/investments') },
      { id: 'add-salary', group: 'Actions', label: 'Add salary', icon: Plus, keywords: 'income pay', run: go('/salary') },
      { id: 'theme', group: 'Actions', label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', icon: theme === 'dark' ? Sun : Moon, keywords: 'theme appearance', run: toggle },
      { id: 'feedback', group: 'Actions', label: 'Send feedback', icon: MessageSquareHeart, keywords: 'bug idea', run: onFeedback },
    ];
    const pages: Item[] = [...NAV_SECTIONS.flatMap((s) => s.items), ...SECONDARY_NAV, SETTINGS_NAV].map((n) => ({ id: `page:${n.to}`, group: 'Go to', label: n.label, icon: n.icon, run: go(n.to) }));
    pages.push(
      { id: 'page:/contact', group: 'Go to', label: 'Contact us', icon: Mail, keywords: 'support help email phone', run: go('/contact') },
      { id: 'page:/privacy', group: 'Go to', label: 'Privacy policy', icon: ShieldCheck, keywords: 'data legal terms', run: go('/privacy') },
      { id: 'page:/cookies', group: 'Go to', label: 'Cookie policy', icon: Cookie, keywords: 'storage legal', run: go('/cookies') },
    );
    const needle = q.toLowerCase();
    const matches = (i: Item) => !needle || `${i.label} ${i.keywords ?? ''}`.toLowerCase().includes(needle);
    const search: Item[] = q ? [{ id: 'search', group: 'Search', label: `Search expenses for “${q}”`, icon: Search, run: go(`/transactions?search=${encodeURIComponent(q)}`) }] : [];
    return [...search, ...actions.filter(matches), ...pages.filter(matches)];
  }, [query, navigate, openQuickAdd, theme, toggle, onFeedback]);

  React.useEffect(() => setActive(0), [query]);
  React.useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const groups = items.reduce<{ name: string; items: { item: Item; index: number }[] }[]>((acc, item, index) => {
    const g = acc.find((x) => x.name === item.group) ?? acc[acc.push({ name: item.group, items: [] }) - 1];
    g.items.push({ item, index });
    return acc;
  }, []);

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="command-list"
          aria-activedescendant={items[active] ? `cmd-${items[active].id}` : undefined}
          aria-label="Search or jump to"
          placeholder="Search expenses, pages and actions…"
          className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => (items.length ? (i + 1) % items.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(items[active]);
            }
          }}
        />
        <kbd className="rounded-md border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Esc</kbd>
      </div>
      <div ref={listRef} id="command-list" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
        {groups.map((g) => (
          <div key={g.name} role="group" aria-label={g.name} className="mb-1 last:mb-0">
            <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{g.name}</p>
            {g.items.map(({ item, index }) => (
              <div
                key={item.id}
                id={`cmd-${item.id}`}
                role="option"
                aria-selected={index === active}
                data-index={index}
                onMouseMove={() => setActive(index)}
                onClick={() => run(item)}
                className={cn('flex h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-[13.5px]', index === active && 'bg-muted')}
              >
                <item.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="flex-1 truncate">{item.label}</span>
                {index === active && <CornerDownLeft className="size-3.5 text-muted-foreground" aria-hidden />}
              </div>
            ))}
          </div>
        ))}
        {!items.length && <p className="px-3 py-8 text-center text-sm text-muted-foreground">No matches.</p>}
      </div>
    </>
  );
}
