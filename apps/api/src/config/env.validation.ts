/** Fail fast on startup when required configuration is missing or unsafe. */
export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  WEB_APP_URL: string;
  CORS_ORIGINS: string[];
  DATABASE_URL: string;
  SESSION_SECRET: string;
  SESSION_TTL_DAYS: number;
  COOKIE_SECURE: boolean;
  COOKIE_DOMAIN?: string;
  COOKIE_SAMESITE: 'lax' | 'strict' | 'none';
  SMTP_HOST?: string;
  SMTP_PORT: number;
  SMTP_USER?: string;
  SMTP_PASSWORD?: string;
  SMTP_FROM: string;
  FEEDBACK_EMAIL?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL: string;
  OPENAI_BASE_URL?: string;
  RATE_LIMIT_TTL_SECONDS: number;
  RATE_LIMIT_MAX: number;
  AUTH_RATE_LIMIT_MAX: number;
  /** Google sign-in is on only when both the client id and secret are set. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Where Google sends the browser back to; must be listed exactly in the Google Cloud console. */
  GOOGLE_REDIRECT_URI: string;
}

function bool(v: unknown, fallback: boolean): boolean {
  if (v === undefined || v === '') return fallback;
  return String(v).toLowerCase() === 'true';
}

function int(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && v !== '' && v !== undefined ? Math.trunc(n) : fallback;
}

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const errors: string[] = [];
  const nodeEnv = (raw.NODE_ENV as AppEnv['NODE_ENV']) || 'development';
  const secret = String(raw.SESSION_SECRET ?? '');
  if (!raw.DATABASE_URL) errors.push('DATABASE_URL is required');
  if (secret.length < 32) errors.push('SESSION_SECRET must be at least 32 characters');
  if (nodeEnv === 'production' && secret.startsWith('change-me')) {
    errors.push('SESSION_SECRET must be changed in production');
  }
  const sameSite = (String(raw.COOKIE_SAMESITE || 'lax').toLowerCase()) as AppEnv['COOKIE_SAMESITE'];
  if (!['lax', 'strict', 'none'].includes(sameSite)) errors.push('COOKIE_SAMESITE must be lax, strict or none');
  const cookieSecure = bool(raw.COOKIE_SECURE, nodeEnv === 'production');
  if (sameSite === 'none' && !cookieSecure) errors.push('COOKIE_SAMESITE=none requires COOKIE_SECURE=true');
  const googleId = String(raw.GOOGLE_CLIENT_ID ?? '').trim();
  const googleSecret = String(raw.GOOGLE_CLIENT_SECRET ?? '').trim();
  if (Boolean(googleId) !== Boolean(googleSecret)) errors.push('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither');
  if (errors.length) throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);

  // Render sets RENDER_EXTERNAL_URL (https://<service>.onrender.com) automatically.
  const webAppUrl = String(raw.WEB_APP_URL || raw.RENDER_EXTERNAL_URL || 'http://localhost:5173').replace(/\/$/, '');

  return {
    NODE_ENV: nodeEnv,
    PORT: int(raw.PORT, 4000),
    WEB_APP_URL: webAppUrl,
    CORS_ORIGINS: String(raw.CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean),
    DATABASE_URL: String(raw.DATABASE_URL),
    SESSION_SECRET: secret,
    SESSION_TTL_DAYS: int(raw.SESSION_TTL_DAYS, 14),
    COOKIE_SECURE: cookieSecure,
    COOKIE_DOMAIN: raw.COOKIE_DOMAIN ? String(raw.COOKIE_DOMAIN) : undefined,
    COOKIE_SAMESITE: sameSite,
    SMTP_HOST: raw.SMTP_HOST ? String(raw.SMTP_HOST) : undefined,
    SMTP_PORT: int(raw.SMTP_PORT, 587),
    SMTP_USER: raw.SMTP_USER ? String(raw.SMTP_USER) : undefined,
    SMTP_PASSWORD: raw.SMTP_PASSWORD ? String(raw.SMTP_PASSWORD) : undefined,
    SMTP_FROM: String(raw.SMTP_FROM || 'Walletwise <no-reply@walletwise.local>'),
    FEEDBACK_EMAIL: raw.FEEDBACK_EMAIL ? String(raw.FEEDBACK_EMAIL).trim() : undefined,
    OPENAI_API_KEY: raw.OPENAI_API_KEY ? String(raw.OPENAI_API_KEY) : undefined,
    OPENAI_MODEL: String(raw.OPENAI_MODEL || 'gpt-4o-mini'),
    OPENAI_BASE_URL: raw.OPENAI_BASE_URL ? String(raw.OPENAI_BASE_URL) : undefined,
    RATE_LIMIT_TTL_SECONDS: int(raw.RATE_LIMIT_TTL_SECONDS, 60),
    RATE_LIMIT_MAX: int(raw.RATE_LIMIT_MAX, 120),
    AUTH_RATE_LIMIT_MAX: int(raw.AUTH_RATE_LIMIT_MAX, 10),
    GOOGLE_CLIENT_ID: googleId || undefined,
    GOOGLE_CLIENT_SECRET: googleSecret || undefined,
    // The API is reached through the web origin under /api in every supported layout (Vite proxy, nginx, Render).
    GOOGLE_REDIRECT_URI: String(raw.GOOGLE_REDIRECT_URI || `${webAppUrl}/api/auth/google/callback`).trim(),
  };
}
