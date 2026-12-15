import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { api, ApiError, setCsrfToken } from '@/lib/api';
import { setDisplayCurrency } from '@/lib/format';
import type { AuthResult, User } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  signIn: (result: AuthResult) => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/**
 * Switches the signed-in session: drops every other user's cached data, then updates the existing
 * ['auth', 'me'] query in place. (Clearing the whole cache first would detach the provider's
 * observer, so the app kept showing the previous state and bounced a fresh sign-in to /login.)
 */
export function setSession(queryClient: QueryClient, result: AuthResult | null) {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  queryClient.setQueryData(['auth', 'me'], result);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const result = await api<AuthResult>('/auth/me');
        return result && typeof result === 'object' && 'user' in result ? result : null;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  React.useEffect(() => {
    if (me.data) {
      setCsrfToken(me.data.csrfToken);
      setDisplayCurrency(me.data.user.preferences.currency);
    }
  }, [me.data]);

  React.useEffect(() => {
    const onUnauthorized = () => {
      queryClient.setQueryData(['auth', 'me'], null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    };
    window.addEventListener('walletwise:unauthorized', onUnauthorized);
    return () => window.removeEventListener('walletwise:unauthorized', onUnauthorized);
  }, [queryClient]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user: me.data?.user ?? null,
      status: me.isPending ? 'loading' : me.data ? 'authenticated' : 'anonymous',
      signIn: (result) => {
        setCsrfToken(result.csrfToken);
        setDisplayCurrency(result.user.preferences.currency);
        setSession(queryClient, result);
      },
      signOut: async () => {
        try {
          await api('/auth/logout', { method: 'POST' });
        } finally {
          setCsrfToken('');
          setSession(queryClient, null);
        }
      },
      refresh: () => queryClient.invalidateQueries({ queryKey: ['auth', 'me'] }),
    }),
    [me.data, me.isPending, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
