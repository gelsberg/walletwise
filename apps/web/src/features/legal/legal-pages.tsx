import { ArrowLeft, Clock, Cookie, KeyRound, Mail, MapPin, MessageSquareHeart, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/layout/app-shell';
import { SiteFooter } from '@/components/site-footer';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-context';
import { FeedbackDialog } from '@/features/feedback/feedback-dialog';
import { privacyContactEmail, SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

// ───────────────────────────── shared layout ─────────────────────────────

function LegalLayout({ title, intro, updated, children }: { title: string; intro?: React.ReactNode; updated?: boolean; children: React.ReactNode }) {
  const { user } = useAuth();
  React.useEffect(() => {
    document.title = `${title} · Walletwise`;
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-5 sm:px-8">
          <Logo />
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to={user ? '/' : '/welcome'}><ArrowLeft /> {user ? 'Back to app' : 'Home'}</Link>
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <h1 className="font-display text-[32px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[40px]">{title}</h1>
        {updated && <p className="mt-2 text-[13px] text-muted-foreground">Last updated {SITE.policiesUpdated}</p>}
        {intro && <div className="mt-4 max-w-2xl text-[16px] leading-relaxed text-muted-foreground">{intro}</div>}
        <div className="mt-10">{children}</div>
      </main>
      <SiteFooter className="mx-auto max-w-4xl border-t border-border/70 px-5 py-8 sm:px-8" />
    </div>
  );
}

/** Contents list + numbered sections for the two policies. */
function PolicyBody({ sections }: { sections: { id: string; title: string; body: React.ReactNode }[] }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[13rem_1fr]">
      <nav aria-label="On this page" className="hidden lg:block">
        <ol className="sticky top-24 grid gap-1 border-l border-border text-[13px]">
          {sections.map((s, i) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="-ml-px block border-l border-transparent py-1 pl-3 text-muted-foreground hover:border-iris-strong hover:text-foreground">
                {i + 1}. {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="grid gap-9">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="scroll-mt-24">
            <h2 className="font-display text-[20px] font-bold tracking-[-0.015em]">
              <span className="mr-2 text-iris-strong">{i + 1}.</span>
              {s.title}
            </h2>
            <div className="mt-3 grid gap-3 text-[15px] leading-relaxed text-foreground/90 [&_a]:font-medium [&_a]:text-iris-strong [&_a]:underline-offset-4 hover:[&_a]:underline [&_li]:pl-1 [&_strong]:font-semibold [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:pl-5">
              {s.body}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** A contact value from lib/site.ts. Hidden in production when empty; flagged in development so it gets filled in. */
function ContactValue({ value, field, href }: { value: string; field: string; href?: string }) {
  if (value) return href ? <a href={href}>{value}</a> : <span className="whitespace-pre-line">{value}</span>;
  if (!import.meta.env.DEV) return null;
  return (
    <span className="rounded-md border border-dashed border-amber-400 bg-amber-50 px-1.5 py-0.5 font-mono text-[12px] text-amber-800">
      not set: <code>{field}</code> in src/lib/site.ts
    </span>
  );
}

function PrivacyEmail() {
  if (privacyContactEmail) return <a href={`mailto:${privacyContactEmail}`}>{privacyContactEmail}</a>;
  return import.meta.env.DEV ? <ContactValue value="" field="privacyEmail / supportEmail" /> : <Link to="/contact">our contact page</Link>;
}

// ───────────────────────────── Privacy policy ─────────────────────────────

export function PrivacyPage() {
  const sections = [
    {
      id: 'who-we-are',
      title: 'Who we are',
      body: (
        <>
          <p>
            Walletwise is a personal budgeting app that helps you plan your salary, track spending and save towards goals.
            {SITE.operator && <> It is run by <strong>{SITE.operator}</strong>.</>} This policy explains what information Walletwise keeps, why, and the choices you have.
          </p>
          <p>For any privacy question, write to <PrivacyEmail />.</p>
        </>
      ),
    },
    {
      id: 'what-we-collect',
      title: 'What we collect',
      body: (
        <>
          <ul>
            <li><strong>Account details:</strong> your name, email address and password. The password is stored only as an Argon2id hash, so nobody (including us) can read it.</li>
            <li><strong>Money records you enter:</strong> salary and other income, budgets, expenses (amount, date, category, payment method and any description you type), recurring commitments, savings goals, investment contributions, and the assets and debts you add for your net worth (your own estimates), including rows from CSV files you import.</li>
            <li><strong>Profile and preferences:</strong> details you give during setup, such as date of birth, country, state, city, phone number and living situation (all optional except your name), plus currency, time zone, and your notification and AI settings. We use your date of birth only to work out your age group and to remind under-18s to plan with a parent or guardian.</li>
            <li><strong>Assistant conversations:</strong> the questions you ask Walletwise AI and its answers, but only while <em>Save chat history</em> is on.</li>
            <li><strong>Feedback</strong> you choose to send us.</li>
            <li><strong>Sign-in sessions:</strong> a record of each signed-in device with its browser name (user agent), so you can see and sign out devices in Settings › Security. We also keep a short description of the browser and system used at each sign-in (for example “Chrome on macOS”) to warn you about sign-ins from a new device.</li>
            <li><strong>Activity log:</strong> important account events, such as sign-ins, password changes, budget approvals, data exports and account deletion, kept to protect your account.</li>
          </ul>
          <p>
            <strong>What we don’t collect:</strong> Walletwise never connects to your bank, never asks for bank or card passwords, and contains no advertising or analytics trackers.
          </p>
        </>
      ),
    },
    {
      id: 'how-we-use-it',
      title: 'How we use it',
      body: (
        <ul>
          <li>To run the app: work out your budget, show your dashboard, reports and goal progress.</li>
          <li>To send emails you need: email verification and password reset. Alert emails are sent only if you turn on <em>Email important alerts</em>.</li>
          <li>To answer your questions in Walletwise AI (see the next section).</li>
          <li>To keep your account secure and investigate misuse.</li>
          <li>To improve Walletwise from the feedback you send.</li>
        </ul>
      ),
    },
    {
      id: 'walletwise-ai',
      title: 'Walletwise AI',
      body: (
        <>
          <p>
            The assistant can only read your own records, through fixed lookups on our server. It can’t move money or change your records.
          </p>
          <ul>
            <li><strong>Basic mode</strong> (when no AI service is set up): everything is answered on our server. Nothing is sent to anyone else.</li>
            <li><strong>AI mode:</strong> your question and the figures the assistant looks up to answer it (for example this month’s category totals) are sent to our AI provider to write the reply. The provider processes them to return the answer.</li>
            <li>Expense descriptions are included only while <em>Share expense descriptions</em> is on.</li>
            <li>You can turn the assistant off completely with <em>Enable Walletwise AI</em>. Budgeting and tracking keep working.</li>
          </ul>
          <p>All three switches are in <Link to="/settings?tab=privacy">Settings › Privacy &amp; AI</Link>.</p>
        </>
      ),
    },
    {
      id: 'sharing',
      title: 'Who we share it with',
      body: (
        <>
          <p>We don’t sell or rent your information, and we don’t share it for advertising. We only use service providers who help us run Walletwise:</p>
          <ul>
            <li>hosting and database providers, which store the app and your records;</li>
            <li>an email delivery provider, for verification, password-reset and alert emails;</li>
            <li>an AI provider, only when AI mode is on and you use the assistant.</li>
          </ul>
          <p>We may also disclose information if the law requires it, for example in response to a valid legal order.</p>
        </>
      ),
    },
    {
      id: 'retention',
      title: 'How long we keep it',
      body: (
        <ul>
          <li>Your account and records are kept for as long as you have an account.</li>
          <li>When you delete your account, your profile and all financial records are permanently deleted straight away. The activity log keeps the event itself, but it is no longer linked to you.</li>
          <li>Database backups are replaced on a rolling schedule, so deleted data disappears from backups within about two weeks.</li>
          <li>Sign-in sessions expire after 14 days, or immediately when you sign out.</li>
          <li>Deleted assistant conversations are removed at once. With <em>Save chat history</em> off, new conversations aren’t stored at all.</li>
        </ul>
      ),
    },
    {
      id: 'security',
      title: 'How we protect it',
      body: (
        <ul>
          <li>Passwords are hashed with Argon2id.</li>
          <li>Your session cookie can’t be read by scripts on the page, and changes to your data need an extra security token, which protects against cross-site attacks.</li>
          <li>Every request is checked so you can only ever see your own records, including through the assistant.</li>
          <li>Connections use HTTPS.</li>
        </ul>
      ),
    },
    {
      id: 'your-rights',
      title: 'Your choices and rights',
      body: (
        <>
          <ul>
            <li><strong>See and download your data:</strong> <Link to="/settings?tab=data">Settings › Your data</Link> exports everything Walletwise stores about you as a JSON file.</li>
            <li><strong>Correct it:</strong> edit any record, or your profile in Settings.</li>
            <li><strong>Delete it:</strong> delete single records, assistant conversations, or your whole account from Settings › Your data.</li>
            <li><strong>Control the assistant and notifications</strong> in Settings at any time.</li>
          </ul>
          <p>
            If you’re in India, the Digital Personal Data Protection Act, 2023 also lets you ask us about how your data is processed, nominate someone to act for you, and raise a grievance.
            {SITE.grievanceOfficer && <> Our grievance officer is <strong>{SITE.grievanceOfficer}</strong>.</>} Write to <PrivacyEmail />. If you’re not satisfied with our reply, you can approach the Data Protection Board of India.
          </p>
        </>
      ),
    },
    {
      id: 'children',
      title: 'Children',
      body: <p>Walletwise is meant for people aged 18 and over. If you believe a child has created an account, contact us and we’ll delete it.</p>,
    },
    {
      id: 'cookies',
      title: 'Cookies',
      body: (
        <p>
          We use one essential cookie to keep you signed in, and no tracking cookies. See the <Link to="/cookies">cookie policy</Link> for the details.
        </p>
      ),
    },
    {
      id: 'changes',
      title: 'Changes to this policy',
      body: <p>If we change this policy, we’ll update the date at the top. For important changes we’ll also tell you in the app or by email before they take effect.</p>,
    },
    {
      id: 'data-sources',
      title: 'Data sources',
      body: (
        <p>
          The country, state and city lists contain information from the{' '}
          <a href="https://github.com/dr5hn/countries-states-cities-database" target="_blank" rel="noreferrer">Countries States Cities Database</a>, made available under the{' '}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database License (ODbL)</a>. Phone numbers are checked with libphonenumber metadata.
        </p>
      ),
    },
    {
      id: 'contact',
      title: 'Contact',
      body: (
        <p>
          Questions or requests: <PrivacyEmail />. You can also find every way to reach us on the <Link to="/contact">contact page</Link>.
        </p>
      ),
    },
  ];

  return (
    <LegalLayout title="Privacy policy" updated intro="Your salary and spending are personal. Here’s exactly what Walletwise keeps, why, and how to control it.">
      <PolicyBody sections={sections} />
    </LegalLayout>
  );
}

// ───────────────────────────── Cookie policy ─────────────────────────────

const COOKIES = [{ name: 'sw_session', purpose: 'Keeps you signed in and links each request to your account.', duration: 'Up to 14 days, or until you sign out' }];

const BROWSER_STORAGE = [
  { name: 'sw-theme', purpose: 'Remembers light or dark mode.', duration: 'Until you clear it' },
  { name: 'sw-expenses-cols, sw-portfolio-category-cols', purpose: 'Remembers table column widths you set.', duration: 'Until you reset columns or clear it' },
  { name: 'sw-onboarding-…', purpose: 'Saves your progress through first-time setup.', duration: 'Removed when setup is finished' },
  { name: 'sw-feedback-ask', purpose: 'Decides whether to ask a quick feedback question after you sign in.', duration: 'Until you close the tab' },
  { name: 'sw-verify-dismissed', purpose: 'Hides the “verify your email” reminder after you close it.', duration: 'Until you close the tab' },
];

function StorageTable({ caption, rows }: { caption: string; rows: { name: string; purpose: string; duration: string }[] }) {
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-left text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/60 text-[13px] text-muted-foreground">
          <tr>
            <th scope="col" className="py-2.5 pl-5 pr-3 font-medium">Name</th>
            <th scope="col" className="px-3 py-2.5 font-medium">What it does</th>
            <th scope="col" className="py-2.5 pl-3 pr-5 font-medium">How long</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.name} className="align-top">
              <td className="py-3 pl-5 pr-3 font-mono text-[12.5px]">{r.name}</td>
              <td className="px-3 py-3">{r.purpose}</td>
              <td className="py-3 pl-3 pr-5 text-muted-foreground">{r.duration}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function CookiesPage() {
  const sections = [
    {
      id: 'summary',
      title: 'In short',
      body: (
        <ul>
          <li>Walletwise sets <strong>one cookie</strong>, and only to keep you signed in.</li>
          <li>There are <strong>no analytics, advertising or social-media cookies</strong>, and no third-party trackers. Fonts are served from our own site, not from an outside font service.</li>
          <li>Because the one cookie is strictly necessary, we don’t show a cookie banner. If we ever add optional cookies, we’ll ask you first.</li>
        </ul>
      ),
    },
    {
      id: 'cookies-we-use',
      title: 'The cookie we use',
      body: (
        <>
          <StorageTable caption="Cookies" rows={COOKIES} />
          <p className="text-[14px] text-muted-foreground">
            It’s a first-party cookie that scripts on the page can’t read (HttpOnly). It’s only sent to Walletwise (SameSite=Lax), and only over HTTPS in production. It contains a random token, not your personal details.
          </p>
        </>
      ),
    },
    {
      id: 'browser-storage',
      title: 'Settings saved in your browser',
      body: (
        <>
          <p>A few display preferences are saved in your browser’s local or session storage. They stay on your device, are never sent to us, and contain no financial data.</p>
          <StorageTable caption="Browser storage" rows={BROWSER_STORAGE} />
        </>
      ),
    },
    {
      id: 'offline',
      title: 'Offline and installed app',
      body: <p>If you install Walletwise on your phone or computer, your browser keeps a copy of the app’s code (not your records) so it opens quickly. It’s updated automatically and removed when you uninstall the app or clear site data.</p>,
    },
    {
      id: 'control',
      title: 'How to control them',
      body: (
        <ul>
          <li>Signing out deletes the session cookie straight away.</li>
          <li>You can clear cookies and site data for Walletwise in your browser settings at any time. This signs you out and resets your display preferences.</li>
          <li>If you block the session cookie, you won’t be able to sign in.</li>
        </ul>
      ),
    },
    {
      id: 'contact',
      title: 'Questions',
      body: (
        <p>
          Read the <Link to="/privacy">privacy policy</Link> for how we handle your information, or write to <PrivacyEmail />.
        </p>
      ),
    },
  ];

  return (
    <LegalLayout title="Cookie policy" updated intro="Short version: one cookie to keep you signed in, nothing that tracks you.">
      <PolicyBody sections={sections} />
    </LegalLayout>
  );
}

// ───────────────────────────── Contact ─────────────────────────────

function ContactCard({ icon: Icon, title, children, className }: { icon: React.ElementType; title: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn('flex-row items-start gap-4 p-5', className)}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-iris-soft text-iris-strong" aria-hidden>
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 text-[15px] [&_a]:font-semibold [&_a]:text-iris-strong [&_a]:underline-offset-4 hover:[&_a]:underline">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        <div className="mt-1 break-words">{children}</div>
      </div>
    </Card>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  const dev = import.meta.env.DEV;
  const show = (value: string) => Boolean(value) || dev;

  return (
    <LegalLayout title="Contact us" intro="Questions about your budget, a bug, or a privacy request — we read every message.">
      <div className="grid gap-4 sm:grid-cols-2">
        {show(SITE.supportEmail) && (
          <ContactCard icon={Mail} title="Email support">
            <ContactValue value={SITE.supportEmail} field="supportEmail" href={`mailto:${SITE.supportEmail}`} />
          </ContactCard>
        )}
        {show(SITE.phone) && (
          <ContactCard icon={Phone} title="Phone">
            <ContactValue value={SITE.phone} field="phone" href={`tel:${SITE.phone.replace(/[^\d+]/g, '')}`} />
          </ContactCard>
        )}
        {show(SITE.supportHours) && (
          <ContactCard icon={Clock} title="Support hours">
            <ContactValue value={SITE.supportHours} field="supportHours" />
          </ContactCard>
        )}
        {show(SITE.address) && (
          <ContactCard icon={MapPin} title="Postal address">
            <ContactValue value={SITE.address} field="address" />
          </ContactCard>
        )}
        {show(privacyContactEmail) && (
          <ContactCard icon={ShieldCheck} title="Privacy & data requests">
            <ContactValue value={privacyContactEmail} field="privacyEmail" href={`mailto:${privacyContactEmail}`} />
          </ContactCard>
        )}
        {show(SITE.grievanceOfficer) && (
          <ContactCard icon={UserCheck} title="Grievance officer (India)">
            <ContactValue value={SITE.grievanceOfficer} field="grievanceOfficer" />
          </ContactCard>
        )}
      </div>

      <Card className="mt-6 flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text" aria-hidden>
            <MessageSquareHeart className="size-[18px]" />
          </span>
          <div>
            <h2 className="font-display text-[17px] font-bold">Message us from the app</h2>
            <p className="mt-0.5 text-[14px] text-muted-foreground">
              {user ? 'The quickest way to reach us. Your message goes straight to the team.' : 'Signed-in users can send us a message directly from the app.'}
            </p>
          </div>
        </div>
        {user ? (
          <Button onClick={() => setFeedbackOpen(true)}><MessageSquareHeart /> Send a message</Button>
        ) : (
          <Button asChild variant="outline"><Link to="/login">Sign in</Link></Button>
        )}
      </Card>

      <h2 className="mt-12 font-display text-[20px] font-bold">Quick help</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          { icon: KeyRound, title: 'Forgot your password?', to: '/forgot-password', label: 'Reset it' },
          { icon: ShieldCheck, title: 'Download or delete your data', to: '/settings?tab=data', label: 'Open Settings' },
          { icon: Cookie, title: 'How we use cookies', to: '/cookies', label: 'Cookie policy' },
        ].map((q) => (
          <li key={q.title}>
            <Link to={q.to} className="group flex h-full flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-card transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <q.icon className="size-5 text-iris-strong" aria-hidden />
              <span className="mt-3 text-[15px] font-semibold">{q.title}</span>
              <span className="mt-1 text-[13px] font-medium text-iris-strong group-hover:underline">{q.label} →</span>
            </Link>
          </li>
        ))}
      </ul>

      {user && <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />}
    </LegalLayout>
  );
}
