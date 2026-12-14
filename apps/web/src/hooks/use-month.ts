import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { currentYearMonth } from '@/lib/format';

/** Selected month kept in the URL (?year=&month=) so views are shareable and survive refresh. */
export function useMonthParam() {
  const [params, setParams] = useSearchParams();
  const fallback = currentYearMonth();
  const year = Number(params.get('year')) || fallback.year;
  const monthRaw = Number(params.get('month'));
  const month = monthRaw >= 1 && monthRaw <= 12 ? monthRaw : fallback.month;
  const value = useMemo(() => ({ year, month }), [year, month]);
  const setValue = useCallback(
    (v: { year: number; month: number }) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('year', String(v.year));
          next.set('month', String(v.month));
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  return [value, setValue] as const;
}
