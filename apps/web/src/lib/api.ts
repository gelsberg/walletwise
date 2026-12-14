/**
 * Thin fetch wrapper for the Walletwise API.
 * - Session lives in an HTTP-only cookie (never readable here).
 * - The CSRF token (from /auth/me or login) is kept in memory and sent on writes.
 */
// An empty VITE_API_URL (the Docker default) means same-origin '/api'.
const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/$/, '') || '/api';

let csrfToken = '';
/** Long enough for a sleeping free-tier server to wake up (~50 s), short enough that nothing spins forever. */
const REQUEST_TIMEOUT_MS = 60_000;
export function setCsrfToken(token: string) {
  csrfToken = token;
}

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** class-validator messages, e.g. ["amount must be greater than zero"] */
  get validationMessages(): string[] {
    return Array.isArray(this.details) ? (this.details as string[]) : [];
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
  /** Sent as Idempotency-Key on create requests, so a double-submit or retry can't create a duplicate. */
  idempotencyKey?: string;
}

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const qs = params.toString();
  return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  let response: Response;
  // Older browsers (e.g. iOS Safari < 17.4) lack these APIs: they simply get no time limit.
  const canTimeout = typeof AbortSignal.timeout === 'function' && typeof AbortSignal.any === 'function';
  const timeout = canTimeout ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body,
      credentials: 'include',
      signal: timeout && options.signal ? AbortSignal.any([options.signal, timeout]) : (timeout ?? options.signal),
    });
  } catch (error) {
    if (timeout?.aborted) {
      // Safe to retry: create requests carry an idempotency key, so a retry can't duplicate anything.
      throw new ApiError(0, 'Walletwise is taking too long to respond. Please try again.');
    }
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'Can’t reach Walletwise. Check your connection and try again.');
  }

  if (response.status === 401 && path !== '/auth/me' && path !== '/auth/login') {
    window.dispatchEvent(new CustomEvent('walletwise:unauthorized'));
  }
  const text = await response.text();
  const isJson = (response.headers.get('content-type') ?? '').includes('application/json');
  const data = text ? (isJson || !response.ok ? safeJson(text) : text) : undefined;
  if (response.ok && text && !isJson) {
    // e.g. an HTML page from a misrouted request — never hand that to the UI as data.
    throw new ApiError(response.status, 'Unexpected response from the server. Please try again.');
  }
  if (!response.ok) {
    const err = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(response.status, err.message ?? `Request failed (${response.status})`, err.details);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Download a file endpoint (CSV/PDF/JSON) using the session cookie. */
export async function download(path: string, query?: Query, fallbackName = 'download'): Promise<void> {
  const response = await fetch(buildUrl(path, query), { credentials: 'include' });
  if (!response.ok) {
    const text = await response.text();
    const err = (safeJson(text) ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(response.status, err.message ?? 'Download failed');
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const msgs = error.validationMessages;
    return msgs.length ? msgs[0].charAt(0).toUpperCase() + msgs[0].slice(1) : error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}
