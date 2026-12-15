import '@fontsource/special-elite';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import '@fontsource-variable/caveat';
import { ArrowDown, ArrowRight, ChartPie, CircleCheck, FileText, FlaskConical, Lock, Receipt, ShieldCheck, Star, Target, TrendingUp, Wallet } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { SLOGAN, Wordmark } from '@/components/brand';
import { SiteFooter } from '@/components/site-footer';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/features/auth/auth-context';
import { useStartDemo } from '@/features/demo/demo';
import { cn } from '@/lib/utils';

/**
 * Public landing page — a "payday payslip" printed on paper: typewriter type, rubber stamps,
 * a torn receipt and hand-written notes, in Walletwise's plum & coral. Follows the app theme
 * (paper by day, carbon paper by night). Every claim describes something the app actually does;
 * the receipt is labelled as an example.
 */
export function LandingPage() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  React.useEffect(() => {
    document.title = 'Walletwise — Every rupee of your salary, planned';
  }, []);

  return (
    <div className="paper-site min-h-dvh overflow-x-clip">
      <SiteNav signedIn={signedIn} />
      <main>
        <Hero signedIn={signedIn} />
        <TapeStrip />
        <Features />
        <HowItWorks />
        <AssistantBand />
        <Principles />
        <FinalCta signedIn={signedIn} />
      </main>
      <SiteFooter className="mx-auto max-w-[1240px] border-t-2 border-dashed border-[var(--rule)] px-5 py-10 text-[var(--ink-soft)] sm:px-8" />
    </div>
  );
}

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#assistant', label: 'Assistant' },
  { href: '#principles', label: 'Principles' },
];

/** Shared button looks: ink-stamped boxes with an offset shadow. */
const btnPrimary =
  'hard-shadow inline-flex whitespace-nowrap h-14 items-center justify-center gap-3 bg-[var(--plum)] px-7 font-mono-type text-[15px] font-bold uppercase tracking-[0.18em] text-[var(--on-plum)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--stamp)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--paper)]';
const btnOutline =
  'inline-flex whitespace-nowrap h-14 items-center justify-center gap-3 border-2 border-[var(--ink)] px-7 font-mono-type text-[15px] font-bold uppercase tracking-[0.18em] text-[var(--ink)] transition-colors hover:bg-[var(--paper-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--stamp)]';

// ───────────────────────────── Nav ─────────────────────────────

/** The Walletwise mark inside a slightly crooked rubber stamp. */
function StampLogo({ className }: { className?: string }) {
  return (
    <span className={cn('stamp inline-flex size-11 shrink-0 -rotate-6 items-center justify-center text-[var(--stamp)]', className)} aria-hidden>
      <img src="/favicon.svg" alt="" className="size-7" />
    </span>
  );
}

