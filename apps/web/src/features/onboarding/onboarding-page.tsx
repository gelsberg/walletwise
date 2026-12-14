import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/common';
import { Logo } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/misc';
import { MoneyInput } from '@/components/ui/money-input';
import { useAuth } from '@/features/auth/auth-context';
import { api, errorMessage } from '@/lib/api';
import { currentYearMonth, formatMoney, MONTHS, todayIso } from '@/lib/format';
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
  ageRange: string | null;
  employmentStatus: string | null;
  occupation: string;
  city: string;
  currency: string;
  year: number;
  month: number;
  amountBasis: 'TAKE_HOME' | 'GROSS';
  takeHome: string;
  gross: string;
  deductions: string;
  payDay: string;
  incomeType: string | null;
  stability: string | null;
  otherIncome: string;
  otherIncomeName: string;
  commitments: CommitmentRow[];
  livingSituation: string | null;
  foodSpending: string | null;
  eatsOutOften: boolean;
  entertainment: string | null;
  shopping: string | null;
  transportMode: string | null;
  goals: GoalRow[];
}

const DEFAULT_COMMITMENTS: CommitmentRow[] = [
  { key: 'rent', name: 'Rent', type: 'RENT', amount: '', kind: 'FIXED' },
  { key: 'food', name: 'Food & groceries', type: 'FOOD', amount: '', kind: 'ESTIMATED' },
  { key: 'transport', name: 'Transport', type: 'TRANSPORT', amount: '', kind: 'ESTIMATED' },
  { key: 'utilities', name: 'Electricity & utilities', type: 'UTILITIES', amount: '', kind: 'FIXED' },
  { key: 'mobile', name: 'Mobile & internet', type: 'MOBILE_INTERNET', amount: '', kind: 'FIXED' },
  { key: 'emi', name: 'Loan EMI', type: 'EMI', amount: '', kind: 'FIXED' },
  { key: 'family', name: 'Family support', type: 'FAMILY_SUPPORT', amount: '', kind: 'FIXED' },
  { key: 'subs', name: 'Subscriptions (OTT, gym…)', type: 'SUBSCRIPTION', amount: '', kind: 'FIXED' },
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
const isMoney = (v: string) => /^\d{1,12}(\.\d{1,2})?$/.test(cleanMoney(v));

export function OnboardingPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const storageKey = `sw-onboarding-${user?.id}`;
  const ym = currentYearMonth();
  const [step, setStep] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [state, setState] = React.useState<State>(() => {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        return JSON.parse(saved) as State;
      } catch {
        /* ignore corrupt draft */
      }
    }
    return {
      name: user?.name ?? '',
      ageRange: null,
      employmentStatus: null,
      occupation: '',
      city: '',
      currency: 'INR',
      year: ym.year,
      month: ym.month,
      amountBasis: 'TAKE_HOME',
      takeHome: '',
      gross: '',
      deductions: '',
      payDay: '',
      incomeType: 'SALARY',
      stability: 'STABLE',
      otherIncome: '',
      otherIncomeName: '',
      commitments: DEFAULT_COMMITMENTS,
      livingSituation: null,
      foodSpending: null,
      eatsOutOften: false,
      entertainment: null,
      shopping: null,
      transportMode: null,
      goals: DEFAULT_GOALS,
    };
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
    if (current === 0 && state.name.trim().length < 2) return 'Enter your name';
    if (current === 1) {
      if (state.amountBasis === 'TAKE_HOME' && state.takeHome && !isMoney(state.takeHome)) return 'Enter a valid take-home salary';
      if (state.amountBasis === 'GROSS' && state.gross && (!isMoney(state.gross) || (state.deductions && !isMoney(state.deductions)))) return 'Enter valid gross salary and deductions';
      if (state.amountBasis === 'GROSS' && state.gross && Number(cleanMoney(state.deductions || '0')) > Number(cleanMoney(state.gross))) return 'Deductions cannot exceed gross salary';
      if (state.otherIncome && !isMoney(state.otherIncome)) return 'Enter a valid amount for other income';
      if (state.payDay && !(Number(state.payDay) >= 1 && Number(state.payDay) <= 31)) return 'Pay day must be between 1 and 31';
    }
    if (current === 2) {
      const bad = state.commitments.find((c) => c.amount && !isMoney(c.amount));
      if (bad) return `Enter a valid amount for ${bad.name || 'each commitment'}`;
      if (state.commitments.some((c) => c.amount && Number(cleanMoney(c.amount)) > 0 && !c.name.trim())) return 'Name each commitment';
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
        ageRange: state.ageRange ?? undefined,
        employmentStatus: state.employmentStatus ?? undefined,
        occupation: state.occupation.trim() || undefined,
        city: state.city.trim() || undefined,
        incomeType: state.incomeType ?? undefined,
        salaryPayDay: state.payDay ? Number(state.payDay) : undefined,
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
                  <Input id="ob-name" value={state.name} onChange={(e) => set('name', e.target.value)} />
                </Field>
                <Field label="Age range" htmlFor="ob-age" optional>
                  <NativeSelect id="ob-age" value={state.ageRange ?? ''} onChange={(e) => set('ageRange', e.target.value || null)}>
                    <option value="">Prefer not to say</option>
                    <option value="UNDER_18">Under 18</option>
                    <option value="AGE_18_21">18–21</option>
                    <option value="AGE_22_25">22–25</option>
                    <option value="AGE_26_30">26–30</option>
                    <option value="AGE_31_35">31–35</option>
                    <option value="AGE_36_PLUS">36+</option>
                  </NativeSelect>
                </Field>
                <Field label="Occupation" htmlFor="ob-occ" optional>
                  <Input id="ob-occ" placeholder="e.g. Software engineer" value={state.occupation} onChange={(e) => set('occupation', e.target.value)} />
                </Field>
                <Field label="City" htmlFor="ob-city" optional>
                  <Input id="ob-city" placeholder="e.g. Bengaluru" value={state.city} onChange={(e) => set('city', e.target.value)} />
                </Field>
                <Field label="Currency" htmlFor="ob-cur">
                  <NativeSelect id="ob-cur" value={state.currency} onChange={(e) => set('currency', e.target.value)}>
                    <option value="INR">Indian Rupee (₹)</option>
                    <option value="USD">US Dollar ($)</option>
                    <option value="EUR">Euro (€)</option>
                    <option value="GBP">British Pound (£)</option>
                    <option value="AED">UAE Dirham</option>
                    <option value="SGD">Singapore Dollar</option>
                  </NativeSelect>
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
            <section className="grid gap-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Your monthly income</h1>
                <p className="mt-1 text-sm text-muted-foreground">Enter what you earn. You can skip this and add it later from the Salary page.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Month" htmlFor="ob-month">
                  <div className="grid grid-cols-2 gap-2">
                    <NativeSelect id="ob-month" value={state.month} onChange={(e) => set('month', Number(e.target.value))}>
                      {MONTHS.map((m, i) => (
                        <option key={m} value={i + 1}>
                          {m}
                        </option>
                      ))}
                    </NativeSelect>
                    <NativeSelect aria-label="Year" value={state.year} onChange={(e) => set('year', Number(e.target.value))}>
                      {[ym.year - 1, ym.year, ym.year + 1].map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </Field>
                <Field label="Salary pay day" htmlFor="ob-payday" optional hint="Day of the month your salary arrives">
                  <Input id="ob-payday" inputMode="numeric" placeholder="e.g. 1" value={state.payDay} onChange={(e) => set('payDay', e.target.value.replace(/\D/g, '').slice(0, 2))} />
                </Field>
              </div>
              <div className="grid gap-2">
                <Label>How do you want to enter your salary?</Label>
                <ChoiceGroup
                  label="Salary basis"
                  value={state.amountBasis}
                  onChange={(v) => v && set('amountBasis', v as State['amountBasis'])}
                  options={[
                    { value: 'TAKE_HOME', label: 'Take-home (in-hand)', hint: 'What reaches your bank account' },
                    { value: 'GROSS', label: 'Gross + deductions', hint: 'We’ll work out take-home for you' },
                  ]}
                />
              </div>
              {state.amountBasis === 'TAKE_HOME' ? (
                <Field label="Monthly take-home salary" htmlFor="ob-takehome" optional>
                  <MoneyInput id="ob-takehome" placeholder="e.g. 33,000" value={state.takeHome} onChange={(e) => set('takeHome', e.target.value)} />
                </Field>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Monthly gross salary" htmlFor="ob-gross">
                    <MoneyInput id="ob-gross" placeholder="e.g. 40,000" value={state.gross} onChange={(e) => set('gross', e.target.value)} />
                  </Field>
                  <Field label="Monthly deductions" htmlFor="ob-ded" hint="PF, TDS, professional tax">
                    <MoneyInput id="ob-ded" placeholder="e.g. 4,500" value={state.deductions} onChange={(e) => set('deductions', e.target.value)} />
                  </Field>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Other monthly income" htmlFor="ob-other" optional hint="Freelance, rent received, allowances">
                  <MoneyInput id="ob-other" placeholder="0" value={state.otherIncome} onChange={(e) => set('otherIncome', e.target.value)} />
                </Field>
                <Field label="Describe it" htmlFor="ob-other-name" optional>
                  <Input id="ob-other-name" placeholder="e.g. Weekend tutoring" value={state.otherIncomeName} onChange={(e) => set('otherIncomeName', e.target.value)} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label>Income type</Label>
                  <NativeSelect value={state.incomeType ?? ''} onChange={(e) => set('incomeType', e.target.value || null)} aria-label="Income type">
                    <option value="SALARY">Salary</option>
                    <option value="STIPEND">Stipend</option>
                    <option value="FREELANCE">Freelance</option>
                    <option value="BUSINESS">Business</option>
                    <option value="OTHER">Other</option>
                  </NativeSelect>
                </div>
                <div className="grid gap-2">
                  <Label>How stable is it?</Label>
                  <NativeSelect value={state.stability ?? ''} onChange={(e) => set('stability', e.target.value || null)} aria-label="Salary stability">
                    <option value="STABLE">Same every month</option>
                    <option value="VARIABLE">Varies a little</option>
                    <option value="IRREGULAR">Irregular</option>
                  </NativeSelect>
                </div>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="grid gap-5">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Monthly commitments</h1>
                <p className="mt-1 text-sm text-muted-foreground">Money that leaves every month. Leave blank anything that doesn’t apply. Food and transport are treated as estimates.</p>
              </div>
              <div className="grid gap-2.5">
                {state.commitments.map((c, i) => {
                  const custom = !DEFAULT_COMMITMENTS.some((d) => d.key === c.key);
                  const update = (patch: Partial<CommitmentRow>) => set('commitments', state.commitments.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                  return (
                    <div key={c.key} className="grid grid-cols-[1fr_9rem_auto] items-center gap-2 sm:grid-cols-[1fr_11rem_auto]">
                      {custom ? (
                        <Input aria-label="Commitment name" placeholder="Commitment name" value={c.name} onChange={(e) => update({ name: e.target.value })} />
                      ) : c.key === 'rent' ? (
                        <NativeSelect aria-label="Rent type" value={c.type} onChange={(e) => update({ type: e.target.value, name: e.target.value === 'RENT' ? 'Rent' : 'Hostel / PG fees' })}>
                          <option value="RENT">Rent</option>
                          <option value="HOSTEL_FEES">Hostel / PG fees</option>
                        </NativeSelect>
                      ) : (
                        <Label htmlFor={`c-${c.key}`} className="text-sm font-normal">
                          {c.name}
                          {c.kind === 'ESTIMATED' && <span className="ml-1.5 text-xs text-muted-foreground">estimate</span>}
                        </Label>
                      )}
                      <MoneyInput id={`c-${c.key}`} placeholder="0" value={c.amount} onChange={(e) => update({ amount: e.target.value })} />
                      {custom ? (
                        <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => set('commitments', state.commitments.filter((_, j) => j !== i))}>
                          <Trash2 />
                        </Button>
                      ) : (
                        <span className="w-8" />
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between border-t pt-4">
                <Button variant="outline" size="sm" onClick={() => set('commitments', [...state.commitments, { key: `custom-${Date.now()}`, name: '', type: 'OTHER', amount: '', kind: 'FIXED' }])}>
                  <Plus /> Add another
                </Button>
                <p className="text-sm text-muted-foreground">
                  Total <span className="tabular font-semibold text-foreground">{formatMoney(commitmentTotal)}</span>/month
                </p>
              </div>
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
                            <MoneyInput id={`g-${g.key}`} placeholder={g.type === 'EMERGENCY_FUND' ? 'e.g. 50,000' : '0'} value={g.targetAmount} onChange={(e) => update({ targetAmount: e.target.value })} />
                          </Field>
                          <Field label="Target date" htmlFor={`gd-${g.key}`} optional>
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
                  ['Name', state.name],
                  ['Income month', `${MONTHS[state.month - 1]} ${state.year}`],
                  [
                    'Salary',
                    state.amountBasis === 'TAKE_HOME'
                      ? state.takeHome
                        ? `${formatMoney(cleanMoney(state.takeHome))} take-home`
                        : 'Not entered'
                      : state.gross
                        ? `${formatMoney(cleanMoney(state.gross))} gross − ${formatMoney(cleanMoney(state.deductions || '0'))} deductions`
                        : 'Not entered',
                  ],
                  ['Other income', state.otherIncome ? formatMoney(cleanMoney(state.otherIncome)) : '—'],
                  ['Commitments', `${state.commitments.filter((c) => Number(cleanMoney(c.amount || '0')) > 0).length} totalling ${formatMoney(commitmentTotal)}/month`],
                  ['Goals', state.goals.filter((g) => g.selected && g.targetAmount).map((g) => g.name).join(', ') || '—'],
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
