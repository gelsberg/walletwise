import { ArrowRight, BedDouble, ChevronDown, ChevronRight, CircleCheck, HeartHandshake, Home, PiggyBank, Sprout, TrendingUp } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { BrandMark, Wordmark } from '@/components/brand';
import { Logo } from '@/components/layout/app-shell';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/utils';

/**
 * Audience page for students and first jobbers.
 * The plan shown is the budget engine's documented example output (docs/BUDGET_ENGINE.md),
 * so every number here is something Walletwise actually produces for that profile.
 */
const EXAMPLE = {
  takeHome: 33000,
  profile: 'Hostel living, ₹5,000 hostel fees, ₹2,000 family support, ₹1,000 electricity, public transport, stable salary.',
  rows: [
    { label: 'Rent / Hostel', amount: 5000, note: 'Mandatory' },
    { label: 'Family Support', amount: 2000, note: 'Mandatory' },
    { label: 'Bills & Utilities', amount: 1000, note: 'Mandatory' },
    { label: 'Food & Groceries', amount: 1300, note: 'Mess included with hostel' },
    { label: 'Transportation', amount: 1300, note: 'Essential' },
    { label: 'Mobile & Internet', amount: 400, note: 'Essential' },
    { label: 'Emergency Savings', amount: 6600, note: 'Saved first' },
    { label: 'Investment Contribution', amount: 1100, note: 'Small start while the emergency fund grows' },
    { label: 'Entertainment', amount: 1500, note: '' },
    { label: 'Shopping & Personal', amount: 1700, note: '' },
    { label: 'Other Expenses', amount: 1100, note: 'Buffer' },
  ],
  unallocated: 10000,
};
const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function FirstSalaryPage() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  React.useEffect(() => {
    document.title = 'Walletwise for students & first jobbers';
  }, []);
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <TopNav signedIn={signedIn} />
      <Breadcrumbs />
      <main>
        <Hero signedIn={signedIn} />
        <OfferBand signedIn={signedIn} />
        <StudentFeatures />
      </main>
      <Footer />
    </div>
  );
}

// ───────────────────────────── Nav & breadcrumbs ─────────────────────────────