function SiteNav({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-dashed border-[var(--rule)] bg-[var(--paper)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-20 max-w-[1240px] items-center gap-8 px-5 sm:px-8">
        <Link to="/welcome" className="flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--stamp)]">
          <span className="sr-only sm:hidden">Walletwise home</span>
          <StampLogo />
          <span className="hidden grid-cols-1 sm:grid">
            <Wordmark className="text-[28px]" />
            <span className="mt-1.5 whitespace-nowrap font-mono-type text-[11px] uppercase tracking-[0.16em] text-[var(--ink-soft)]">{SLOGAN}</span>
          </span>
        </Link>
        <nav className="mx-auto hidden items-center gap-6 xl:flex" aria-label="Page sections">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="whitespace-nowrap font-mono-type text-[13px] uppercase tracking-[0.14em] underline-offset-[6px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--stamp)]">
              {l.label}
            </a>
          ))}
          <Link to="/first-salary" className="whitespace-nowrap font-mono-type text-[13px] uppercase tracking-[0.14em] underline-offset-[6px] hover:underline">
            Students
          </Link>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-3 xl:ml-0">
          <ThemeToggle className="size-11 rounded-none border-2 border-[var(--rule)] bg-transparent text-[var(--ink)] hover:bg-[var(--paper-deep)]" />
          {signedIn ? (
            <Link to="/" className={cn(btnPrimary, 'h-11 px-5 text-[13px]')}>
              Open dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="hidden whitespace-nowrap px-1 font-mono-type text-[13px] font-bold uppercase tracking-[0.14em] underline-offset-[6px] hover:underline sm:inline">
                Log in
              </Link>
              <Link to="/register" className={cn(btnPrimary, 'h-11 px-5 text-[13px]')}>
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

// ───────────────────────────── Hero ─────────────────────────────

/** Look around a throwaway account full of sample data, no sign-up. */
function DemoLink() {
  const demo = useStartDemo();
  return (
    <button
      type="button"
      onClick={() => demo.mutate()}
      disabled={demo.isPending}
      className="basis-full text-left font-mono-type text-[13px] font-bold uppercase tracking-[0.14em] text-[var(--ink)] underline underline-offset-[6px] hover:text-[var(--stamp)] disabled:opacity-60"
    >
      {demo.isPending ? 'Setting up sample data…' : 'Or look around with sample data first'}
    </button>
  );
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const stats = [
    { value: '1,25,000', label: 'Indian grouping, ₹' },
    { value: 'Apr–Mar', label: 'Financial year views' },
    { value: '0', label: 'Payments made for you' },
    { value: 'CSV', label: 'Export any time' },
  ];
  return (
    <section className="mx-auto grid max-w-[1240px] items-center gap-16 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-12 lg:pb-28 lg:pt-20">
      <div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <span className="stamp inline-flex -rotate-3 items-center gap-1.5 px-2.5 py-1 text-[12px] text-[var(--stamp)]">
            <Star className="size-3.5" aria-hidden /> Payday · planned
          </span>
          <span className="font-mono-type text-[13px] uppercase tracking-[0.22em] text-[var(--ink-soft)]">A monthly salary planner, made for ₹</span>
        </div>

        <h1 className="font-type mt-8 text-[clamp(3rem,6.6vw,5.9rem)] leading-[1.02] tracking-[-0.01em]">
          Every rupee of your salary, finally{' '}
          <span className="font-hand inline-block -rotate-3 text-[0.82em] font-semibold text-[var(--stamp)]">planned.</span>
        </h1>

        <p className="mt-8 max-w-xl text-[19px] leading-relaxed text-[var(--ink-soft)]">
          Add your take-home pay, approve a plan built from your rent, EMIs, family support and goals, then track every expense against it, month after month.
        </p>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          {signedIn ? (
            <Link to="/" className={btnPrimary}>
              Open your dashboard <ArrowRight className="size-4" />
            </Link>
          ) : (
            <>
              <Link to="/register" className={btnPrimary}>
                Plan my salary <ArrowRight className="size-4" />
              </Link>
              <Link to="/login" className={btnOutline}>
                I have an account
              </Link>
            </>
          )}
          <span className="font-hand text-[22px] text-[var(--pen)]">free · set up in about a minute →</span>
          {!signedIn && <DemoLink />}
        </div>

        <dl className="mt-14 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="border-2 border-dashed border-[var(--rule)] bg-[var(--paper-deep)]/50 px-4 py-4">
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-type text-[26px] leading-none tabular">{s.value}</dd>
              <dd className="mt-2.5 font-mono-type text-[11px] uppercase leading-snug tracking-[0.16em] text-[var(--ink-soft)]">{s.label}</dd>
            </div>
          ))}
        </dl>
      </div>

      <PayslipReceipt />
    </section>
  );
}

function ReceiptLine({ label, value, strong, tone, note }: { label: string; value: string; strong?: boolean; tone?: 'good'; note?: string }) {
  return (
    <div>
      <div className={cn('flex items-baseline gap-2', strong ? 'text-[17px] font-bold' : 'text-[15px]')}>
        <span className="uppercase tracking-[0.12em]">{label}</span>
        <span className="leader" aria-hidden />
        <span className={cn('tabular', tone === 'good' && 'font-bold text-[var(--sage-ink)]')}>{value}</span>
      </div>
      {note && <p className="font-hand -mt-0.5 text-[19px] leading-tight text-[var(--pen)]">{note}</p>}
    </div>
  );
}

