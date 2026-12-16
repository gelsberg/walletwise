import { createHash, timingSafeEqual } from 'crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfig } from '../../config/app-config.service';
import { hashToken, randomToken } from '../../common/utils/crypto';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
/** How long someone has to finish choosing an account on Google's page. */
const FLOW_TTL_MS = 10 * 60 * 1000;
/** Allowed clock difference when checking the ID token's times. */
const CLOCK_SKEW_S = 120;

export const OAUTH_COOKIE = 'sw_oauth';

/** The parts of a Google ID token Walletwise uses. */
export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

/** Why a Google sign-in didn't finish, as shown to the user on the sign-in page (`/login?oauth=<reason>`). */
export type GoogleFailure = 'cancelled' | 'expired' | 'unverified' | 'failed';

export class GoogleSignInError extends Error {
  constructor(
    readonly reason: GoogleFailure,
    detail: string,
  ) {
    super(detail);
  }
}

interface FlowState {
  state: string;
  verifier: string;
  nonce: string;
  exp: number;
}

/**
 * The OAuth 2.0 / OpenID Connect side of "Continue with Google" (authorization code flow with PKCE).
 * The random state, PKCE verifier and nonce live in a short-lived signed HTTP-only cookie, so no
 * server-side storage is needed between the redirect to Google and the callback.
 */
