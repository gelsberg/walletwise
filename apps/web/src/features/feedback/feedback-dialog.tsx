import { useMutation, useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import * as React from 'react';
import { useLocation } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Alert } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import type { FeedbackArea } from '@/lib/types';
import { cn } from '@/lib/utils';

const ASK_AFTER_SIGN_IN_KEY = 'sw-feedback-ask';
const MAX_LENGTH = 2000;

const AREAS: { value: FeedbackArea; label: string }[] = [
  { value: 'BUDGET', label: 'Budget planning' },
  { value: 'EXPENSES', label: 'Expense tracking' },
  { value: 'GOALS_INVESTMENTS', label: 'Goals & investments' },
  { value: 'REPORTS', label: 'Reports & insights' },
  { value: 'ASSISTANT', label: 'Walletwise AI' },
  { value: 'DESIGN', label: 'Design & ease of use' },
  { value: 'OTHER', label: 'Something else' },
];

/** Call after a successful sign-in: the app shell will then ask for feedback (if the server agrees). */
export function askForFeedbackAfterSignIn() {
  sessionStorage.setItem(ASK_AFTER_SIGN_IN_KEY, '1');
}

interface FeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when the dialog closes without the user sending anything. */
  onSkip?: () => void;
  /** "prompt" = we asked them after sign-in; "manual" = they opened it from the account menu. */
  variant?: 'prompt' | 'manual';
}

export function FeedbackDialog({ open, onOpenChange, onSkip, variant = 'manual' }: FeedbackDialogProps) {
  const location = useLocation();
  const [area, setArea] = React.useState<FeedbackArea | null>(null);
  const [message, setMessage] = React.useState('');
  const [error, setError] = React.useState<string>();
  const sent = React.useRef(false);

  const mutation = useMutation({
    mutationFn: () =>
      api('/feedback', {
        method: 'POST',
        body: { message: message.trim(), ...(area ? { area } : {}), ...(/^\/[\w\-/]*$/.test(location.pathname) ? { page: location.pathname } : {}) },
      }),
    onSuccess: () => {
      sent.current = true;
      toast.success('Thank you! Your feedback helps shape Walletwise.');
      onOpenChange(false);
    },
  });

  // Fresh form each time the dialog opens.
  React.useEffect(() => {
    if (open) {
      sent.current = false;
      setArea(null);
      setMessage('');
      setError(undefined);
      mutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleOpenChange = (next: boolean) => {
    if (!next && !sent.current) onSkip?.();
    onOpenChange(next);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 3) {
      setError('Tell us a little more (at least 3 characters)');
      return;
    }
    setError(undefined);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>What would you like us to improve?</DialogTitle>
            <DialogDescription>
              {variant === 'prompt'
                ? 'Quick question while you’re here: what would make Walletwise more useful for you?'
                : 'Ideas, annoyances, missing features: tell us anything that would make Walletwise better for you.'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5">
            {mutation.isError && <Alert tone="critical">{errorMessage(mutation.error)}</Alert>}

            <fieldset className="grid gap-2">
              <legend className="mb-2 text-[13px] font-medium leading-none">
                Which part of the app? <span className="font-normal text-muted-foreground">(optional)</span>
              </legend>
              <div role="radiogroup" aria-label="Area to improve" className="flex flex-wrap gap-2">
                {AREAS.map((o) => {
                  const active = area === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setArea(active ? null : o.value)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      {active && <Check className="size-3.5" strokeWidth={2.5} aria-hidden />}
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <Field
              label="Your suggestion"
              htmlFor="feedback-message"
              error={error}
              hint={<span className="tabular">{message.length}/{MAX_LENGTH}</span>}
            >
              <Textarea
                id="feedback-message"
                rows={4}
                maxLength={MAX_LENGTH}
                placeholder="e.g. I’d like to copy last month’s budget in one click"
                aria-invalid={!!error}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                autoFocus
              />
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              {variant === 'prompt' ? 'Not now' : 'Cancel'}
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Send feedback
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Asks "What would you like us to improve?" once, shortly after the user signs in.
 * The server decides whether it's due (onboarding done, not asked in the last 30 days).
 */
export function SignInFeedbackPrompt() {
  // Read once per mount; state survives StrictMode's simulated remount, the storage flag does not need to.
  const [justSignedIn] = React.useState(() => sessionStorage.getItem(ASK_AFTER_SIGN_IN_KEY) === '1');
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (justSignedIn) sessionStorage.removeItem(ASK_AFTER_SIGN_IN_KEY);
  }, [justSignedIn]);

  const prompt = useQuery({
    queryKey: ['feedback', 'prompt'],
    queryFn: () => api<{ show: boolean }>('/feedback/prompt'),
    enabled: justSignedIn,
    staleTime: Infinity,
    retry: false,
  });

  const due = justSignedIn && prompt.data?.show === true;
  React.useEffect(() => {
    if (!due) return;
    // Let the dashboard appear first so the question doesn't feel like a wall.
    const timer = window.setTimeout(() => setOpen(true), 1200);
    return () => window.clearTimeout(timer);
  }, [due]);

  return (
    <FeedbackDialog
      open={open}
      onOpenChange={setOpen}
      variant="prompt"
      onSkip={() => {
        api('/feedback/prompt/dismiss', { method: 'POST' }).catch(() => undefined);
      }}
    />
  );
}
