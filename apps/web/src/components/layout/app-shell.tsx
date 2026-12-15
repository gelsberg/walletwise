import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bell, ChevronsUpDown, Ellipsis, LayoutDashboard, LogOut, MessageSquareHeart, Plus, Receipt, Settings, Sparkles, Wallet } from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Alert } from '@/components/ui/misc';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/features/auth/auth-context';
import { DemoBanner } from '@/features/demo/demo';
import { FeedbackDialog, SignInFeedbackPrompt } from '@/features/feedback/feedback-dialog';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { BrandMark, Wordmark } from '@/components/brand';
import { CommandMenu } from './command-menu';
import { NAV_SECTIONS, SECONDARY_NAV } from './nav';
import { QuickAddProvider, useQuickAdd } from './quick-add';

export function Logo({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <Link to="/" className={cn('flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}>
      <BrandMark className={cn('size-9', tone === 'light' && 'drop-shadow-[0_3px_8px_rgba(0,0,0,0.35)]')} />
      <Wordmark tone={tone} className="text-[22px]" />
    </Link>
  );
}

function useUnreadCount() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api<{ unreadCount: number }>('/notifications/unread-count'),
    enabled: status === 'authenticated',
    refetchInterval: 120_000,
    select: (d) => d.unreadCount,
  });
}

/** `tone="dark"` = on the plum sidebar; `tone="light"` = inside the mobile "More" sheet. */
function SidebarLink({ to, label, icon: Icon, onNavigate, badge, tone = 'dark' }: { to: string; label: string; icon: React.ElementType; onNavigate?: () => void; badge?: number; tone?: 'dark' | 'light' }) {
  const dark = tone === 'dark';
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2',
          dark ? 'focus-visible:ring-white/50' : 'focus-visible:ring-ring',
          isActive
            ? dark
              ? 'bg-sidebar-active font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'bg-iris-soft font-semibold text-iris-strong'
            : dark
              ? 'text-sidebar-muted hover:bg-white/5 hover:text-white'
              : 'text-slate-600 hover:bg-muted hover:text-foreground',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('size-[18px] shrink-0', isActive && dark && 'text-iris')} strokeWidth={isActive ? 2 : 1.75} aria-hidden />
          <span className="flex-1 truncate">{label}</span>
          {!!badge && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-coral px-1.5 text-[10.5px] font-bold text-[#3d1236] tabular">{badge > 99 ? '99+' : badge}</span>}
        </>
      )}
    </NavLink>
  );
}

function NavList({ onNavigate, unread, tone = 'dark' }: { onNavigate?: () => void; unread?: number; tone?: 'dark' | 'light' }) {
  return (
    <nav className="flex flex-1 flex-col gap-5" aria-label="Main">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title}>
          <p className={cn('mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em]', tone === 'dark' ? 'text-sidebar-muted/70' : 'text-slate-500')}>{section.title}</p>
          <div className="flex flex-col gap-0.5">
            {section.items.map((item) => (
              <SidebarLink key={item.to} {...item} onNavigate={onNavigate} tone={tone} />
            ))}
          </div>
        </div>
      ))}
      <div className={cn('flex flex-col gap-0.5 border-t pt-4', tone === 'dark' ? 'border-sidebar-border' : 'border-border')}>
        {SECONDARY_NAV.map((item) => (
          <SidebarLink key={item.to} {...item} onNavigate={onNavigate} tone={tone} badge={item.to === '/notifications' ? unread : undefined} />
        ))}
      </div>
    </nav>
  );
}

