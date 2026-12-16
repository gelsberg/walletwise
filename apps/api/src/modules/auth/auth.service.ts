import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthTokenType } from '@prisma/client';
import type { Response } from 'express';
import { AuditService } from '../../audit/audit.service';
import { AppConfig } from '../../config/app-config.service';
import type { AuthUser } from '../../common/types';
import { hashToken, randomToken } from '../../common/utils/crypto';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService, SecurityEvent } from '../notifications/notifications.service';
import { describeDevice } from '../notifications/spending-signals';
import { DEMO_ACCOUNT_MESSAGE } from '../demo/demo-rules';
import { PublicUser, toPublicUser } from '../users/user-view';
import { ChangePasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './dto/auth.dto';
import { GoogleProfile, GoogleSignInError } from './google-oauth.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

const TOKEN_TTL: Record<AuthTokenType, number> = {
  EMAIL_VERIFICATION: 48 * 60 * 60 * 1000,
  PASSWORD_RESET: 60 * 60 * 1000,
};

/** Failed sign-ins within 15 minutes before the account owner is told. */
const FAILED_LOGIN_ALERT = 5;
/** Failed sign-ins within 15 minutes after which the account refuses sign-in until the window passes. */
const ACCOUNT_LOCK_AFTER = 10;

const GOOGLE_ONLY_MESSAGE = 'This account signs in with Google. Use “Continue with Google”, or reset your password to add one.';

export interface AuthResult {
  user: PublicUser;
  csrfToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
    private readonly notifications: NotificationsService,
  ) {}

  async register(dto: RegisterDto, userAgent: string | undefined, res: Response): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await this.passwords.hash(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          name: dto.name,
          passwordHash,
          profile: { create: {} },
          preference: { create: {} },
        },
        include: { preference: true },
      });
      await this.audit.log('auth.register', created.id, undefined, { device: describeDevice(userAgent) }, tx);
      return created;
    });

    await this.sendVerificationEmail(user.id, user.email, user.name);
    const { csrfToken } = await this.sessions.create(user.id, userAgent, res);
    return { user: toPublicUser(user), csrfToken };
  }

  async login(dto: LoginDto, userAgent: string | undefined, res: Response): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email }, include: { preference: true } });
    if (!user) {
      await this.passwords.verifyDummy(dto.password);
      throw new UnauthorizedException('Incorrect email or password');
    }
    // Per-account limit on top of the per-IP rate limit, so guessing can't continue from many addresses.
    if ((await this.recentFailedLogins(user.id)) >= ACCOUNT_LOCK_AFTER) {
      throw new HttpException('Too many failed attempts on this account. Wait 15 minutes, or reset your password.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!user.passwordHash) {
      await this.passwords.verifyDummy(dto.password);
      throw new UnauthorizedException(user.demoExpiresAt ? 'Incorrect email or password' : GOOGLE_ONLY_MESSAGE);
    }
    const valid = await this.passwords.verify(user.passwordHash, dto.password);
    if (!valid) {
      await this.audit.log('auth.login_failed', user.id);
      await this.warnAboutFailedLogins(user.id);
      throw new UnauthorizedException('Incorrect email or password');
    }
    return this.completeLogin(user.id, userAgent, res);
  }

  /**
   * Signs in with a verified Google profile. Matches the Google account first, then an existing
   * account with the same (Google-verified) email, which is linked; otherwise creates an account.
   * Returns whether onboarding is still to do, which decides where the browser lands.
   */
  async signInWithGoogle(profile: GoogleProfile, userAgent: string | undefined, res: Response): Promise<{ onboardingCompleted: boolean }> {
    const byGoogle = await this.prisma.user.findUnique({ where: { googleId: profile.sub } });
    if (byGoogle) {
      if (byGoogle.demoExpiresAt) throw new GoogleSignInError('failed', 'Google id on a sample account');
      await this.completeLogin(byGoogle.id, userAgent, res, 'google');
      return { onboardingCompleted: Boolean(byGoogle.onboardingCompletedAt) };
    }

    const byEmail = await this.prisma.user.findUnique({ where: { email: profile.email } });
    if (byEmail) {
      if (byEmail.demoExpiresAt) throw new GoogleSignInError('failed', 'Email belongs to a sample account');
      if (byEmail.googleId) throw new GoogleSignInError('failed', 'Account already linked to a different Google account');
      const unverified = !byEmail.emailVerifiedAt;
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: byEmail.id },
          data: {
            googleId: profile.sub,
            emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
            // Nobody had proved they own this email. Whoever set that password may not be the real
            // owner, so it stops working and their sessions end (the owner can set a new one by email).
            ...(unverified ? { passwordHash: null } : {}),
          },
        });
        if (unverified) await tx.session.deleteMany({ where: { userId: byEmail.id } });
        await this.audit.log('auth.google_linked', byEmail.id, undefined, { clearedUnverifiedPassword: unverified }, tx);
      });
      await this.notify(byEmail.id, { kind: 'google_linked' });
      await this.completeLogin(byEmail.id, userAgent, res, 'google');
      return { onboardingCompleted: Boolean(byEmail.onboardingCompletedAt) };
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: profile.email,
          name: profile.name,
          googleId: profile.sub,
          passwordHash: null,
          emailVerifiedAt: new Date(),
          lastLoginAt: new Date(),
          profile: { create: {} },
          preference: { create: {} },
        },
      });
      await this.audit.log('auth.register', user.id, undefined, { device: describeDevice(userAgent), method: 'google' }, tx);
      return user;
    });
    await this.sessions.create(created.id, userAgent, res);
    return { onboardingCompleted: false };
  }

  /** The shared tail of every successful sign-in: last-login time, new-device notice, audit and session. */
  private async completeLogin(userId: string, userAgent: string | undefined, res: Response, method?: 'google'): Promise<AuthResult> {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() }, include: { preference: true } });
    const device = describeDevice(userAgent);
    if (await this.isNewDevice(user.id, device)) await this.notify(user.id, { kind: 'new_device', userAgent });
    await this.audit.log('auth.login', user.id, undefined, method ? { device, method } : { device });
    const { csrfToken } = await this.sessions.create(user.id, userAgent, res);
    return { user: toPublicUser(user), csrfToken };
  }

  async logout(authUser: AuthUser, res: Response): Promise<void> {
    await this.sessions.destroy(authUser.sessionId, res);
    await this.audit.log('auth.logout', authUser.id);
  }

  async me(authUser: AuthUser): Promise<AuthResult> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: authUser.id },
      include: { preference: true },
    });
    return { user: toPublicUser(user), csrfToken: authUser.csrfToken };
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Always respond identically whether or not the account exists.
    if (!user || user.demoExpiresAt) return;
    const token = await this.issueToken(user.id, 'PASSWORD_RESET');
    const link = `${this.config.get('WEB_APP_URL')}/reset-password?token=${encodeURIComponent(token)}`;
    await this.mail.send({
      to: user.email,
      subject: 'Reset your Walletwise password',
      text: `Hi ${user.name},\n\nUse the link below to reset your password. It expires in 1 hour.\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
    });
    await this.audit.log('auth.password_reset_requested', user.id);
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const record = await this.consumeToken(dto.token, 'PASSWORD_RESET');
    const passwordHash = await this.passwords.hash(dto.password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      // A password reset signs out every existing session.
      await tx.session.deleteMany({ where: { userId: record.userId } });
      await this.audit.log('auth.password_reset', record.userId, undefined, undefined, tx);
    });
    await this.notify(record.userId, { kind: 'password_reset' });
  }

  async verifyEmail(token: string): Promise<void> {
    const record = await this.consumeToken(token, 'EMAIL_VERIFICATION');
    await this.prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
    await this.audit.log('auth.email_verified', record.userId);
  }

  async resendVerification(authUser: AuthUser): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: authUser.id } });
    if (user.demoExpiresAt) throw new BadRequestException(DEMO_ACCOUNT_MESSAGE);
    if (user.emailVerifiedAt) throw new BadRequestException('Your email is already verified');
    await this.sendVerificationEmail(user.id, user.email, user.name);
  }

  async changePassword(authUser: AuthUser, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: authUser.id } });
    if (user.demoExpiresAt) throw new BadRequestException(DEMO_ACCOUNT_MESSAGE);
    if (!user.passwordHash) {
      throw new BadRequestException('Your account signs in with Google and has no password yet. Use “Forgot password?” on the sign-in page to set one.');
    }
    if (!(await this.passwords.verify(user.passwordHash, dto.currentPassword))) {
      throw new BadRequestException('Current password is incorrect');
    }
    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await this.sessions.destroyAllForUser(user.id, authUser.sessionId);
    await this.audit.log('auth.password_changed', user.id);
    await this.notify(user.id, { kind: 'password_changed' });
  }

  async listSessions(authUser: AuthUser) {
    const sessions = await this.prisma.session.findMany({
      where: { userId: authUser.id, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
    });
    return sessions.map((s) => ({ ...s, current: s.id === authUser.sessionId }));
  }

  async revokeSession(authUser: AuthUser, sessionId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id: sessionId, userId: authUser.id } });
  }

  /**
   * A sign-in from a browser and system not seen on this account before. Accounts with no device
   * history yet (created before devices were recorded) start a baseline instead of alerting.
   */
  private async isNewDevice(userId: string, device: string): Promise<boolean> {
    const rows = await this.prisma.auditLog.findMany({
      where: { userId, action: { in: ['auth.login', 'auth.register'] } },
      select: { metadata: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const seen = new Set(
      rows.map((r) => (r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata) ? r.metadata.device : undefined)).filter((d): d is string => typeof d === 'string'),
    );
    return seen.size > 0 && !seen.has(device);
  }

  private recentFailedLogins(userId: string): Promise<number> {
    return this.prisma.auditLog.count({
      where: { userId, action: 'auth.login_failed', createdAt: { gte: new Date(Date.now() - 15 * 60_000) } },
    });
  }

  private async warnAboutFailedLogins(userId: string): Promise<void> {
    const attempts = await this.recentFailedLogins(userId);
    if (attempts >= FAILED_LOGIN_ALERT) await this.notify(userId, { kind: 'failed_logins', attempts });
  }

  /** Security notices are best-effort: they must never block signing in or changing a password. */
  private async notify(userId: string, event: SecurityEvent): Promise<void> {
    await this.notifications.securityEvent(userId, event).catch(() => undefined);
  }

  private async sendVerificationEmail(userId: string, email: string, name: string): Promise<void> {
    const token = await this.issueToken(userId, 'EMAIL_VERIFICATION');
    const link = `${this.config.get('WEB_APP_URL')}/verify-email?token=${encodeURIComponent(token)}`;
    await this.mail.send({
      to: email,
      subject: 'Verify your Walletwise email',
      text: `Hi ${name},\n\nWelcome to Walletwise! Please confirm your email address:\n\n${link}\n\nThis link expires in 48 hours.`,
    });
  }

  private async issueToken(userId: string, type: AuthTokenType): Promise<string> {
    const token = randomToken();
    await this.prisma.$transaction([
      // Only the newest token of each type is valid.
      this.prisma.authToken.deleteMany({ where: { userId, type, usedAt: null } }),
      this.prisma.authToken.create({
        data: {
          userId,
          type,
          tokenHash: hashToken(token, this.config.get('SESSION_SECRET')),
          expiresAt: new Date(Date.now() + TOKEN_TTL[type]),
        },
      }),
    ]);
    return token;
  }

  private async consumeToken(token: string, type: AuthTokenType) {
    const tokenHash = hashToken(token, this.config.get('SESSION_SECRET'));
    const record = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    if (!record || record.type !== type || record.usedAt || record.expiresAt <= new Date()) {
      throw new BadRequestException('This link is invalid or has expired');
    }
    // Atomic single-use: only one concurrent request can flip usedAt.
    const updated = await this.prisma.authToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (updated.count !== 1) throw new BadRequestException('This link is invalid or has expired');
    return record;
  }
}