@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);

  constructor(private readonly config: AppConfig) {}

  get enabled(): boolean {
    return Boolean(this.config.get('GOOGLE_CLIENT_ID') && this.config.get('GOOGLE_CLIENT_SECRET'));
  }

  /** Starts the flow: remembers state/verifier/nonce in a cookie and returns Google's consent URL. */
  begin(res: Response): string {
    this.assertEnabled();
    const flow: FlowState = { state: randomToken(), verifier: randomToken(48), nonce: randomToken(), exp: Date.now() + FLOW_TTL_MS };
    res.cookie(OAUTH_COOKIE, this.sign(flow), this.cookieOptions());
    const params = new URLSearchParams({
      client_id: this.config.get('GOOGLE_CLIENT_ID')!,
      redirect_uri: this.config.get('GOOGLE_REDIRECT_URI'),
      response_type: 'code',
      scope: 'openid email profile',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
      code_challenge_method: 'S256',
      // Let people with several Google accounts pick which one to use.
      prompt: 'select_account',
    });
    return `${AUTHORIZE_URL}?${params.toString()}`;
  }

  /** Finishes the flow: checks state, swaps the code for an ID token and returns the verified profile. */
  async complete(req: Request, res: Response): Promise<GoogleProfile> {
    this.assertEnabled();
    const cookie = (req.cookies as Record<string, string> | undefined)?.[OAUTH_COOKIE];
    this.clearCookie(res);
    const query = req.query as Record<string, unknown>;
    if (query.error === 'access_denied') throw new GoogleSignInError('cancelled', 'User cancelled on Google');
    if (typeof query.error === 'string') throw new GoogleSignInError('failed', `Google returned error ${query.error.slice(0, 60)}`);

    const flow = cookie ? this.verify(cookie) : null;
    if (!flow || flow.exp < Date.now()) throw new GoogleSignInError('expired', 'Sign-in cookie missing or expired');
    if (typeof query.state !== 'string' || !safeEqual(query.state, flow.state)) {
      throw new GoogleSignInError('expired', 'State mismatch');
    }
    if (typeof query.code !== 'string' || !query.code) throw new GoogleSignInError('failed', 'No authorization code');

    const idToken = await this.exchangeCode(query.code, flow.verifier);
    const profile = this.readIdToken(idToken, flow.nonce);
    if (!profile.emailVerified) throw new GoogleSignInError('unverified', 'Google email not verified');
    return profile;
  }

  /**
   * Checks the ID token's claims. Its signature isn't checked because the token comes straight from
   * Google's token endpoint over TLS in exchange for a one-time code and our client secret, which
   * OpenID Connect Core §3.1.3.7 accepts in place of signature validation.
   */
  readIdToken(idToken: string, expectedNonce: string, nowMs = Date.now()): GoogleProfile {
    let claims: Record<string, unknown>;
    try {
      const [, payload] = idToken.split('.');
      claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new GoogleSignInError('failed', 'Unreadable ID token');
    }
    const now = Math.floor(nowMs / 1000);
    const aud = claims.aud;
    const audOk = aud === this.config.get('GOOGLE_CLIENT_ID') || (Array.isArray(aud) && aud.includes(this.config.get('GOOGLE_CLIENT_ID')));
    if (!GOOGLE_ISSUERS.has(String(claims.iss))) throw new GoogleSignInError('failed', 'Wrong issuer');
    if (!audOk) throw new GoogleSignInError('failed', 'Wrong audience');
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < now) throw new GoogleSignInError('failed', 'ID token expired');
    if (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_S > now) throw new GoogleSignInError('failed', 'ID token issued in the future');
    if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, expectedNonce)) throw new GoogleSignInError('failed', 'Nonce mismatch');
    if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email.includes('@')) {
      throw new GoogleSignInError('failed', 'ID token missing sub or email');
    }
    const email = claims.email.trim().toLowerCase();
    const name = typeof claims.name === 'string' && claims.name.trim().length >= 2 ? claims.name.trim() : email.split('@')[0];
    return {
      sub: claims.sub,
      email,
      emailVerified: claims.email_verified === true || claims.email_verified === 'true',
      name: name.slice(0, 80),
    };
  }

  private async exchangeCode(code: string, verifier: string): Promise<string> {
    let response: globalThis.Response;
    try {
      response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          code_verifier: verifier,
          client_id: this.config.get('GOOGLE_CLIENT_ID')!,
          client_secret: this.config.get('GOOGLE_CLIENT_SECRET')!,
          redirect_uri: this.config.get('GOOGLE_REDIRECT_URI'),
          grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.warn(`Google token request failed: ${(error as Error).message}`);
      throw new GoogleSignInError('failed', 'Token request failed');
    }
    const body = (await response.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
    if (!response.ok || typeof body.id_token !== 'string') {
      // e.g. redirect_uri_mismatch or invalid_client: a configuration problem worth seeing in the log.
      this.logger.warn(`Google token exchange rejected (${response.status}): ${String(body.error ?? 'no id_token')}`);
      throw new GoogleSignInError('failed', 'Token exchange rejected');
    }
    return body.id_token;
  }

  private assertEnabled(): void {
    if (!this.enabled) throw new NotFoundException('Google sign-in is not set up');
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      // Lax (not Strict) so the cookie comes back on the top-level redirect from accounts.google.com.
      sameSite: 'lax',
      domain: this.config.get('COOKIE_DOMAIN'),
      path: '/',
      maxAge: FLOW_TTL_MS,
    };
  }

  private clearCookie(res: Response): void {
    const { maxAge: _maxAge, ...options } = this.cookieOptions();
    res.clearCookie(OAUTH_COOKIE, options);
  }

  private sign(flow: FlowState): string {
    const payload = Buffer.from(JSON.stringify(flow)).toString('base64url');
    return `${payload}.${hashToken(`oauth:${payload}`, this.config.get('SESSION_SECRET'))}`;
  }

  private verify(value: string): FlowState | null {
    const [payload, signature] = value.split('.');
    if (!payload || !signature || value.length > 1000) return null;
    if (!safeEqual(signature, hashToken(`oauth:${payload}`, this.config.get('SESSION_SECRET')))) return null;
    try {
      const flow = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as FlowState;
      return typeof flow.state === 'string' && typeof flow.verifier === 'string' && typeof flow.nonce === 'string' && typeof flow.exp === 'number' ? flow : null;
    } catch {
      return null;
    }
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
