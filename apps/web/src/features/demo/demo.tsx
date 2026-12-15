import { useMutation } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { api, errorMessage } from '@/lib/api';
import type { AuthResult } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Starts a throwaway account filled with sample data and opens the dashboard. */
export function useStartDemo() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<AuthResult>('/auth/demo', { method: 'POST' }),
    onSuccess: (result) => {
      signIn(result);
      navigate('/', { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** "Just looking?" link for the sign-in and sign-up pages. */
export function TryDemoButton({ className }: { className?: string }) {
  const demo = useStartDemo();
  return (
    <p className={cn('text-center text-sm text-muted-foreground', className)}>
      Just looking?{' '}
      <button
        type="button"
        onClick={() => demo.mutate()}
        disabled={demo.isPending}
        className="font-medium text-foreground underline decoration-slate-300 underline-offset-4 hover:decoration-foreground disabled:opacity-60"
      >
        {demo.isPending ? 'Setting up sample data…' : 'Try it with sample data'}
      </button>
    </p>
  );
}

/**
 * Shown on every page of a sample account, so nobody mistakes the numbers for their own. Signing
 * out deletes the sample account, so "Create my account" signs out first.
 */
export function DemoBanner() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  if (!user?.isDemo) return null;
  return (
    <div role="note" aria-label="Sample data" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-iris/30 bg-iris-soft px-4 py-3 text-sm text-foreground">
      <FlaskConical className="size-4 shrink-0 text-iris-strong" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">You’re looking at sample data.</span> None of it is real. It’s deleted when you sign out, or 24 hours after you started.
      </p>
      <Button
        size="sm"
        onClick={async () => {
          await signOut();
          navigate('/register');
        }}
      >
        Create my own account
      </Button>
    </div>
  );
}
