import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
      },
      mutations: { retry: false },
    },
  });
}

/** Financial data is interlinked: refresh every derived view after a write. */
export function invalidateFinance(client: QueryClient) {
  const keys = ['transactions', 'dashboard', 'portfolio', 'analytics', 'notifications', 'budgets', 'goals', 'investments', 'salary', 'commitments', 'reports', 'recurring', 'onboarding', 'net-worth'];
  return Promise.all(keys.map((k) => client.invalidateQueries({ queryKey: [k] })));
}