/** "Smart insights" promo at the foot of the sidebar — opens Walletwise AI. Only on tall screens, so it is never cut off (the nav still links to the assistant). */
function AiPromo() {
  return (
    <Link
      to="/assistant"
      className="group mt-5 hidden rounded-2xl bg-white/[0.06] p-4 [@media(min-height:960px)]:block ring-1 ring-white/[0.06] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
    >
      <Sparkles className="size-5 text-iris" aria-hidden />
      <p className="mt-2.5 text-[13.5px] font-semibold leading-snug text-white">Smart insights</p>
      <p className="text-[13px] leading-snug text-sidebar-muted">for a better you</p>
      <span className="mt-2.5 inline-flex items-center gap-1 text-[13px] font-semibold text-iris">
        Explore AI <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}

function initialsOf(name?: string) {
  return (name ?? '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/** Account menu. `variant="sidebar"` renders the full-width row at the foot of the desktop sidebar. */
function UserMenu({ variant = 'avatar', onFeedback }: { variant?: 'avatar' | 'sidebar'; onFeedback: () => void }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const initials = initialsOf(user?.name);
  const avatar = (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full bg-coral-soft font-bold text-coral-text', variant === 'sidebar' ? 'size-9 text-[12px] ring-2 ring-white/10' : 'size-10 text-[15px] ring-1 ring-coral/30')}>{initials}</span>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'sidebar' ? (
          <button className="flex h-12 w-full items-center gap-2.5 rounded-xl px-2 text-left transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
            <span className="sr-only">Account menu: </span>
            {avatar}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-tight text-white">{user?.name}</span>
              <span className="block truncate text-xs leading-tight text-sidebar-muted">{user?.isDemo ? 'Sample account' : user?.email}</span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-sidebar-muted" aria-hidden />
          </button>
        ) : (
          <button className="flex size-10 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="sr-only">Account menu</span>
            {avatar}
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={variant === 'sidebar' ? 'start' : 'end'} side={variant === 'sidebar' ? 'top' : 'bottom'} className={variant === 'sidebar' ? 'w-[var(--radix-dropdown-menu-trigger-width)]' : undefined}>
        <DropdownMenuLabel>
          <span className="block truncate text-sm font-medium text-foreground">{user?.name}</span>
          <span className="block truncate">{user?.isDemo ? 'Sample account' : user?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/settings')}>
          <Settings /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onFeedback}>
          <MessageSquareHeart /> Send feedback
        </DropdownMenuItem>
        <DropdownMenuItem
          destructive
          onSelect={async () => {
            try {
              await signOut();
              navigate('/login');
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function VerifyEmailBanner() {
  const { user } = useAuth();
  const [sending, setSending] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(() => sessionStorage.getItem('sw-verify-dismissed') === '1');
  if (!user || user.emailVerified || dismissed) return null;
  return (
    <Alert
      tone="info"
      className="mb-6"
      action={
        <div className="flex shrink-0 items-start gap-1">
          <Button
            size="sm"
            variant="outline"
            loading={sending}
            onClick={async () => {
              setSending(true);
              try {
                await api('/auth/resend-verification', { method: 'POST' });
                toast.success('Verification email sent');
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setSending(false);
              }
            }}
          >
            Resend
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              sessionStorage.setItem('sw-verify-dismissed', '1');
              setDismissed(true);
            }}
          >
            Dismiss
          </Button>
        </div>
      }
    >
      Please verify your email address ({user.email}). Check your inbox for the link.
    </Alert>
  );
}

function MobileNav({ onMore }: { onMore: () => void }) {
  const { openQuickAdd } = useQuickAdd();
  const items = [
    { to: '/', label: 'Home', icon: LayoutDashboard },
    { to: '/transactions', label: 'Expenses', icon: Receipt },
  ];
  const items2 = [{ to: '/budget', label: 'Budget', icon: Wallet }];
  const link = (item: { to: string; label: string; icon: React.ElementType }) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) => cn('flex h-full flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'font-semibold text-iris-strong' : 'text-slate-500')}
    >
      <item.icon className="size-5" strokeWidth={1.75} aria-hidden />
      {item.label}
    </NavLink>
  );
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur-md md:hidden" aria-label="Mobile">
      <div className="flex h-16 items-stretch">
        {items.map(link)}
        <div className="flex flex-1 items-center justify-center">
          <button onClick={openQuickAdd} className="flex size-12 -translate-y-2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_20px_-8px_color-mix(in_srgb,var(--primary)_80%,transparent)] ring-4 ring-background transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" aria-label="Add expense">
            <Plus className="size-5" strokeWidth={2.25} />
          </button>
        </div>
        {items2.map(link)}
        <button onClick={onMore} className="flex h-full flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500">
          <Ellipsis className="size-5" strokeWidth={1.75} aria-hidden />
          More
        </button>
      </div>
    </nav>
  );
}

function ShellInner() {
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  const openFeedback = React.useCallback(() => setFeedbackOpen(true), []);
  const { data: unread } = useUnreadCount();
  const location = useLocation();
  React.useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh">
      {/* Desktop & tablet sidebar */}
      <aside className="sidebar-surface fixed inset-y-3 left-3 z-30 hidden w-60 flex-col rounded-3xl shadow-[0_20px_50px_-24px_rgba(61,18,54,0.6)] md:flex">
        <div className="flex h-20 shrink-0 items-center px-6">
          <Logo tone="light" />
        </div>
        <div className="flex flex-1 flex-col overflow-y-auto px-3 pb-3 [scrollbar-color:rgba(255,255,255,0.15)_transparent] [scrollbar-width:thin]">
          <NavList unread={unread} />
          <AiPromo />
        </div>
        <div className="border-t border-sidebar-border p-2">
          <UserMenu variant="sidebar" onFeedback={openFeedback} />
        </div>
      </aside>

      <div className="md:pl-[264px]">
        {/* Three columns: logo (phones) · search centred · actions. Left and right share the spare width equally, so the search stays centred. */}
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 bg-background/80 px-4 backdrop-blur-md sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center sm:basis-0">
            <Logo className="md:hidden" />
          </div>
          <div className="flex justify-center sm:w-full sm:max-w-xl">
            <CommandMenu onFeedback={openFeedback} />
          </div>
          <div className="flex items-center justify-end gap-2 sm:flex-1 sm:basis-0">
            <ThemeToggle className="rounded-full border border-input bg-card shadow-card" />
            {/* On phones Settings lives in the account menu; showing it here too crowds out the logo. */}
            <Button variant="ghost" size="icon" asChild aria-label="Settings" title="Settings" className="hidden border border-input bg-card shadow-card md:inline-flex">
              <NavLink to="/settings" className={({ isActive }) => cn(isActive && 'bg-muted text-foreground')}>
                <Settings className="size-[18px]" />
              </NavLink>
            </Button>
            <Button variant="ghost" size="icon" asChild aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`} title="Notifications" className="border border-input bg-card shadow-card">
              <Link to="/notifications" className="relative">
                <Bell className="size-[18px]" />
                {!!unread && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-coral ring-2 ring-card" />}
              </Link>
            </Button>
            {/* Desktop has the account menu at the foot of the sidebar; only mobile (no sidebar) needs it here. */}
            <div className="md:hidden">
              <UserMenu onFeedback={openFeedback} />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1240px] px-4 pb-28 pt-4 sm:px-6 md:pb-14 lg:px-8 lg:pt-5">
          <DemoBanner />
          <VerifyEmailBanner />
          <Outlet />
        </main>
      </div>

      <MobileNav onMore={() => setMoreOpen(true)} />
      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent>
          <DialogTitle className="sr-only">Navigation</DialogTitle>
          <div className="pt-2">
            <NavList tone="light" onNavigate={() => setMoreOpen(false)} unread={unread} />
          </div>
        </DialogContent>
      </Dialog>
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      <SignInFeedbackPrompt />
    </div>
  );
}

export function AppShell() {
  return (
    <QuickAddProvider>
      <ShellInner />
    </QuickAddProvider>
  );
}
