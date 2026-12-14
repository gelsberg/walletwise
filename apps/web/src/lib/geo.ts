import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Country {
  code: string;
  name: string;
  flag: string;
  /** Calling code without "+", or null when the country has no phone numbering plan. */
  dialCode: string | null;
  currency: string | null;
}

export interface Region {
  code: string;
  name: string;
}

// Reference data barely changes: fetch once per session.
const forever = { staleTime: Infinity, gcTime: Infinity } as const;

export function useCountries() {
  return useQuery({ queryKey: ['geo', 'countries'], queryFn: () => api<Country[]>('/geo/countries'), ...forever });
}

export function useStates(country: string | null) {
  return useQuery({
    queryKey: ['geo', 'states', country],
    queryFn: () => api<Region[]>(`/geo/countries/${country}/states`),
    enabled: Boolean(country),
    ...forever,
  });
}

export function useCities(country: string | null, state: string | null) {
  return useQuery({
    queryKey: ['geo', 'cities', country, state],
    queryFn: () => api<string[]>(`/geo/countries/${country}/states/${state}/cities`),
    enabled: Boolean(country && state),
    ...forever,
  });
}
