import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marks a route as reachable without a session. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const SKIP_CSRF_KEY = 'skipCsrf';
/** Unauthenticated form posts (login/register) rely on the Origin check instead of a session-bound token. */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);
