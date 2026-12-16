import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Field } from '@/components/common';
import { Logo } from '@/components/layout/app-shell';
import { SiteFooter } from '@/components/site-footer';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import type { AuthResult } from '@/lib/types';
import { passwordRule } from '@/lib/validation';
import { useAuth } from './auth-context';
import { AuthIllustration } from './auth-illustration';
import { GoogleSignIn, GoogleSignInError } from './google-sign-in';
import { TryDemoButton } from '@/features/demo/demo';
import { askForFeedbackAfterSignIn } from '@/features/feedback/feedback-dialog';

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-12">
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-7 rounded-xl border bg-card p-6 shadow-[0_1px_2px_rgba(24,24,27,0.04),0_12px_32px_-20px_rgba(24,24,27,0.18)] sm:p-7">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
        <SiteFooter compact className="text-xs" />
      </div>
      <aside className="brand-surface relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:p-12 xl:p-16">
        <p className="relative text-[13px] font-medium text-white/50">Plan · Track · Save</p>
        <div className="relative mt-6 max-w-lg">
          <h2 className="text-[40px] font-semibold leading-[1.06] tracking-[-0.04em] text-white xl:text-[46px]">
            Your salary deserves a <span className="text-white/45">strategy.</span>
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-white/65">Decide where every rupee goes before you spend it — then see how the month actually went.</p>
        </div>
        {/* Fills the remaining height; the SVG scales down on short screens instead of pushing the text off. */}
        <div className="relative mt-8 flex min-h-0 flex-1 items-end justify-center">
          <AuthIllustration className="h-full max-h-[480px] w-full max-w-[580px]" />
        </div>
      </aside>
    </div>
  );
}

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative">
      <Input type={visible ? 'text' : 'password'} className="pr-10" {...props} />
      <button type="button" onClick={() => setVisible((v) => !v)} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground" aria-label={visible ? 'Hide password' : 'Show password'}>
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  const mutation = useMutation({
    mutationFn: (v: z.infer<typeof loginSchema>) => api<AuthResult>('/auth/login', { method: 'POST', body: v }),
    onSuccess: (result) => {
      signIn(result);
      // Returning users get a short "what would you like us to improve?" prompt once the app loads.
      if (result.user.onboardingCompleted) askForFeedbackAfterSignIn();
      navigate(result.user.onboardingCompleted ? '/' : '/onboarding', { replace: true });
    },
  });
  const e = form.formState.errors;
  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to see your plan for this month." footer={<>New to Walletwise? <Link to="/register" className="font-medium text-foreground underline decoration-slate-300 underline-offset-4 hover:decoration-foreground">Create an account</Link></>}>
      <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
        {mutation.isError ? <Alert tone="critical">{errorMessage(mutation.error)}</Alert> : <GoogleSignInError reason={params.get('oauth')} />}
        <Field label="Email" htmlFor="email" error={e.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!e.email} {...form.register('email')} />
        </Field>
        <Field label="Password" htmlFor="password" error={e.password?.message}>
          <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!e.password} {...form.register('password')} />
        </Field>
        <div className="-mt-1 text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-foreground underline decoration-slate-300 underline-offset-4 hover:decoration-foreground">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" className="mt-1 w-full" loading={mutation.isPending}>
          Sign in
        </Button>
        <GoogleSignIn />
        <TryDemoButton className="mt-1" />
      </form>
    </AuthLayout>
  );
}

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  password: passwordRule,
});

