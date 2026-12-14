import { createHmac, randomBytes } from 'crypto';

/** URL-safe random token suitable for cookies, email links and CSRF tokens. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Tokens are stored only as keyed hashes, so a database leak does not leak live sessions. */
export function hashToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}