function TopNav({ signedIn }: { signedIn: boolean }) {
  const links = [
    { to: '/welcome#features', label: 'Features' },
    { to: '/first-salary', label: 'Students & first jobbers', active: true },
    { to: '/welcome#how-it-works', label: 'How it works' },
    { to: '/welcome#assistant', label: 'AI assistant' },
  ];
  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-5 px-5 sm:px-8">
        <Logo />
        <span className="hidden h-6 w-px bg-border lg:block" aria-hidden />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {links.map((l) => (
            <Link
              key={l.label}
              to={l.to}
              aria-current={l.active ? 'page' : undefined}
              className={cn(
                'relative rounded-md px-3 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground',
                l.active && 'text-foreground after:absolute after:inset-x-3 after:-bottom-[11px] after:h-0.5 after:rounded-full after:bg-iris-strong',
              )}
            >
              {l.label}
            </Link>
          ))}
          <Button asChild size="sm" className="ml-2 h-8 rounded-full px-4">
            <Link to={signedIn ? '/' : '/register'}>{signedIn ? 'Dashboard' : 'Get started'}</Link>
          </Button>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          {!signedIn && (
            <Button asChild variant="ghost" size="sm">
              <Link to="/login">Log in</Link>
            </Button>
          )}
          <Button asChild size="sm" className="h-8 rounded-full px-4 lg:hidden">
            <Link to={signedIn ? '/' : '/register'}>{signedIn ? 'Dashboard' : 'Get started'}</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

function Breadcrumbs() {
  return (
    <nav aria-label="Breadcrumb" className="border-b bg-card">
      <ol className="mx-auto flex h-10 max-w-[1280px] items-center gap-2 px-5 text-xs text-muted-foreground sm:px-8">
        <li>
          <Link to="/welcome" className="hover:text-foreground hover:underline">
            Home
          </Link>
        </li>
        <li aria-hidden>/</li>
        <li>
          <Link to="/welcome#features" className="hover:text-foreground hover:underline">
            Walletwise
          </Link>
        </li>
        <li aria-hidden>/</li>
        <li aria-current="page" className="font-semibold text-foreground">
          Students & first jobbers
        </li>
      </ol>
    </nav>
  );
}

// ───────────────────────────── Hero ─────────────────────────────

function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="relative overflow-hidden bg-[#2a1868] text-white">
      {/* Warm, photographic-feeling backdrop: violet base with a peach glow from the left */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(70% 90% at 18% 55%, rgba(255,184,150,0.55) 0%, rgba(214,120,150,0.28) 35%, transparent 70%), linear-gradient(100deg, #3b2287 0%, #2a1868 55%, #22125a 100%)',
        }}
        aria-hidden
      />
      <div className="relative mx-auto grid max-w-[1280px] items-center lg:min-h-[520px] lg:grid-cols-[1.05fr_1fr]">
        <HeroScene />
        <div className="relative z-10 px-5 pb-14 pt-4 sm:px-8 lg:py-16 lg:pl-4 lg:pr-12">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-[28px] italic leading-none text-white/95 sm:text-[34px]" style={{ fontVariationSettings: "'SOFT' 100, 'WONK' 1" }}>
            Your first salary
            <span className="flex items-center gap-3 whitespace-nowrap">
              <span className="font-sans text-xl not-italic text-white/70" aria-hidden>
                ×
              </span>
              <span className="flex items-center gap-2 font-sans text-2xl font-bold not-italic tracking-[-0.02em]">
                <BrandMark className="size-8" /> <Wordmark tone="light" className="text-[26px]" />
              </span>
            </span>
          </p>
          <h1 className="mt-6 font-sans text-[30px] font-extrabold leading-[1.12] tracking-[-0.02em] text-white sm:text-[38px]" style={{ fontFamily: 'var(--font-sans)' }}>
            Students and first jobbers: give your first salary a plan.
          </h1>
          <p className="mt-4 max-w-lg text-[15px] font-semibold leading-relaxed text-white/90">
            Built for hostel fees, family support and stipend-sized budgets. Commitments are reserved first, then Walletwise suggests a safe start for savings.
          </p>
          <p className="mt-4 text-sm text-white/85">
            <span className="font-bold text-white">{fmt(6600)}/mo</span> to emergency savings on a {fmt(EXAMPLE.takeHome)} take-home in our example.{' '}
            <a href="#example-plan" className="font-semibold underline underline-offset-2 hover:text-white">
              See the plan
            </a>
            .
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Button asChild variant="outline" className="h-11 rounded-full border-2 border-white bg-transparent px-7 text-[15px] font-bold text-white hover:bg-white/10 hover:text-white">
              <a href="#example-plan">See example plan</a>
            </Button>
            <Button asChild className="h-11 rounded-full bg-white px-7 text-[15px] font-bold text-[#2a1868] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] hover:bg-white/90">
              <Link to={signedIn ? '/' : '/register'}>{signedIn ? 'Open dashboard' : 'Get started'}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Illustrated scene in place of a photograph: a payslip, the approved plan and a hostel key tag.
 * Drop a licensed photo into the same slot later if you have one.
 */
function HeroScene() {
  return (
    <div
      className="relative overflow-hidden [mask-image:linear-gradient(to_bottom,#000_75%,transparent)] h-[430px] sm:h-[440px] lg:h-full lg:min-h-[520px] lg:[mask-image:linear-gradient(to_right,#000_72%,transparent)]"
      aria-hidden
    >
      {/* soft light; the mask fades the scene into the hero like a photo edge */}
      <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_45%_45%,rgba(255,214,190,0.35),transparent_70%)]" />

      {/* Payslip */}
      <div className="absolute left-[8%] top-[12%] w-[min(340px,62%)] -rotate-[7deg] rounded-2xl bg-[#fff8f2] p-5 text-[#2a1868] shadow-[0_40px_70px_-30px_rgba(20,8,50,0.8)] sm:p-6">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.22em] text-[#2a1868]/60">
          <span>Payslip</span>
          <span>December</span>
        </div>
        <div className="mt-4 grid gap-2">
          {[78, 64, 70, 52].map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <span className="h-2 rounded-full bg-[#2a1868]/12" style={{ width: `${w}%` }} />
              <span className="h-2 w-10 rounded-full bg-[#2a1868]/15" />
            </div>
          ))}
        </div>
        <div className="mt-5 border-t border-dashed border-[#2a1868]/25 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2a1868]/60">Net pay</p>
          <p className="figure text-4xl font-semibold sm:text-5xl">{fmt(EXAMPLE.takeHome)}</p>
        </div>
      </div>

      {/* Approved plan card */}
      <div className="absolute bottom-[5%] right-[5%] w-[min(300px,62%)] rotate-[4deg] lg:bottom-[10%] lg:left-[34%] lg:right-auto rounded-2xl border border-white/15 bg-white/95 p-4 text-[#211747] shadow-[0_40px_70px_-30px_rgba(20,8,50,0.9)] backdrop-blur sm:p-5">
        <p className="flex items-center gap-1.5 text-xs font-bold text-[#047857]">
          <CircleCheck className="size-4" /> Plan approved
        </p>
        <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          <span className="h-full w-[26%] bg-[#352078]" />
          <span className="h-full w-[12%] bg-[#6d45d8]" />
          <span className="h-full w-[23%] bg-[#059669]" />
          <span className="h-full w-[9%] bg-[#0ea5e9]" />
          <span className="h-full flex-1 bg-[#e8e1ff]" />
        </div>
        <ul className="mt-3 grid gap-1.5 text-[13px]">
          {[
            ['Hostel', 5000],
            ['Emergency savings', 6600],
            ['Family support', 2000],
          ].map(([k, v]) => (
            <li key={k} className="flex justify-between">
              <span className="text-[#746b8b]">{k}</span>
              <span className="tabular font-bold">{fmt(v as number)}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Hostel key tag */}
      <div className="absolute right-[16%] top-[16%] hidden rotate-[10deg] flex-col items-center sm:flex">
        <span className="h-10 w-px bg-white/40" />
        <span className="flex size-20 items-center justify-center rounded-full border-4 border-[#ffd2bd] bg-[#ffb896] text-[#2a1868] shadow-[0_20px_40px_-16px_rgba(20,8,50,0.8)]">
          <BedDouble className="size-8" />
        </span>
        <span className="mt-2 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white backdrop-blur">Hostel / PG</span>
      </div>
    </div>
  );
}

