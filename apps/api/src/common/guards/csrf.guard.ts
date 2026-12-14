import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { timingSafeEqual } from 'crypto';
import { SKIP_CSRF_KEY } from '../decorators/public.decorator';
import type { AuthenticatedRequest } from '../types';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CSRF_HEADER = 'x-csrf-token';

/**
 * Synchroniser-token CSRF protection for authenticated, state-changing requests.
 * The token is bound to the server-side session and returned to the SPA via /auth/me.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(request.method)) return true;
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip || !request.user) return true;

    const header = request.headers[CSRF_HEADER];
    const provided = Buffer.from(typeof header === 'string' ? header : '');
    const expected = Buffer.from(request.user.csrfToken);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new ForbiddenException('Invalid or missing CSRF token');
    }
    return true;
  }
}
