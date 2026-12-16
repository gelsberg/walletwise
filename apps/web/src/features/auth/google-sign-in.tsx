import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/misc';
import { api, buildUrl } from '@/lib/api';

/** Whether the server has Google sign-in set up; the button stays hidden until it says yes. */
function useGoogleEnabled(): boolean {
  const providers = useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: () => api<{ google: boolean }>('/auth/providers'),
    staleTime: Infinity,
    retry: false,
  });
  return providers.data?.google === true;
}

/** Google's "G" mark, in its own colours as Google's branding guidelines require. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/**
 * An "or" divider plus "Continue with Google", shown below the email form's main button. It's a plain link: the
 * whole page goes to the API, which redirects to Google and back, then into the app.
 */
export function GoogleSignIn() {
  if (!useGoogleEnabled()) return null;
  return (
    <>
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button asChild variant="outline" size="lg" className="w-full">
        <a href={buildUrl('/auth/google')}>
          <GoogleMark />
          Continue with Google
        </a>
      </Button>
    </>
  );
}

const OAUTH_MESSAGES: Record<string, { tone: 'info' | 'critical'; text: string }> = {
  cancelled: { tone: 'info', text: 'Google sign-in was cancelled.' },
  expired: { tone: 'critical', text: 'That Google sign-in took too long or was opened in another tab. Please try again.' },
  unverified: { tone: 'critical', text: 'Google hasn’t verified the email on that account, so we can’t use it to sign you in.' },
  failed: { tone: 'critical', text: 'We couldn’t sign you in with Google. Please try again, or use your email and password.' },
};

/** The result of a Google sign-in that bounced back to /login?oauth=<reason>. */
export function GoogleSignInError({ reason }: { reason: string | null }) {
  const message = reason ? OAUTH_MESSAGES[reason] : undefined;
  return message ? <Alert tone={message.tone}>{message.text}</Alert> : null;
}