// ───────────────────────────── Offer band ─────────────────────────────

function OfferBand({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = React.useState(false);
  const saved = 6600;
  const invested = 1100;
  return (
    <section id="example-plan" className="scroll-mt-28 bg-muted/70">
      <div className="mx-auto grid max-w-[1280px] items-start gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div className="lg:sticky lg:top-32 lg:pt-6">
          <h2 className="font-sans text-[26px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[30px]" style={{ fontFamily: 'var(--font-sans)' }}>
            The budget planner that gets hostel life. And first jobs.
          </h2>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            Choose <strong className="text-foreground">Student</strong> and <strong className="text-foreground">Hostel / PG</strong> when you set up, and your plan adapts — hostel or PG fees become a fixed commitment, food assumes the mess, and investing starts smaller while you build an emergency fund.
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-6 shadow-[0_18px_40px_-28px_rgba(37,20,92,0.45)] sm:p-7">
          <h3 className="text-xl font-extrabold tracking-[-0.01em] sm:text-[22px]">A {fmt(EXAMPLE.takeHome)} first salary, planned.</h3>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[15px]">
                <span className="figure text-2xl font-semibold">{fmt(saved)}</span>
                <span className="font-semibold">/mo saved</span>
                <span className="mx-2 text-muted-foreground">·</span>
                <span className="font-semibold">{fmt(invested)}/mo invested</span>
              </p>
              <p className="mt-1 text-sm text-muted-foreground">Plus {fmt(EXAMPLE.unallocated)} left flexible after every commitment and category.</p>
            </div>
            <Button asChild className="h-9 rounded-full px-5">
              <Link to={signedIn ? '/budget' : '/register'}>{signedIn ? 'Plan mine' : 'Get started'}</Link>
            </Button>
          </div>
          <p className="mt-4 text-sm">
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="example-rows" className="inline-flex items-center gap-1 font-semibold text-iris-strong hover:underline">
              {open ? 'Hide' : 'See'} the full plan <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
            </button>
            <span className="mx-2 text-border" aria-hidden>
              |
            </span>
            <Link to="/welcome#how-it-works" className="font-semibold text-iris-strong hover:underline">
              How budgets are built
            </Link>
          </p>
          {open && (
            <div id="example-rows" className="mt-4 border-t pt-4">
              <p className="text-xs text-muted-foreground">{EXAMPLE.profile}</p>
              <ul className="mt-3 divide-y text-sm">
                {EXAMPLE.rows.map((r) => (
                  <li key={r.label} className="flex items-baseline justify-between gap-4 py-2">
                    <span>
                      <span className="font-medium">{r.label}</span>
                      {r.note && <span className="ml-2 text-xs text-muted-foreground">{r.note}</span>}
                    </span>
                    <span className="tabular font-semibold">{fmt(r.amount)}</span>
                  </li>
                ))}
                <li className="flex items-baseline justify-between gap-4 py-2 font-bold">
                  <span>Unallocated (flexible)</span>
                  <span className="tabular">{fmt(EXAMPLE.unallocated)}</span>
                </li>
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">Output of Walletwise’s budget engine for this profile. Your plan depends on your own income and commitments.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ───────────────────────────── Features ─────────────────────────────

function StudentFeatures() {
  const items = [
    { icon: Home, title: 'Hostel & PG fees, handled', body: 'Add them once as a commitment. They’re reserved before anything else, every month.' },
    { icon: HeartHandshake, title: 'Family support comes first', body: 'Money you send home is planned up front — not squeezed from what’s left.' },
    { icon: PiggyBank, title: 'Emergency fund before investing', body: 'Savings target about six months of essentials; investing stays small until there’s a cushion.' },
    { icon: Sprout, title: 'A gentle start to investing', body: 'Students get a smaller suggested share, and tiny amounts below a typical ₹500 SIP are skipped.' },
  ];
  return (
    <section className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8 lg:py-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="text-[26px] font-extrabold tracking-[-0.02em] sm:text-[30px]" style={{ fontFamily: 'var(--font-sans)' }}>
          Made for student life.
        </h2>
        <Link to="/welcome#features" className="inline-flex items-center gap-1 text-sm font-semibold text-iris-strong hover:underline">
          All features <ChevronRight className="size-4" />
        </Link>
      </div>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((i) => (
          <li key={i.title} className="flex flex-col rounded-2xl border bg-card p-6">
            <span className="flex size-11 items-center justify-center rounded-xl bg-iris-soft text-iris-strong">
              <i.icon className="size-5" aria-hidden />
            </span>
            <h3 className="mt-5 font-bold">{i.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{i.body}</p>
          </li>
        ))}
      </ul>
      <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl brand-surface px-6 py-6 sm:flex-row sm:items-center sm:px-8">
        <p className="flex items-center gap-3 text-lg font-bold">
          <TrendingUp className="size-5 text-iris" aria-hidden /> Your first salary is the best time to start.
        </p>
        <Button asChild variant="accent" className="rounded-full px-6">
          <Link to="/register">
            Create your account <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>Budgeting guidance only — not investment, tax or legal advice.</p>
        <div className="flex gap-5 font-semibold">
          <Link to="/welcome" className="hover:text-foreground">
            Home
          </Link>
          <Link to="/login" className="hover:text-foreground">
            Log in
          </Link>
        </div>
      </div>
    </footer>
  );
}
