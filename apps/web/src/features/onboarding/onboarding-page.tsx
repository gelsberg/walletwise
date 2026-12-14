import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/common';
import { Logo } from '@/components/layout/app-shell';
import { DateOfBirthField, dobError, LocationFields, PhoneField, phoneToE164, UnderAgeNotice, type PhoneValue } from '@/components/profile-fields';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { SearchSelect } from '@/components/ui/search-select';
import { useAuth } from '@/features/auth/auth-context';
import { api, errorMessage } from '@/lib/api';
import { currencyOptions, currencySymbol } from '@/lib/currencies';
import { currentYearMonth, formatMoney, monthName, todayIso } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import { cn } from '@/lib/utils';
import { cleanMoney } from '@/lib/validation';

type Opt = { value: string; label: string; hint?: string };

export function ChoiceGroup({ options, value, onChange, columns = 2, label }: { options: Opt[]; value: string | null; onChange: (v: string | null) => void; columns?: 2 | 3; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-2', columns === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(active ? null : o.value)}
            className={cn(
              'flex items-start gap-2 rounded-lg border bg-card px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'border-primary bg-accent text-accent-foreground' : 'hover:bg-muted',
            )}
          >
            <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', active ? 'border-primary bg-primary text-primary-foreground' : 'border-slate-300')}>
              {active && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span>
              <span className="font-medium">{o.label}</span>
              {o.hint && <span className="block text-xs text-muted-foreground">{o.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const LEVELS: Opt[] = [
  { value: 'LOW', label: 'Low', hint: 'I keep this minimal' },
  { value: 'MODERATE', label: 'Moderate', hint: 'Now and then' },
  { value: 'HIGH', label: 'High', hint: 'It’s a big part of my month' },
];

interface CommitmentRow {
  key: string;
  name: string;
  type: string;
  amount: string;
  kind: 'FIXED' | 'ESTIMATED';
}

interface GoalRow {
  key: string;
  type: string;
  name: string;
  targetAmount: string;
  targetDate: string;
  selected: boolean;
}

interface State {
  name: string;
  dateOfBirth: string;
  employmentStatus: string | null;
  occupation: string;
  country: string;
  stateCode: string | null;
  city: string;
  phone: PhoneValue;
  currency: string;
  /** Currency and calling code follow the country until the user picks their own. */
  currencyFollowsCountry: boolean;
  phoneCodeFollowsCountry: boolean;
  year: number;
  month: number;
  amountBasis: 'TAKE_HOME' | 'GROSS';
  takeHome: string;
  gross: string;
  deductions: string;
  stability: string | null;
  otherIncome: string;
  otherIncomeName: string;
  /** Only the bills the person picked; each row is one fixed monthly commitment. */
  commitments: CommitmentRow[];
  livingSituation: string | null;
  foodSpending: string | null;
  eatsOutOften: boolean;
  entertainment: string | null;
  shopping: string | null;
  transportMode: string | null;
  goals: GoalRow[];
}

/** Fixed monthly bills offered as one-tap choices. Food and travel are sized from the lifestyle step instead. */
const BILL_TYPES: { key: string; type: string; name: string }[] = [
  { key: 'rent', type: 'RENT', name: 'Rent' },
  { key: 'hostel', type: 'HOSTEL_FEES', name: 'Hostel / PG fees' },
  { key: 'emi', type: 'EMI', name: 'Loan EMI' },
  { key: 'family', type: 'FAMILY_SUPPORT', name: 'Family support' },
  { key: 'utilities', type: 'UTILITIES', name: 'Electricity & utilities' },
  { key: 'mobile', type: 'MOBILE_INTERNET', name: 'Mobile & internet' },
  { key: 'insurance', type: 'INSURANCE', name: 'Insurance' },
  { key: 'subs', type: 'SUBSCRIPTION', name: 'Subscriptions' },
  { key: 'education', type: 'EDUCATION', name: 'Education fees' },
];

const DEFAULT_GOALS: GoalRow[] = [
  { key: 'emergency', type: 'EMERGENCY_FUND', name: 'Emergency fund', targetAmount: '', targetDate: '', selected: true },
  { key: 'education', type: 'EDUCATION', name: 'Education', targetAmount: '', targetDate: '', selected: false },
  { key: 'travel', type: 'TRAVEL', name: 'Travel', targetAmount: '', targetDate: '', selected: false },
  { key: 'vehicle', type: 'VEHICLE', name: 'Buy a vehicle', targetAmount: '', targetDate: '', selected: false },
  { key: 'home', type: 'HOME', name: 'Buy a home', targetAmount: '', targetDate: '', selected: false },
  { key: 'longterm', type: 'LONG_TERM', name: 'Long-term savings', targetAmount: '', targetDate: '', selected: false },
];

const STEPS = ['About you', 'Income', 'Commitments', 'Lifestyle', 'Goals', 'Review'];

/** "≈ ₹4,000/month to get there" once a goal has both an amount and a date. */
function monthsUntil(dateIso: string): number {
  const [y, m] = dateIso.split('-').map(Number);
  const now = new Date();
  return Math.max(1, (y - now.getFullYear()) * 12 + (m - (now.getMonth() + 1)));
}
const isMoney = (v: string) => /^\d{1,12}(\.\d{1,2})?$/.test(cleanMoney(v));

export function OnboardingPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const storageKey = `sw-onboarding-${user?.id}`;
  const ym = currentYearMonth();
  const [step, setStep] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [showOtherIncome, setShowOtherIncome] = React.useState(false);
  const [state, setState] = React.useState<State>(() => {
    const defaults: State = {
      name: user?.name ?? '',
      dateOfBirth: '',
      employmentStatus: null,
      occupation: '',
      country: 'IN',
      stateCode: null,
      city: '',
      phone: { country: 'IN', number: '' },
      currency: 'INR',
      currencyFollowsCountry: true,
      phoneCodeFollowsCountry: true,
      year: ym.year,
      month: ym.month,
      amountBasis: 'TAKE_HOME',
      takeHome: '',
      gross: '',
      deductions: '',
      stability: 'STABLE',
      otherIncome: '',
      otherIncomeName: '',
      commitments: [],
      livingSituation: null,
      foodSpending: null,
      eatsOutOften: false,
      entertainment: null,
      shopping: null,
      transportMode: null,
      goals: DEFAULT_GOALS,
    };
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        // Drafts saved by older versions lack newer fields: fill them from the defaults, keep only bills
        // that were actually filled in, and always plan the current month.
        const draft = { ...defaults, ...(JSON.parse(saved) as Partial<State>) };
        return {
          ...draft,
          year: ym.year,
          month: ym.month,
          commitments: draft.commitments.filter((c) => c.kind === 'FIXED' && (c.amount || !BILL_TYPES.some((b) => b.key === c.key))),
        };
      } catch {
        /* ignore corrupt draft */
      }
    }
    return defaults;
  });
  React.useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(state));
  }, [state, storageKey]);

  const set = <K extends keyof State>(key: K, value: State[K]) => setState((s) => ({ ...s, [key]: value }));

  const submit = useMutation({
    mutationFn: (body: object) => api('/onboarding', { method: 'POST', body }),
    onSuccess: async (_d, body) => {
      localStorage.removeItem(storageKey);
      await refresh();
      await invalidateFinance(queryClient);
      const hasSalary = 'salary' in (body as Record<string, unknown>);
      toast.success('You’re all set!');
      navigate(hasSalary ? `/budget?year=${state.year}&month=${state.month}&generate=1` : '/', { replace: true });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  function validate(current: number): string | null {
    if (current === 0) {
      if (state.name.trim().length < 2) return 'Enter your name';
      const dob = dobError(state.dateOfBirth);
      if (dob) return dob;
      if (phoneToE164(state.phone) === null) return 'Enter a valid phone number, or leave it empty';
    }
    if (current === 1) {
      if (state.amountBasis === 'TAKE_HOME' && state.takeHome && !isMoney(state.takeHome)) return 'Enter a valid take-home salary';
      if (state.amountBasis === 'GROSS' && state.gross && (!isMoney(state.gross) || (state.deductions && !isMoney(state.deductions)))) return 'Enter valid gross salary and deductions';
      if (state.amountBasis === 'GROSS' && state.gross && Number(cleanMoney(state.deductions || '0')) > Number(cleanMoney(state.gross))) return 'Deductions cannot exceed gross salary';
      if (state.otherIncome && !isMoney(state.otherIncome)) return 'Enter a valid amount for other income';
    }
    if (current === 2) {
      const bad = state.commitments.find((c) => !c.amount || !isMoney(c.amount) || Number(cleanMoney(c.amount)) <= 0);
      if (bad) return `Enter how much you pay for ${bad.name.trim() || 'each bill'}, or remove it`;
      if (state.commitments.some((c) => !c.name.trim())) return 'Name each bill';
    }
    if (current === 4) {
      const bad = state.goals.find((g) => g.selected && g.targetAmount && !isMoney(g.targetAmount));
      if (bad) return `Enter a valid target for ${bad.name}`;
      if (state.goals.some((g) => g.selected && g.targetDate && g.targetDate <= todayIso())) return 'Goal dates must be in the future';
    }
    return null;
  }

  function next() {
    const problem = validate(step);
    setError(problem);
    if (!problem) setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  function buildPayload() {
    const salaryEntered = state.amountBasis === 'TAKE_HOME' ? state.takeHome.trim() : state.gross.trim();
    const payload: Record<string, unknown> = {
      name: state.name.trim(),
      currency: state.currency,
      profile: {
        dateOfBirth: state.dateOfBirth || undefined,
        employmentStatus: state.employmentStatus ?? undefined,
        occupation: state.occupation.trim() || undefined,
        country: state.country,
        stateCode: state.stateCode ?? undefined,
        city: state.city.trim() || undefined,
        phone: phoneToE164(state.phone) || undefined,
        salaryStability: state.stability ?? undefined,
        livingSituation: state.livingSituation ?? undefined,
        foodSpending: state.foodSpending ?? undefined,
        eatsOutOften: state.eatsOutOften,
        entertainment: state.entertainment ?? undefined,
        shopping: state.shopping ?? undefined,
        transportMode: state.transportMode ?? undefined,
      },
      commitments: state.commitments
        .filter((c) => c.amount && Number(cleanMoney(c.amount)) > 0)
        .map((c) => ({ name: c.name.trim(), type: c.type, kind: c.kind, amount: cleanMoney(c.amount), frequency: 'MONTHLY' })),
      goals: state.goals
        .filter((g) => g.selected && g.targetAmount && Number(cleanMoney(g.targetAmount)) > 0)
        .map((g) => ({ name: g.name.trim(), type: g.type, targetAmount: cleanMoney(g.targetAmount), targetDate: g.targetDate || undefined })),
    };
    if (salaryEntered) {
      payload.salary = {
        year: state.year,
        month: state.month,
        amountBasis: state.amountBasis,
        ...(state.amountBasis === 'TAKE_HOME'
          ? { takeHomeAmount: cleanMoney(state.takeHome) }
          : { grossAmount: cleanMoney(state.gross), deductions: cleanMoney(state.deductions || '0') }),
        incomeSources:
          state.otherIncome && Number(cleanMoney(state.otherIncome)) > 0
            ? [{ type: 'OTHER', name: state.otherIncomeName.trim() || 'Other income', amount: cleanMoney(state.otherIncome), isRecurring: true }]
            : [],
      };
    }
    return payload;
  }

  const commitmentTotal = state.commitments.reduce((s, c) => s + (isMoney(c.amount) ? Number(cleanMoney(c.amount)) : 0), 0);
  const amountOf = (v: string) => (isMoney(v) ? Number(cleanMoney(v)) : 0);
  const salaryNet = state.amountBasis === 'TAKE_HOME' ? amountOf(state.takeHome) : Math.max(0, amountOf(state.gross) - amountOf(state.deductions));
  const totalIncome = salaryNet + amountOf(state.otherIncome);
  const leftAfterBills = totalIncome - commitmentTotal;
  const symbol = currencySymbol(state.currency);
  const money = (v: number | string) => formatMoney(v, { currency: state.currency });
  const goalMonthlyHint = (g: GoalRow) =>
    g.targetDate && isMoney(g.targetAmount) && amountOf(g.targetAmount) > 0 && g.targetDate > todayIso()
      ? `About ${money(Math.ceil(amountOf(g.targetAmount) / monthsUntil(g.targetDate) / 100) * 100)}/month to get there`
      : 'Helps us work out the monthly amount';

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-15 max-w-3xl items-center justify-between px-4">
          <Logo />
          <Button variant="ghost" size="sm" loading={submit.isPending && step < 5} onClick={() => submit.mutate({ name: state.name.trim() || undefined })}>
            Skip setup
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 pb-16">
        <ol className="mb-8 flex gap-1.5" aria-label="Progress">
          {STEPS.map((label, i) => (
            <li key={label} className="flex-1">
              <div className={cn('h-1.5 rounded-full', i <= step ? 'bg-primary' : 'bg-slate-200')} />
              <span className={cn('mt-2 hidden text-xs sm:block', i === step ? 'font-medium text-foreground' : 'text-muted-foreground')}>{label}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs font-medium text-primary">
          Step {step + 1} of {STEPS.length}
        </p>

        <div className="mt-1 rounded-xl border bg-card p-5 shadow-sm sm:p-8">
          {step === 0 && (
            <section className="grid gap-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Let’s get to know you</h1>
                <p className="mt-1 text-sm text-muted-foreground">This helps Walletwise tailor your budget. Only your name is required.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="ob-name">
                  <Input id="ob-name" autoComplete="name" value={state.name} onChange={(e) => set('name', e.target.value)} />
                </Field>
                <DateOfBirthField id="ob-dob" optional value={state.dateOfBirth} onChange={(v) => set('dateOfBirth', v)} />
                <UnderAgeNotice dob={state.dateOfBirth} className="sm:col-span-2" />
                <LocationFields
                  idPrefix="ob"
                  country={state.country}
                  stateCode={state.stateCode}
                  city={state.city}
                  onCountryChange={(c) =>
                    setState((s) => ({
                      ...s,
                      country: c.code,
                      stateCode: null,
                      city: '',
                      currency: s.currencyFollowsCountry && c.currency && currencyOptions().some((o) => o.value === c.currency) ? c.currency : s.currency,
                      phone: s.phoneCodeFollowsCountry && c.dialCode ? { ...s.phone, country: c.code } : s.phone,
                    }))
                  }
                  onStateChange={(code) => setState((s) => ({ ...s, stateCode: code, city: '' }))}
                  onCityChange={(v) => set('city', v)}
                />
                <PhoneField id="ob-phone" value={state.phone} onChange={(v) => set('phone', v)} onCodeChange={() => set('phoneCodeFollowsCountry', false)} />
                <Field label="Currency" htmlFor="ob-cur" hint={state.currencyFollowsCountry ? 'Set from your country. Change it if you’re paid in another currency.' : undefined}>
                  <SearchSelect
                    id="ob-cur"
                    value={state.currency}
                    options={currencyOptions()}
                    searchPlaceholder="Search currencies"
                    onChange={(v) => setState((s) => ({ ...s, currency: v, currencyFollowsCountry: false }))}
                  />
                </Field>
                <Field label="Occupation" htmlFor="ob-occ" optional>
                  <Input id="ob-occ" placeholder="e.g. Software engineer" value={state.occupation} onChange={(e) => set('occupation', e.target.value)} />
                </Field>
              </div>
              <div className="grid gap-2">
                <Label>Employment status</Label>
                <ChoiceGroup
                  label="Employment status"
                  columns={3}
                  value={state.employmentStatus}
                  onChange={(v) => set('employmentStatus', v)}
                  options={[
                    { value: 'STUDENT', label: 'Student' },
                    { value: 'INTERN', label: 'Intern' },
                    { value: 'SALARIED', label: 'Salaried' },
                    { value: 'FREELANCER', label: 'Freelancer' },
                    { value: 'SELF_EMPLOYED', label: 'Self-employed' },
                    { value: 'OTHER', label: 'Other' },
                  ]}
                />
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="grid gap-6">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">How much do you earn?</h1>
                <p className="mt-1 text-sm text-muted-foreground">We’ll plan your {monthName(state.month)} budget around this. You can skip it and add it later from Salary.</p>
              </div>

              {state.amountBasis === 'TAKE_HOME' ? (
                <Field label="Take-home pay per month" htmlFor="ob-takehome" hint="What actually reaches your bank account, after tax and PF.">
                  <MoneyInput id="ob-takehome" symbol={symbol} className="h-12 text-lg" placeholder="e.g. 35,000" value={state.takeHome} onChange={(e) => set('takeHome', e.target.value)} />
                </Field>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Gross salary per month" htmlFor="ob-gross">
                    <MoneyInput id="ob-gross" symbol={symbol} placeholder="e.g. 40,000" value={state.gross} onChange={(e) => set('gross', e.target.value)} />
                  </Field>
                  <Field label="Deductions per month" htmlFor="ob-ded" hint="Tax (TDS), PF, professional tax">
                    <MoneyInput id="ob-ded" symbol={symbol} placeholder="e.g. 4,500" value={state.deductions} onChange={(e) => set('deductions', e.target.value)} />
                  </Field>
                  {salaryNet > 0 && (
                    <p className="text-sm text-muted-foreground sm:col-span-2">
                      Take-home: <span className="tabular font-semibold text-foreground">{money(salaryNet)}</span> a month
                    </p>
                  )}
                </div>
              )}
              <button
                type="button"
                className="-mt-3 justify-self-start text-sm font-medium text-iris-strong underline-offset-4 hover:underline"
                onClick={() => set('amountBasis', state.amountBasis === 'TAKE_HOME' ? 'GROSS' : 'TAKE_HOME')}
              >
                {state.amountBasis === 'TAKE_HOME' ? 'I only know my gross salary' : 'I know my take-home pay'}
              </button>

              <div className="grid gap-2">
                <Label>Is it the same every month?</Label>
                <ChoiceGroup
                  label="Income stability"
                  columns={3}
                  value={state.stability}
                  onChange={(v) => v && set('stability', v)}
                  options={[
                    { value: 'STABLE', label: 'About the same', hint: 'We’ll build a 6-month safety net' },
                    { value: 'VARIABLE', label: 'Varies a little', hint: 'We’ll aim for 9 months' },
                    { value: 'IRREGULAR', label: 'Changes a lot', hint: 'We’ll aim for 9 months' },
                  ]}
                />
              </div>

              {state.otherIncomeName || state.otherIncome || showOtherIncome ? (
                <div className="grid gap-2">
                  <Label>Other regular income</Label>
                  <div className="grid grid-cols-[1fr_9rem_auto] items-center gap-2 sm:grid-cols-[1fr_11rem_auto]">
                    <Input aria-label="Where it comes from" placeholder="e.g. Freelance, rent, allowance" value={state.otherIncomeName} onChange={(e) => set('otherIncomeName', e.target.value)} />
                    <MoneyInput aria-label="Amount per month" symbol={symbol} placeholder="0" value={state.otherIncome} onChange={(e) => set('otherIncome', e.target.value)} />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove other income"
                      onClick={() => {
                        setShowOtherIncome(false);
                        setState((s) => ({ ...s, otherIncome: '', otherIncomeName: '' }));
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setShowOtherIncome(true)}>
                  <Plus /> Add other income
                </Button>
              )}

              {totalIncome > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
                  <span className="text-muted-foreground">Money coming in each month</span>
                  <span className="tabular text-base font-semibold">{money(totalIncome)}</span>
                </div>
              )}
            </section>
          )}

          {step === 2 && (
            <section className="grid gap-6">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Your monthly commitments</h1>
                <p className="mt-1 text-sm text-muted-foreground">Fixed bills that leave every month no matter what. We set them aside first. Food and travel come next, from your lifestyle.</p>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Bills you pay">
                {BILL_TYPES.map((b) => {
                  const active = state.commitments.some((c) => c.key === b.key);
                  return (
                    <button
                      key={b.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        set(
                          'commitments',
                          active ? state.commitments.filter((c) => c.key !== b.key) : [...state.commitments, { key: b.key, name: b.name, type: b.type, amount: '', kind: 'FIXED' }],
                        )
                      }
                      className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'border-primary bg-accent font-medium text-accent-foreground' : 'bg-card hover:bg-muted',
                      )}
                    >
                      {active ? <Check className="size-3.5" strokeWidth={3} /> : <Plus className="size-3.5" />}
                      {b.name}
                    </button>
                  );
                })}
              </div>

              {state.commitments.length > 0 ? (
                <div className="grid gap-2.5">
                  {state.commitments.map((c, i) => {
                    const preset = BILL_TYPES.some((b) => b.key === c.key);
                    const update = (patch: Partial<CommitmentRow>) => set('commitments', state.commitments.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                    return (
                      <div key={c.key} className="grid grid-cols-[1fr_9rem_auto] items-center gap-2 sm:grid-cols-[1fr_11rem_auto]">
                        {preset ? (
                          <Label htmlFor={`c-${c.key}`} className="text-sm font-normal">{c.name}</Label>
                        ) : (
                          <Input aria-label="Bill name" placeholder="What is it for?" value={c.name} onChange={(e) => update({ name: e.target.value })} />
                        )}
                        <MoneyInput id={`c-${c.key}`} aria-label={preset ? undefined : 'Amount per month'} symbol={symbol} placeholder="0" value={c.amount} onChange={(e) => update({ amount: e.target.value })} />
                        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${c.name || 'bill'}`} onClick={() => set('commitments', state.commitments.filter((_, j) => j !== i))}>
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">Tap the bills you pay. No fixed bills? Just continue.</p>
              )}
              <Button
                variant="outline"
                size="sm"
                className="justify-self-start"
                onClick={() => set('commitments', [...state.commitments, { key: `custom-${Date.now()}`, name: '', type: 'OTHER', amount: '', kind: 'FIXED' }])}
              >
                <Plus /> Something else
              </Button>

              {(totalIncome > 0 || commitmentTotal > 0) && (
                <div className="grid gap-2 rounded-xl bg-muted/60 px-4 py-3.5 text-sm">
                  {totalIncome > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Coming in</span>
                      <span className="tabular">{money(totalIncome)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Commitments</span>
                    <span className="tabular">− {money(commitmentTotal)}</span>
                  </div>
                  {totalIncome > 0 && (
                    <div className="flex justify-between border-t pt-2 font-semibold">
                      <span>Left for everything else</span>
                      <span className={cn('tabular', leftAfterBills < 0 && 'text-destructive')}>{money(leftAfterBills)}</span>
                    </div>
                  )}
                </div>
              )}
              {totalIncome > 0 && leftAfterBills < 0 && (
                <Alert tone="critical">Your bills are more than your income. You can still continue; your budget will show where to cut.</Alert>
              )}
              {totalIncome > 0 && leftAfterBills >= 0 && commitmentTotal / totalIncome > 0.6 && (
                <Alert tone="warning">Bills take {Math.round((commitmentTotal / totalIncome) * 100)}% of your income, which leaves little room for food, travel and savings.</Alert>
              )}
            </section>
          )}

          {step === 3 && (
            <section className="grid gap-6">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Your lifestyle</h1>
                <p className="mt-1 text-sm text-muted-foreground">Used to size food, transport and spending money in your budget.</p>
              </div>
              <div className="grid gap-2">
                <Label>Where do you live?</Label>
                <ChoiceGroup
                  label="Living situation"
                  value={state.livingSituation}
                  onChange={(v) => set('livingSituation', v)}
                  options={[
                    { value: 'WITH_FAMILY', label: 'With family' },
                    { value: 'INDEPENDENT', label: 'On my own' },
                    { value: 'SHARED', label: 'Shared flat' },
                    { value: 'HOSTEL', label: 'Hostel / PG' },
                  ]}
                />
              </div>
              <div className="grid gap-2">
                <Label>How do you usually commute?</Label>
                <ChoiceGroup
                  label="Transport"
                  columns={3}
                  value={state.transportMode}
                  onChange={(v) => set('transportMode', v)}
                  options={[
                    { value: 'WALK_CYCLE', label: 'Walk / cycle' },
                    { value: 'PUBLIC_TRANSPORT', label: 'Bus / metro' },
                    { value: 'TWO_WHEELER', label: 'Two-wheeler' },
                    { value: 'CAR', label: 'Car' },
                    { value: 'CAB_AUTO', label: 'Cabs / autos' },
                    { value: 'MIXED', label: 'A mix' },
                  ]}
                />
              </div>
              <div className="grid gap-2">
                <Label>Food & groceries spending</Label>
                <ChoiceGroup label="Food spending" columns={3} value={state.foodSpending} onChange={(v) => set('foodSpending', v)} options={LEVELS} />
                <label className="mt-1 flex items-center gap-2.5 text-sm">
                  <Checkbox checked={state.eatsOutOften} onCheckedChange={(v) => set('eatsOutOften', v === true)} /> I often eat out or order food
                </label>
              </div>
              <div className="grid gap-2">
                <Label>Entertainment (movies, outings, hobbies)</Label>
                <ChoiceGroup label="Entertainment" columns={3} value={state.entertainment} onChange={(v) => set('entertainment', v)} options={LEVELS} />
              </div>
              <div className="grid gap-2">
                <Label>Shopping habits</Label>
                <ChoiceGroup label="Shopping" columns={3} value={state.shopping} onChange={(v) => set('shopping', v)} options={LEVELS} />
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="grid gap-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">What are you saving for?</h1>
                <p className="mt-1 text-sm text-muted-foreground">Pick any goals and set a target. Dates are optional — they help size monthly contributions.</p>
              </div>
              <div className="grid gap-2.5">
                {state.goals.map((g, i) => {
                  const update = (patch: Partial<GoalRow>) => set('goals', state.goals.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                  const custom = !DEFAULT_GOALS.some((d) => d.key === g.key);
                  return (
                    <div key={g.key} className={cn('rounded-lg border p-3', g.selected && 'border-primary/40 bg-accent/40')}>
                      <label className="flex items-center gap-2.5 text-sm font-medium">
                        <Checkbox checked={g.selected} onCheckedChange={(v) => update({ selected: v === true })} />
                        {custom ? <Input value={g.name} placeholder="Goal name" onChange={(e) => update({ name: e.target.value })} className="h-8" /> : g.name}
                      </label>
                      {g.selected && (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="Target amount" htmlFor={`g-${g.key}`}>
                            <MoneyInput id={`g-${g.key}`} symbol={symbol} placeholder={g.type === 'EMERGENCY_FUND' ? 'e.g. 50,000' : '0'} value={g.targetAmount} onChange={(e) => update({ targetAmount: e.target.value })} />
                          </Field>
                          <Field label="Target date" htmlFor={`gd-${g.key}`} optional hint={goalMonthlyHint(g)}>
                            <Input id={`gd-${g.key}`} type="date" min={todayIso()} value={g.targetDate} onChange={(e) => update({ targetDate: e.target.value })} />
                          </Field>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <Button variant="outline" size="sm" className="justify-self-start" onClick={() => set('goals', [...state.goals, { key: `custom-${Date.now()}`, type: 'CUSTOM', name: '', targetAmount: '', targetDate: '', selected: true }])}>
                <Plus /> Custom goal
              </Button>
            </section>
          )}

          {step === 5 && (
            <section className="grid gap-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Ready to build your budget</h1>
                <p className="mt-1 text-sm text-muted-foreground">Check the essentials. You can change any of this later.</p>
              </div>
              <dl className="divide-y rounded-lg border text-sm">
                {[
                  ['Budget for', `${monthName(state.month)} ${state.year}`],
                  ['Coming in', totalIncome > 0 ? `${money(totalIncome)}/month` : 'Not entered'],
                  ['Commitments', state.commitments.length ? `${money(commitmentTotal)}/month · ${state.commitments.map((c) => c.name).join(', ')}` : 'None'],
                  ['Left for everything else', totalIncome > 0 ? money(leftAfterBills) : '—'],
                  ['Goals', state.goals.filter((g) => g.selected && g.targetAmount).map((g) => g.name).join(', ') || 'None yet'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-3">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              {!(state.amountBasis === 'TAKE_HOME' ? state.takeHome : state.gross) && (
                <Alert tone="info">Without a salary we can’t generate your budget yet. You can add it from the Salary page any time.</Alert>
              )}
            </section>
          )}

          {error && (
            <Alert tone="critical" className="mt-5">
              {error}
            </Alert>
          )}

          <div className="mt-8 flex items-center justify-between gap-3 border-t pt-5">
            <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              <ArrowLeft /> Back
            </Button>
            <div className="flex gap-2">
              {step > 0 && step < 5 && (
                <Button variant="outline" onClick={() => setStep((s) => s + 1)}>
                  Skip
                </Button>
              )}
              {step < 5 ? (
                <Button onClick={next}>
                  Continue <ArrowRight />
                </Button>
              ) : (
                <Button
                  loading={submit.isPending}
                  onClick={() => {
                    const problem = [0, 1, 2, 4].map(validate).find(Boolean) ?? null;
                    setError(problem);
                    if (!problem) submit.mutate(buildPayload());
                  }}
                >
                  Finish & build my budget
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
