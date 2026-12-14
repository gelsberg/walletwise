/**
 * Display formatting only. All financial arithmetic happens on the server;
 * these helpers turn the server's decimal strings into Indian-convention text.
 */
let currentCurrency = 'INR';
export function setDisplayCurrency(code: string) {
  currentCurrency = code || 'INR';
}

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, decimals: boolean): Intl.NumberFormat {
  const key = `${currency}:${decimals}`;
  if (!formatters.has(key)) {
    formatters.set(
      key,
      new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency,
        minimumFractionDigits: decimals ? 2 : 0,
        maximumFractionDigits: decimals ? 2 : 0,
      }),
    );
  }
  return formatters.get(key)!;
}

/** ₹33,000 · ₹1,25,000 · ₹1,499.50 (decimals shown only when non-zero). */
export function formatMoney(value: string | number | null | undefined, opts: { currency?: string; decimals?: boolean; signed?: boolean } = {}): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  const decimals = opts.decimals ?? !Number.isInteger(Math.round(n * 100) / 100);
  const text = formatter(opts.currency ?? currentCurrency, decimals).format(Math.abs(n));
  if (n < 0) return `-${text}`;
  return opts.signed && n > 0 ? `+${text}` : text;
}

/** Compact axis labels: ₹12K, ₹1.2L, ₹3.4Cr */
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const symbol = currentCurrency === 'INR' ? '₹' : '';
  if (abs >= 1e7) return `${sign}${symbol}${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}${symbol}${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}${symbol}${trim(abs / 1e3)}K`;
  return `${sign}${symbol}${abs}`;
}

function trim(n: number): string {
  return n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '');
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthName(month: number, short = false): string {
  const name = MONTHS[month - 1] ?? '';
  return short ? name.slice(0, 3) : name;
}

export function formatDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  if (!iso) return '—';
  const date = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return new Intl.DateTimeFormat('en-IN', opts).format(date);
}

export function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

/** Today's date in India as YYYY-MM-DD (the API rejects future dates in IST). */
export function todayIso(timeZone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function currentYearMonth(timeZone = 'Asia/Kolkata'): { year: number; month: number } {
  const [y, m] = todayIso(timeZone).split('-').map(Number);
  return { year: y, month: m };
}

export function shiftMonth(ym: { year: number; month: number }, delta: number) {
  const index = ym.year * 12 + ym.month - 1 + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function humanize(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

export const PAYMENT_METHODS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'CASH', label: 'Cash' },
  { value: 'DEBIT_CARD', label: 'Debit card' },
  { value: 'CREDIT_CARD', label: 'Credit card' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'OTHER', label: 'Other' },
] as const;

export function paymentLabel(value: string): string {
  return PAYMENT_METHODS.find((p) => p.value === value)?.label ?? humanize(value);
}