/** Hero illustration: one month's salary, printed as an itemised payslip. Example numbers, clearly labelled. */
function PayslipReceipt() {
  return (
    <figure className="relative mx-auto w-full max-w-[430px] rotate-[1.5deg]" aria-label="Example: a ₹42,500 salary planned in full">
      <span className="paper-tape absolute -left-2 -top-4 z-10 sm:-left-5 inline-flex -rotate-6 items-center gap-1.5 px-3 py-1.5 font-mono-type text-[12px] font-bold uppercase tracking-[0.18em] text-[var(--stamp)]" aria-hidden>
        <Star className="size-3.5" /> Sample month
      </span>
      <div className="[filter:drop-shadow(0_18px_28px_rgba(43,20,38,0.18))]">
        <div className="receipt-edges receipt-paper px-8 pb-12 pt-12 font-mono-type sm:px-10">
          <p className="font-type text-center text-[26px] tracking-[0.22em]" role="img" aria-label="Walletwise"><span aria-hidden>WALLETWI<span className="text-[var(--brand-green)]">$</span>E</span></p>
          <p className="mt-1 text-center text-[12px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">Payslip plan · December</p>
          <div className="my-5 border-t-2 border-dashed border-[var(--rule)]" />

          <ReceiptLine label="Take-home" value="₹42,500" strong />
          <div className="my-4 border-t border-dashed border-[var(--rule)]" />
          <div className="grid gap-3">
            <ReceiptLine label="Rent, EMI & family" value="₹19,500" note="paid first" />
            <ReceiptLine label="Everyday spending" value="₹8,100" />
            <ReceiptLine label="Savings & goals" value="₹11,000" />
            <ReceiptLine label="Investments" value="₹1,000" />
          </div>
          <div className="my-4 border-t border-dashed border-[var(--rule)]" />
          <ReceiptLine label="Unallocated" value="₹2,900" tone="good" />
          <div className="mt-5 border-t-2 border-[var(--ink)]" />

          <div className="mt-5 flex items-end justify-between gap-4">
            <p className="font-hand text-[24px] leading-none text-[var(--pen)]">every rupee has a job.</p>
            <span className="stamp -rotate-[8deg] px-2.5 py-1 text-[13px] text-[var(--sage-ink)]">Planned</span>
          </div>
          <p className="mt-7 text-center text-[11px] uppercase tracking-[0.3em] text-[var(--ink-soft)]">★ Example numbers ★</p>
        </div>
      </div>
      <span className="paper-tape absolute -bottom-3 -right-1 z-10 sm:-right-4 inline-flex rotate-[5deg] items-center gap-1.5 px-3 py-1.5 font-mono-type text-[12px] font-bold uppercase tracking-[0.16em]" aria-hidden>
        <ShieldCheck className="size-3.5 text-[var(--sage-ink)]" /> Can’t move your money
      </span>
    </figure>
  );
}

// ───────────────────────────── Tape strip ─────────────────────────────

