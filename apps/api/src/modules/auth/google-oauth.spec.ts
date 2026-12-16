import type { AppConfig } from '../../config/app-config.service';
import { GoogleOAuthService, GoogleSignInError } from './google-oauth.service';

const CLIENT_ID = 'client-123.apps.googleusercontent.com';
const config = {
  get: (key: string) =>
    ({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_REDIRECT_URI: 'http://localhost:5173/api/auth/google/callback', SESSION_SECRET: 'x'.repeat(32) })[key],
} as unknown as AppConfig;
const service = new GoogleOAuthService(config);
const NOW = Date.UTC(2026, 11, 15, 9, 0, 0);

function token(claims: Record<string, unknown>): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'RS256' })}.${enc(claims)}.signature`;
}

const valid = {
  iss: 'https://accounts.google.com',
  aud: CLIENT_ID,
  sub: '1098765',
  email: 'Priya.Sharma@Gmail.com',
  email_verified: true,
  name: 'Priya Sharma',
  nonce: 'n-1',
  iat: NOW / 1000 - 5,
  exp: NOW / 1000 + 3600,
};

function reason(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof GoogleSignInError ? `${error.reason}: ${error.message}` : 'other';
  }
  return undefined;
}

describe('GoogleOAuthService.readIdToken', () => {
  it('returns the profile with a lower-cased email', () => {
    expect(service.readIdToken(token(valid), 'n-1', NOW)).toEqual({ sub: '1098765', email: 'priya.sharma@gmail.com', emailVerified: true, name: 'Priya Sharma' });
  });

  it('falls back to the email name when Google gives no usable name', () => {
    expect(service.readIdToken(token({ ...valid, name: ' ' }), 'n-1', NOW).name).toBe('priya.sharma');
  });

  it('reports an unverified Google email without refusing here', () => {
    expect(service.readIdToken(token({ ...valid, email_verified: false }), 'n-1', NOW).emailVerified).toBe(false);
  });

  it.each([
    ['another issuer', { iss: 'https://evil.example' }, 'Wrong issuer'],
    ['another client', { aud: 'someone-else' }, 'Wrong audience'],
    ['an expired token', { exp: NOW / 1000 - 600 }, 'ID token expired'],
    ['a token from the future', { iat: NOW / 1000 + 600 }, 'ID token issued in the future'],
    ['a different nonce', { nonce: 'replayed' }, 'Nonce mismatch'],
    ['no email', { email: undefined }, 'ID token missing sub or email'],
  ])('rejects %s', (_label, override, message) => {
    expect(reason(() => service.readIdToken(token({ ...valid, ...override }), 'n-1', NOW))).toBe(`failed: ${message}`);
  });

  it('rejects garbage', () => {
    expect(reason(() => service.readIdToken('not-a-jwt', 'n-1', NOW))).toBe('failed: Unreadable ID token');
  });
});
