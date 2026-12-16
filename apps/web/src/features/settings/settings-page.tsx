import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LogOut, Monitor, ShieldAlert, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog, ErrorState, Field, PageHeader } from '@/components/common';
import { DateOfBirthField, dobError, LocationFields, PhoneField, phoneFromE164, phoneToE164, UnderAgeNotice, type PhoneValue } from '@/components/profile-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { Alert, Skeleton } from '@/components/ui/misc';
import { SearchSelect } from '@/components/ui/search-select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { setSession, useAuth } from '@/features/auth/auth-context';
import { ChoiceGroup } from '@/features/onboarding/onboarding-page';
import { api, download, errorMessage } from '@/lib/api';
import { currencyOptions } from '@/lib/currencies';
import { formatRelative } from '@/lib/format';
import { invalidateFinance } from '@/lib/query';
import type { Preferences, Profile } from '@/lib/types';
import { cn } from '@/lib/utils';
import { passwordRule } from '@/lib/validation';

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'profile';
  return (
    <div>
      <PageHeader title="Settings" description="Your profile, preferences, privacy and security." />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <TabsList>
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="preferences">Preferences</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="privacy">Privacy & AI</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
            <TabsTrigger value="data">Your data</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="profile"><ProfileSettings /></TabsContent>
        <TabsContent value="preferences"><PreferenceSettings /></TabsContent>
        <TabsContent value="notifications"><NotificationSettings /></TabsContent>
        <TabsContent value="privacy"><PrivacySettings /></TabsContent>
        <TabsContent value="security"><SecuritySettings /></TabsContent>
        <TabsContent value="data"><DataSettings /></TabsContent>
      </Tabs>
    </div>
  );
}