export function RegisterPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const form = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema), defaultValues: { name: '', email: '', password: '' } });
  const mutation = useMutation({
    mutationFn: (v: z.infer<typeof registerSchema>) => api<AuthResult>('/auth/register', { method: 'POST', body: v }),
    onSuccess: (result) => {
      signIn(result);
      navigate('/onboarding', { replace: true });
    },
  });
  const e = form.formState.errors;
  return (
    <AuthLayout title="Create your account" subtitle="Takes a minute. Your data stays private to you." footer={<>Already have an account? <Link to="/login" className="font-medium text-foreground underline decoration-slate-300 underline-offset-4 hover:decoration-foreground">Sign in</Link></>}>
      <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
        {mutation.isError && <Alert tone="critical">{errorMessage(mutation.error)}</Alert>}
        <Field label="Full name" htmlFor="name" error={e.name?.message}>
          <Input id="name" autoComplete="name" aria-invalid={!!e.name} {...form.register('name')} />
        </Field>
        <Field label="Email" htmlFor="email" error={e.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!e.email} {...form.register('email')} />
        </Field>
        <Field label="Password" htmlFor="password" error={e.password?.message} hint="At least 8 characters with a letter and a number.">
          <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!e.password} {...form.register('password')} />
        </Field>
        <Button type="submit" size="lg" className="mt-1 w-full" loading={mutation.isPending}>
          Create account
        </Button>
        <GoogleSignIn />
        <TryDemoButton className="mt-1" />
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const form = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().trim().email('Enter a valid email address') })), defaultValues: { email: '' } });
  const mutation = useMutation({ mutationFn: (v: { email: string }) => api<{ message: string }>('/auth/forgot-password', { method: 'POST', body: v }) });
  return (
    <AuthLayout title="Reset your password" subtitle="We’ll email you a link to choose a new password." footer={<Link to="/login" className="font-medium text-foreground underline decoration-slate-300 underline-offset-4 hover:decoration-foreground">Back to sign in</Link>}>
      {mutation.isSuccess ? (
        <Alert tone="success" title="Check your email">
          {mutation.data.message} The link expires in 1 hour.
        </Alert>
      ) : (
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          {mutation.isError && <Alert tone="critical">{errorMessage(mutation.error)}</Alert>}
          <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" {...form.register('email')} />
          </Field>
          <Button type="submit" size="lg" className="mt-1 w-full" loading={mutation.isPending}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

const resetSchema = z
  .object({ password: passwordRule, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const form = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { password: '', confirm: '' } });
  const mutation = useMutation({ mutationFn: (v: { password: string }) => api('/auth/reset-password', { method: 'POST', body: { token, password: v.password } }) });
  const e = form.formState.errors;
  return (
    <AuthLayout title="Choose a new password" footer={<Link to="/login" className="font-medium text-foreground underline decoration-slate-300 underline-offset-4 hover:decoration-foreground">Back to sign in</Link>}>
      {!token ? (
        <Alert tone="critical">This reset link is incomplete. Request a new one.</Alert>
      ) : mutation.isSuccess ? (
        <div className="grid gap-4">
          <Alert tone="success" title="Password updated">You’ve been signed out everywhere. Sign in with your new password.</Alert>
          <Button asChild size="lg" className="w-full">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          {mutation.isError && <Alert tone="critical">{errorMessage(mutation.error)}</Alert>}
          <Field label="New password" htmlFor="password" error={e.password?.message}>
            <PasswordInput id="password" autoComplete="new-password" {...form.register('password')} />
          </Field>
          <Field label="Confirm password" htmlFor="confirm" error={e.confirm?.message}>
            <PasswordInput id="confirm" autoComplete="new-password" {...form.register('confirm')} />
          </Field>
          <Button type="submit" size="lg" className="mt-1 w-full" loading={mutation.isPending}>
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { refresh, status } = useAuth();
  const mutation = useMutation({ mutationFn: () => api('/auth/verify-email', { method: 'POST', body: { token } }), onSuccess: () => refresh() });
  const started = React.useRef(false);
  React.useEffect(() => {
    if (token && !started.current) {
      started.current = true;
      mutation.mutate();
    }
  }, [token, mutation]);
  return (
    <AuthLayout title="Email verification">
      {mutation.isPending && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Verifying…
        </p>
      )}
      {mutation.isSuccess && (
        <div className="grid gap-4">
          <Alert tone="success" title="Email verified">
            <span className="inline-flex items-center gap-1">
              <CircleCheck className="size-4" /> Thanks — your email is confirmed.
            </span>
          </Alert>
          <Button asChild size="lg" className="w-full">
            <Link to={status === 'authenticated' ? '/' : '/login'}>Continue</Link>
          </Button>
        </div>
      )}
      {(mutation.isError || !token) && (
        <Alert tone="critical" title="Link invalid">
          {token ? errorMessage(mutation.error) : 'This verification link is incomplete.'} You can request a new link from the banner after signing in.
        </Alert>
      )}
    </AuthLayout>
  );
}
