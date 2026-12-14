import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfig } from '../../config/app-config.service';
import type { AuthUser } from '../../common/types';
import { hashToken, randomToken } from '../../common/utils/crypto';
import { PrismaService } from '../../prisma/prisma.service';

export const SESSION_COOKIE = 'sw_session';
const TOUCH_INTERVAL_MS = 60 * 60 * 1000; // extend sliding expiry at most hourly

/** Server-side sessions referenced by an opaque, HTTP-only cookie. */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  private get ttlMs(): number {
    return this.config.get('SESSION_TTL_DAYS') * 24 * 60 * 60 * 1000;
  }

  private hash(token: string): string {
    return hashToken(token, this.config.get('SESSION_SECRET'));
  }

  cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      sameSite: this.config.get('COOKIE_SAMESITE'),
      domain: this.config.get('COOKIE_DOMAIN'),
      path: '/',
      maxAge: this.ttlMs,
    };
  }

  readCookie(request: Request): string | undefined {
    const value = (request.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    return typeof value === 'string' && value.length > 0 && value.length < 200 ? value : undefined;
  }

  async create(userId: string, userAgent: string | undefined, response: Response): Promise<{ csrfToken: string }> {
    const token = randomToken();
    const csrfToken = randomToken();
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: this.hash(token),
        csrfToken,
        userAgent: userAgent?.slice(0, 255),
        expiresAt: new Date(Date.now() + this.ttlMs),
      },
    });
    response.cookie(SESSION_COOKIE, token, this.cookieOptions());
    return { csrfToken };
  }

  async resolve(token: string): Promise<AuthUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: this.hash(token) },
      include: { user: { select: { id: true, email: true, name: true } } },
    });
    if (!session) return null;
    const now = Date.now();
    if (session.expiresAt.getTime() <= now) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }
    if (now - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.session
        .update({
          where: { id: session.id },
          data: { lastUsedAt: new Date(now), expiresAt: new Date(now + this.ttlMs) },
        })
        .catch(() => undefined);
    }
    return {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      sessionId: session.id,
      csrfToken: session.csrfToken,
    };
  }

  async destroy(sessionId: string, response?: Response): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
    if (response) this.clearCookie(response);
  }

  clearCookie(response: Response): void {
    const { maxAge: _maxAge, ...options } = this.cookieOptions();
    response.clearCookie(SESSION_COOKIE, options);
  }

  async destroyAllForUser(userId: string, exceptSessionId?: string): Promise<number> {
    const result = await this.prisma.session.deleteMany({
      where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    });
    return result.count;
  }

  async purgeExpired(): Promise<number> {
    const result = await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return result.count;
  }
}