function usePreferences() {
  const queryClient = useQueryClient();
  const { refresh } = useAuth();
  const prefs = useQuery({ queryKey: ['preferences'], queryFn: () => api<Preferences>('/preferences') });
  const update = useMutation({
    mutationFn: (patch: Partial<Preferences>) => api<Preferences>('/preferences', { method: 'PATCH', body: patch }),
    onSuccess: async (p) => {
      queryClient.setQueryData(['preferences'], p);
      await refresh();
      toast.success('Saved');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return { prefs, update };
}

function ToggleRow({ label, description, checked, onChange, disabled }: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div>
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

const ALERT_LEVELS = [50, 60, 70, 80, 90];
const LEVELS = [{ value: 'LOW', label: 'Low' }, { value: 'MODERATE', label: 'Moderate' }, { value: 'HIGH', label: 'High' }];

function ProfileSettings() {
  const { user, refresh } = useAuth();
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/profile') });
  const [name, setName] = React.useState(user?.name ?? '');
  const [draft, setDraft] = React.useState<Profile | null>(null);
  const [phone, setPhone] = React.useState<PhoneValue>({ country: 'IN', number: '' });
  React.useEffect(() => {
    if (!profile.data) return;
    setDraft(profile.data);
    setPhone(phoneFromE164(profile.data.phone, profile.data.country));
  }, [profile.data]);
  const save = useMutation({
    mutationFn: async () => {
      const d = draft!;
      const phoneE164 = phoneToE164(phone);
      if (phoneE164 === null) throw new Error('Enter a valid phone number, or leave it empty');
      const dob = dobError(d.dateOfBirth ?? '');
      if (dob) throw new Error(dob);
      if (name.trim() !== user?.name) await api('/users/me', { method: 'PATCH', body: { name: name.trim() } });
      return api<Profile>('/profile', {
        method: 'PATCH',
        body: {
          dateOfBirth: d.dateOfBirth || null,
          employmentStatus: d.employmentStatus,
          occupation: d.occupation || null,
          country: d.country,
          stateCode: d.stateCode,
          city: d.city || null,
          phone: phoneE164 || null,
          salaryStability: d.salaryStability,
          livingSituation: d.livingSituation,
          foodSpending: d.foodSpending,
          eatsOutOften: d.eatsOutOften,
          entertainment: d.entertainment,
          shopping: d.shopping,
          transportMode: d.transportMode,
        },
      });
    },
    onSuccess: async (p) => {
      queryClient.setQueryData(['profile'], p);
      await refresh();
      toast.success('Profile updated. New budgets will use these answers.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (profile.isPending || !draft) return <Skeleton className="h-96 rounded-xl" />;
  if (profile.isError) return <ErrorState error={profile.error} />;
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile & lifestyle</CardTitle>
        <CardDescription>Update your onboarding answers any time. Approved budgets don’t change — regenerate to apply.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="p-name"><Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Email" htmlFor="p-email" hint={user?.emailVerified ? 'Verified' : 'Not verified yet'}><Input id="p-email" value={user?.email ?? ''} disabled /></Field>
          <DateOfBirthField id="p-dob" optional value={draft.dateOfBirth ?? ''} onChange={(v) => set('dateOfBirth', v || null)} />
          <PhoneField id="p-phone" value={phone} onChange={setPhone} />
          <UnderAgeNotice dob={draft.dateOfBirth ?? ''} className="sm:col-span-2" />
          <LocationFields
            idPrefix="p"
            country={draft.country}
            stateCode={draft.stateCode}
            city={draft.city ?? ''}
            onCountryChange={(c) => setDraft((d) => (d ? { ...d, country: c.code, stateCode: null, state: null, city: null } : d))}
            onStateChange={(code) => setDraft((d) => (d ? { ...d, stateCode: code, city: null } : d))}
            onCityChange={(v) => set('city', v)}
          />
          <Field label="Occupation" htmlFor="p-occ" optional><Input id="p-occ" value={draft.occupation ?? ''} onChange={(e) => set('occupation', e.target.value)} /></Field>
          <Field label="Employment status" htmlFor="p-emp">
            <NativeSelect id="p-emp" value={draft.employmentStatus ?? ''} onChange={(e) => set('employmentStatus', e.target.value || null)}>
              <option value="">Not set</option>
              {['STUDENT', 'INTERN', 'SALARIED', 'FREELANCER', 'SELF_EMPLOYED', 'UNEMPLOYED', 'OTHER'].map((v) => <option key={v} value={v}>{v.charAt(0) + v.slice(1).toLowerCase().replace('_', '-')}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Salary stability" htmlFor="p-stab">
            <NativeSelect id="p-stab" value={draft.salaryStability ?? ''} onChange={(e) => set('salaryStability', e.target.value || null)}>
              <option value="">Not set</option>
              <option value="STABLE">Same every month</option>
              <option value="VARIABLE">Varies a little</option>
              <option value="IRREGULAR">Irregular</option>
            </NativeSelect>
          </Field>
          <Field label="Living situation" htmlFor="p-live">
            <NativeSelect id="p-live" value={draft.livingSituation ?? ''} onChange={(e) => set('livingSituation', e.target.value || null)}>
              <option value="">Not set</option>
              <option value="WITH_FAMILY">With family</option>
              <option value="INDEPENDENT">On my own</option>
              <option value="SHARED">Shared flat</option>
              <option value="HOSTEL">Hostel / PG</option>
            </NativeSelect>
          </Field>
          <Field label="Commute" htmlFor="p-tr">
            <NativeSelect id="p-tr" value={draft.transportMode ?? ''} onChange={(e) => set('transportMode', e.target.value || null)}>
              <option value="">Not set</option>
              <option value="WALK_CYCLE">Walk / cycle</option>
              <option value="PUBLIC_TRANSPORT">Bus / metro</option>
              <option value="TWO_WHEELER">Two-wheeler</option>
              <option value="CAR">Car</option>
              <option value="CAB_AUTO">Cabs / autos</option>
              <option value="MIXED">A mix</option>
            </NativeSelect>
          </Field>
        </div>
        {(['foodSpending', 'entertainment', 'shopping'] as const).map((k) => (
          <div key={k} className="grid gap-2">
            <p className="text-sm font-medium">{k === 'foodSpending' ? 'Food spending' : k === 'entertainment' ? 'Entertainment' : 'Shopping'}</p>
            <ChoiceGroup label={k} columns={3} options={LEVELS} value={draft[k]} onChange={(v) => set(k, v)} />
          </div>
        ))}
        <label className="flex items-center gap-2.5 text-sm">
          <Switch checked={Boolean(draft.eatsOutOften)} onCheckedChange={(v) => set('eatsOutOften', v)} /> I often eat out or order food
        </label>
      </CardContent>
      <CardFooter className="justify-end">
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={name.trim().length < 2}>Save profile</Button>
      </CardFooter>
    </Card>
  );
}

function PreferenceSettings() {
  const { prefs, update } = usePreferences();
  if (prefs.isPending) return <Skeleton className="h-48 rounded-xl" />;
  if (prefs.isError) return <ErrorState error={prefs.error} />;
  return (
    <Card>
      <CardHeader><CardTitle>Preferences</CardTitle></CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <Field label="Currency" htmlFor="pr-cur" hint="Used for display and new records. Existing amounts aren’t converted.">
          <SearchSelect id="pr-cur" value={prefs.data.currency} options={currencyOptions()} searchPlaceholder="Search currencies" onChange={(v) => v !== prefs.data.currency && update.mutate({ currency: v })} />
        </Field>
        <Field label="Default year view" htmlFor="pr-year">
          <NativeSelect id="pr-year" value={prefs.data.yearBasis} onChange={(e) => update.mutate({ yearBasis: e.target.value as Preferences['yearBasis'] })}>
            <option value="CALENDAR">Calendar year (Jan–Dec)</option>
            <option value="INDIAN_FY">Indian financial year (Apr–Mar)</option>
          </NativeSelect>
        </Field>
      </CardContent>
    </Card>
  );
}

function NotificationSettings() {
  const { prefs, update } = usePreferences();
  if (prefs.isPending) return <Skeleton className="h-96 rounded-xl" />;
  if (prefs.isError) return <ErrorState error={prefs.error} />;
  const p = prefs.data;
  const t = (key: keyof Preferences) => (v: boolean) => update.mutate({ [key]: v });
  return (
    <Card>
      <CardHeader><CardTitle>Notifications</CardTitle><CardDescription>Choose which alerts and reminders you receive.</CardDescription></CardHeader>
      <CardContent className="divide-y">
        <ToggleRow label="Budget limit alerts" description="One alert per level as a category fills up." checked={p.notifyBudgetThreshold} onChange={t('notifyBudgetThreshold')} />
        {p.notifyBudgetThreshold && (
          <div className="grid gap-2 py-3.5">
            <p id="alert-levels" className="text-sm">Alert me when a category reaches</p>
            <div role="group" aria-labelledby="alert-levels" className="flex flex-wrap gap-2">
              {ALERT_LEVELS.map((level) => {
                const levels = p.budgetAlertLevels?.length ? p.budgetAlertLevels : [p.budgetThresholdPercent];
                const on = levels.includes(level);
                const onlyOne = on && levels.length === 1;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={on}
                    disabled={onlyOne || (!on && levels.length >= 4) || update.isPending}
                    title={onlyOne ? 'Keep at least one level, or turn these alerts off above' : undefined}
                    onClick={() => update.mutate({ budgetAlertLevels: on ? levels.filter((l) => l !== level) : [...levels, level] })}
                    className={cn(
                      'inline-flex h-9 min-w-14 items-center justify-center rounded-full border px-3 text-sm tabular transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed',
                      on ? 'border-primary bg-accent font-medium text-accent-foreground' : 'bg-card hover:bg-muted disabled:opacity-50',
                    )}
                  >
                    {level}%
                  </button>
                );
              })}
              <span className="inline-flex h-9 items-center text-xs text-muted-foreground">100% is the over-budget alert below.</span>
            </div>
          </div>
        )}
        <ToggleRow label="Overspending alerts" description="When spending goes over a category or total budget, with where you could cover it from." checked={p.notifyOverspending} onChange={t('notifyOverspending')} />
        <ToggleRow label="Goal contribution reminders" description="Late in the month if you haven’t contributed." checked={p.notifyGoalReminders} onChange={t('notifyGoalReminders')} />
        <ToggleRow label="Recurring expense reminders" description="When a recurring payment is due." checked={p.notifyRecurringDue} onChange={t('notifyRecurringDue')} />
        <ToggleRow label="Month-end review" description="A nudge to review the month and plan the next." checked={p.notifyMonthEndReview} onChange={t('notifyMonthEndReview')} />
        <ToggleRow label="Missing budget reminders" description="If the month has no salary or approved budget." checked={p.notifyMissingBudget} onChange={t('notifyMissingBudget')} />
        <ToggleRow label="Unusual spending" description="An expense far bigger than usual for its category, or one that looks added twice." checked={p.notifyUnusualSpending} onChange={t('notifyUnusualSpending')} />
        <ToggleRow label="Email important alerts" description="Warnings and overspending by email (when email is configured)." checked={p.emailNotifications} onChange={t('emailNotifications')} />
        <p className="pt-3 text-xs text-muted-foreground">Security notices (a sign-in from a new device, a password change, repeated failed sign-ins) are always on, so you know if someone else is using your account.</p>
      </CardContent>
    </Card>
  );
}

function PrivacySettings() {
  const { prefs, update } = usePreferences();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = React.useState(false);
  const clear = useMutation({
    mutationFn: () => api<{ deleted: number }>('/assistant/conversations', { method: 'DELETE' }),
    onSuccess: (r) => {
      setConfirm(false);
      toast.success(`Deleted ${r.deleted} conversation(s)`);
      void queryClient.invalidateQueries({ queryKey: ['assistant'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (prefs.isPending) return <Skeleton className="h-64 rounded-xl" />;
  if (prefs.isError) return <ErrorState error={prefs.error} />;
  const p = prefs.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Privacy & Walletwise AI</CardTitle>
        <CardDescription>
          The assistant reads your records only through secure server-side tools, and only for you. API keys never reach your browser.{' '}
          <Link to="/privacy#walletwise-ai" className="font-medium text-iris-strong underline-offset-4 hover:underline">Privacy policy</Link> ·{' '}
          <Link to="/cookies" className="font-medium text-iris-strong underline-offset-4 hover:underline">Cookie policy</Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        <ToggleRow label="Enable Walletwise AI" description="Turn the assistant off entirely. Budgeting and tracking keep working." checked={p.aiEnabled} onChange={(v) => update.mutate({ aiEnabled: v })} />
        <ToggleRow label="Share expense descriptions" description="Off: the assistant sees amounts and categories, but not descriptions you typed." checked={p.aiIncludeDescriptions} onChange={(v) => update.mutate({ aiIncludeDescriptions: v })} disabled={!p.aiEnabled} />
        <ToggleRow label="Save chat history" description="Off: conversations aren’t stored after you leave." checked={p.aiStoreConversations} onChange={(v) => update.mutate({ aiStoreConversations: v })} disabled={!p.aiEnabled} />
        <div className="flex items-center justify-between gap-4 py-3.5">
          <div>
            <p className="text-sm font-medium">Delete chat history</p>
            <p className="text-sm text-muted-foreground">Remove all saved conversations now.</p>
          </div>
          <Button variant="outline" onClick={() => setConfirm(true)}><Trash2 /> Delete all</Button>
        </div>
      </CardContent>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Delete all conversations?" confirmLabel="Delete" destructive loading={clear.isPending} onConfirm={() => clear.mutate()} />
    </Card>
  );
}

const passwordSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: passwordRule, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

interface SessionInfo {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

function describeAgent(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser}${os ? ` on ${os}` : ''}`;
}

function SecuritySettings() {
  const queryClient = useQueryClient();
  const form = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  const change = useMutation({
    mutationFn: (v: z.infer<typeof passwordSchema>) => api<{ message: string }>('/auth/change-password', { method: 'POST', body: { currentPassword: v.currentPassword, newPassword: v.newPassword } }),
    onSuccess: (r) => {
      toast.success(r.message);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<SessionInfo[]>('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sessions'] }),
  });
  const e = form.formState.errors;
  const { user } = useAuth();
  return (
    <div className="grid gap-4">
      {user?.isDemo ? (
        <Alert tone="info" title="Sample accounts have no password">Create your own free account to set one. Signing out deletes this sample account.</Alert>
      ) : user?.hasPassword === false ? (
        <SetPasswordByEmail email={user.email} />
      ) : (
      <Card>
        <CardHeader><CardTitle>Change password</CardTitle><CardDescription>Other devices will be signed out.</CardDescription></CardHeader>
        <form onSubmit={form.handleSubmit((v) => change.mutate(v))} noValidate>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <Field label="Current password" htmlFor="s-cur" error={e.currentPassword?.message}><Input id="s-cur" type="password" autoComplete="current-password" {...form.register('currentPassword')} /></Field>
            <Field label="New password" htmlFor="s-new" error={e.newPassword?.message}><Input id="s-new" type="password" autoComplete="new-password" {...form.register('newPassword')} /></Field>
            <Field label="Confirm" htmlFor="s-conf" error={e.confirm?.message}><Input id="s-conf" type="password" autoComplete="new-password" {...form.register('confirm')} /></Field>
          </CardContent>
          <CardFooter className="justify-end"><Button type="submit" loading={change.isPending}>Update password</Button></CardFooter>
        </form>
      </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Active sessions</CardTitle><CardDescription>Devices currently signed in to your account.</CardDescription></CardHeader>
        <CardContent>
          {sessions.isPending ? <Skeleton className="h-24" /> : (
            <ul className="divide-y">
              {sessions.data?.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <Monitor className="size-4 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{describeAgent(s.userAgent)} {s.current && <span className="ml-1 text-xs font-normal text-primary">This device</span>}</p>
                    <p className="text-xs text-muted-foreground">Active {formatRelative(s.lastUsedAt)} · signed in {formatRelative(s.createdAt)}</p>
                  </div>
                  {!s.current && <Button variant="ghost" size="sm" onClick={() => revoke.mutate(s.id)}><LogOut /> Sign out</Button>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Google-only accounts add a password through the same emailed link as "Forgot password?". */
function SetPasswordByEmail({ email }: { email: string }) {
  const send = useMutation({
    mutationFn: () => api<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email } }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card>
      <CardHeader><CardTitle>Password</CardTitle><CardDescription>You sign in with Google. Add a password to also sign in with your email.</CardDescription></CardHeader>
      <CardFooter>
        {send.isSuccess ? (
          <p className="text-sm text-muted-foreground">We’ve emailed a link to {email}. It expires in 1 hour.</p>
        ) : (
          <Button variant="outline" loading={send.isPending} onClick={() => send.mutate()}>Email me a link to set a password</Button>
        )}
      </CardFooter>
    </Card>
  );
}

function DataSettings() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [exporting, setExporting] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [confirmation, setConfirmation] = React.useState('');
  const needsPassword = user?.hasPassword !== false;
  const remove = useMutation({
    mutationFn: () => api('/users/me', { method: 'DELETE', body: needsPassword ? { password, confirmation } : { confirmation } }),
    onSuccess: async () => {
      setSession(queryClient, null);
      await invalidateFinance(queryClient);
      toast.success('Your account and data have been deleted');
      navigate('/login', { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader><CardTitle>Export your data</CardTitle><CardDescription>Download everything Walletwise stores about you as JSON.</CardDescription></CardHeader>
        <CardFooter>
          <Button variant="outline" loading={exporting} onClick={async () => {
            setExporting(true);
            try { await download('/users/me/export', undefined, 'walletwise-data-export.json'); } catch (e) { toast.error(errorMessage(e)); } finally { setExporting(false); }
          }}><Download /> Export data</Button>
        </CardFooter>
      </Card>
      {user?.isDemo ? (
        <Alert tone="info" title="This sample account deletes itself">Everything in it is erased when you sign out, or 24 hours after you started.</Alert>
      ) : (
      <Card className="border-red-200">
        <CardHeader><CardTitle className="flex items-center gap-2 text-red-700"><ShieldAlert className="size-4" /> Delete account</CardTitle><CardDescription>Permanently deletes your account and all financial records. This cannot be undone.</CardDescription></CardHeader>
        <CardFooter><Button variant="destructive" onClick={() => setDeleteOpen(true)}><Trash2 /> Delete my account</Button></CardFooter>
      </Card>
      )}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>All salary records, budgets, expenses, goals and chats will be erased.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Alert tone="critical">Consider exporting your data first.</Alert>
            {needsPassword ? (
              <Field label="Password" htmlFor="del-pw"><Input id="del-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            ) : (
              <p className="text-sm text-muted-foreground">You sign in with Google, so no password is needed. If you signed in more than 15 minutes ago, sign out and back in first.</p>
            )}
            <Field label='Type "DELETE" to confirm' htmlFor="del-confirm"><Input id="del-confirm" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={(needsPassword && !password) || confirmation !== 'DELETE'} loading={remove.isPending} onClick={() => remove.mutate()}>Delete forever</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