function TapeStrip() {
  const items = ['₹1,25,000, not 125,000', 'Calendar or April–March years', 'EMIs & family support first', 'Bank CSV import'];
  return (
    <section aria-label="Built for Indian salaries" className="border-y-2 border-dashed border-[var(--rule)] bg-[var(--paper-deep)]/60">
      <ul className="mx-auto flex max-w-[1240px] flex-col gap-x-8 gap-y-3 px-5 py-6 font-mono-type text-[12.5px] font-bold uppercase tracking-[0.1em] sm:flex-row sm:flex-wrap sm:justify-between sm:px-8">
        {items.map((t) => (
          <li key={t} className="flex items-center gap-2.5 whitespace-nowrap">
            <Star className="size-3 shrink-0 text-[var(--stamp)]" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ───────────────────────────── Sections ─────────────────────────────

function SectionIntro({ number, eyebrow, title, hand, body, className }: { number: string; eyebrow: string; title: string; hand?: string; body?: string; className?: string }) {
  return (
    <div className={cn('max-w-3xl', className)}>
      <p className="font-mono-type text-[13px] font-bold uppercase tracking-[0.24em] text-[var(--stamp)]">
        No. {number} — {eyebrow}
      </p>
      <h2 className="font-type mt-5 text-[clamp(2.4rem,4.8vw,4.2rem)] leading-[1.05]">
        {title}
        {hand && (
          <>
            {' '}
            <span className="font-hand inline-block -rotate-2 text-[0.85em] font-semibold text-[var(--stamp)]">{hand}</span>
          </>
        )}
      </h2>
      {body && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[var(--ink-soft)]">{body}</p>}
    </div>
  );
}

function Features() {
  const features = [
    { icon: Wallet, title: 'Budget planner', body: 'Suggested allocations from your income, commitments and lifestyle. Edit, then approve. Every approved plan is kept as a version.' },
    { icon: Receipt, title: 'Expense tracking', body: 'Log spending in seconds, mark recurring items, and filter by category, payment method or month.' },
    { icon: ChartPie, title: 'Planned vs actual', body: 'Watch each category fill up through the month, with clear “nearly used” and “over budget” signals.' },
    { icon: Target, title: 'Savings goals', body: 'Targets, monthly amounts and an estimated finish date, counted only from contributions you confirm.' },
    { icon: TrendingUp, title: 'Investments', body: 'Record SIPs, PPF deposits and other contributions alongside your budget, so the whole salary is accounted for.' },
    { icon: FlaskConical, title: 'What-if simulator', body: 'Try a raise, a rent change or a big purchase and compare it with your plan, without touching your real budget.' },
  ];
  return (
    <section id="features" className="scroll-mt-24">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 lg:py-32">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionIntro number="01" eyebrow="Features" title="One roll for the whole" hand="salary cycle." />
          <p className="max-w-sm text-lg text-[var(--ink-soft)] lg:pb-3">From the day pay lands to the last day of the month: plan it, spend it, and see where it went.</p>
        </div>
        <div className="mt-14 [filter:drop-shadow(0_14px_24px_rgba(43,20,38,0.12))]">
          <ul className="receipt-edges receipt-paper grid px-2 py-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f, i) => (
              <li key={f.title} className="relative border-dashed border-[var(--rule)] p-8 max-lg:[&:not(:last-child)]:border-b-2 sm:max-lg:odd:border-r-2 lg:[&:nth-child(-n+3)]:border-b-2 lg:[&:not(:nth-child(3n))]:border-r-2">
                <div className="flex items-start justify-between">
                  <span className="flex size-11 items-center justify-center border-2 border-[var(--ink)]">
                    <f.icon className="size-5" aria-hidden />
                  </span>
                  <span className="font-mono-type text-[13px] font-bold tracking-[0.2em] text-[var(--stamp)]">No. 0{i + 1}</span>
                </div>
                <h3 className="font-type mt-6 text-[24px]">{f.title}</h3>
                <p className="mt-2.5 text-[15.5px] leading-relaxed text-[var(--ink-soft)]">{f.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { title: 'Add your salary', body: 'Record take-home pay and any extra income for the month. Past months never change when your salary does.' },
    { title: 'Approve your budget', body: 'Commitments are reserved first, then savings and spending money are suggested. Adjust anything, then approve.' },
    { title: 'Track as you go', body: 'Log expenses and contributions. Your dashboard compares planned and actual as you go.' },
  ];
  return (
    <section id="how-it-works" className="scroll-mt-24 border-y-2 border-dashed border-[var(--rule)] bg-[var(--paper-deep)]/50">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 lg:py-32">
        <SectionIntro number="02" eyebrow="How it works" title="Three steps." hand="every month." body="No spreadsheets to maintain. The plan rolls forward with you, one month at a time." />
        <ol className="mt-16 grid gap-8 md:grid-cols-3 md:gap-6">
          {steps.map((s, i) => (
            <li key={s.title} className={cn('hard-shadow relative border-2 border-[var(--ink)] bg-[var(--receipt)] p-8', i === 1 ? 'md:rotate-[0.6deg]' : 'md:-rotate-[0.6deg]')}>
              <div className="flex items-center justify-between border-b-2 border-dashed border-[var(--rule)] pb-5">
                <span className="font-type text-[64px] leading-none text-[var(--plum)]">0{i + 1}</span>
                <span className="font-mono-type text-[12px] font-bold uppercase tracking-[0.22em] text-[var(--ink-soft)]">Step {i + 1} of 3</span>
              </div>
              <h3 className="font-type mt-6 text-[24px]">{s.title}</h3>
              <p className="mt-2.5 text-[15.5px] leading-relaxed text-[var(--ink-soft)]">{s.body}</p>
              {i < steps.length - 1 && (
                <span className="font-hand absolute -right-5 top-1/2 z-10 hidden -translate-y-1/2 rotate-[-8deg] text-[26px] text-[var(--pen)] md:block" aria-hidden>
                  →
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function AssistantBand() {
  return (
    <section id="assistant" className="scroll-mt-24">
      <div className="mx-auto grid max-w-[1240px] items-center gap-14 px-5 py-24 sm:px-8 lg:grid-cols-2 lg:py-32">
        <div>
          <SectionIntro
            number="03"
            eyebrow="Walletwise AI"
            title="Ask your money a"
            hand="straight question."
            body="The assistant looks up your salary, budget, expenses and goals before it answers. It doesn’t guess numbers, and it can’t move money or change your records."
          />
          <ul className="mt-8 grid gap-3 font-mono-type text-[16px]">
            {['How much money do I have left?', 'Which category am I overspending on?', 'How can I save ₹5,000 every month?'].map((q) => (
              <li key={q} className="flex items-center gap-3">
                <ArrowRight className="size-4 shrink-0 text-[var(--stamp)]" aria-hidden />
                {q}
              </li>
            ))}
          </ul>
        </div>
        {/* Lined notebook page */}
        <figure
          className="relative -rotate-[0.8deg] border-2 border-[var(--ink)] bg-[var(--receipt)] p-7 pl-12 sm:p-9 sm:pl-16"
          style={{ backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 31px, var(--rule) 31px 32px)' }}
          aria-label="Example conversation with Walletwise AI"
        >
          <span className="absolute inset-y-0 left-8 w-px bg-[var(--stamp)]/50 sm:left-11" aria-hidden />
          <p className="font-mono-type text-[12px] font-bold uppercase tracking-[0.22em] text-[var(--ink-soft)]">You asked</p>
          <p className="font-type mt-2 text-[20px] leading-snug">Can I afford to spend ₹3,000 on shopping this month?</p>
          <p className="mt-7 font-mono-type text-[12px] font-bold uppercase tracking-[0.22em] text-[var(--ink-soft)]">Walletwise AI</p>
          <p className="mt-2 text-[16px] leading-[2rem]">
            You have <strong className="tabular">₹1,600</strong> left in Shopping & Personal and <strong className="tabular">₹2,900</strong> unallocated. Spending ₹3,000 would use all of Shopping plus ₹1,400 of your unallocated money:
            possible, but it leaves a thin buffer for the rest of the month.
          </p>
          <figcaption className="font-hand mt-5 text-[21px] text-[var(--pen)]">example conversation, for illustration</figcaption>
        </figure>
      </div>
    </section>
  );
}

function Principles() {
  const items = [
    { icon: ShieldCheck, title: 'Savings mean saved', body: 'Leftover money isn’t mistaken for savings. Only contributions you confirm are counted.' },
    { icon: Lock, title: 'Budgets are versioned', body: 'Approved budgets are never edited in place. Changes create a new version, so your history stays honest.' },
    { icon: FileText, title: 'Your data, exportable', body: 'Download your expenses and reports as CSV whenever you like.' },
    { icon: CircleCheck, title: 'Guidance, not advice', body: 'Suggestions come from transparent rules. It’s budgeting help, not investment, tax or legal advice.' },
  ];
  return (
    <section id="principles" className="scroll-mt-24 border-t-2 border-dashed border-[var(--rule)]">
      <div className="mx-auto grid max-w-[1240px] gap-14 px-5 py-24 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-32">
        <SectionIntro number="04" eyebrow="Principles" title="Numbers you can" hand="trust." body="A budget is only useful if it tells you the truth. These rules are built into how Walletwise counts." className="lg:sticky lg:top-32 lg:self-start" />
        <ul className="grid gap-x-6 gap-y-10 pt-4 sm:grid-cols-2">
          {items.map((it, i) => (
            <li key={it.title} className={cn('relative border border-[var(--rule)] bg-[var(--receipt)] p-7 pt-9 shadow-[0_10px_20px_-14px_rgba(43,20,38,0.35)]', i % 2 ? 'rotate-[0.8deg]' : '-rotate-[0.8deg]')}>
              <span className={cn('paper-tape absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2', i % 2 ? 'rotate-[3deg]' : '-rotate-[4deg]')} aria-hidden />
              <it.icon className="size-7 text-[var(--plum)]" aria-hidden />
              <h3 className="font-type mt-5 text-[22px]">{it.title}</h3>
              <p className="mt-2 text-[15.5px] leading-relaxed text-[var(--ink-soft)]">{it.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function FinalCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
      <div className="bg-[var(--plum)] p-3 text-[var(--on-plum)]">
        <div className="flex flex-col items-start gap-10 border-2 border-dashed border-current/40 px-7 py-14 sm:px-12 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono-type text-[13px] font-bold uppercase tracking-[0.24em] opacity-75">No. 05 — Your turn</p>
            <h2 className="font-type mt-4 max-w-2xl text-[clamp(2.4rem,5vw,4.4rem)] leading-[1.05]">
              Next payday, <span className="font-hand inline-block -rotate-2 text-[0.85em] font-semibold">have a plan.</span>
            </h2>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-3">
            <Link
              to={signedIn ? '/' : '/register'}
              className="inline-flex h-14 items-center gap-3 bg-[var(--on-plum)] px-8 font-mono-type text-[15px] font-bold uppercase tracking-[0.18em] text-[var(--plum)] shadow-[4px_4px_0_0_rgba(0,0,0,0.35)] transition-transform hover:-translate-x-px hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--on-plum)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--plum)]"
            >
              {signedIn ? 'Open your dashboard' : 'Create your account'} <ArrowDown className="size-4 -rotate-90" />
            </Link>
            <p className="font-hand text-[21px] opacity-85">set up takes about a minute</p>
          </div>
        </div>
      </div>
    </section>
  );
}
