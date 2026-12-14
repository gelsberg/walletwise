import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Category, Kind } from '@/lib/types';

export function useCategories(kind?: Kind) {
  return useQuery({
    queryKey: ['categories', kind ?? 'all'],
    queryFn: () => api<Category[]>('/categories', { query: { kind } }),
    staleTime: 5 * 60_000,
  });
}
