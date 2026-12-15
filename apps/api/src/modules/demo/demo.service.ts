import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Response } from 'express';
import { AuditService } from '../../audit/audit.service';
import { randomToken } from '../../common/utils/crypto';
import { todayInZone } from '../../common/utils/period';
import { AppConfig } from '../../config/app-config.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import { BudgetService } from '../budget/budget.service';
import { InvestmentsService } from '../investments/investments.service';
import { NetWorthService } from '../net-worth/net-worth.service';
import { ProfilesService } from '../profiles/profiles.service';
import { SalaryService } from '../salary/salary.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { TransactionsService } from '../transactions/transactions.service';
import { PublicUser, toPublicUser } from '../users/user-view';
import { seedSampleData } from './sample-data';

/** How long a sample account lives before it and everything in it is deleted. */
export const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000;
/** Sample accounts alive at once; keeps a free database from filling up. */
export const MAX_LIVE_DEMOS = 200;
/** Sample accounts use an address that can never receive mail (RFC 2606 ".invalid"). */
export const DEMO_EMAIL_DOMAIN = 'demo.walletwise.invalid';

/**
 * "Try with sample data": a private, throwaway account filled with three months of realistic
 * sample history, for people who want to look around before entering their own numbers.
 * It has no usable password, is clearly labelled in the app, and is deleted after 24 hours or
 * as soon as the person signs out.
 */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
    private readonly profiles: ProfilesService,
    private readonly salary: SalaryService,
    private readonly budgets: BudgetService,
    private readonly transactions: TransactionsService,
    private readonly goals: SavingsGoalsService,
    private readonly investments: InvestmentsService,
    private readonly netWorth: NetWorthService,
  ) {}

  async start(userAgent: string | undefined, res: Response): Promise<{ user: PublicUser; csrfToken: string }> {
    const live = await this.prisma.user.count({ where: { demoExpiresAt: { gt: new Date() } } });
    if (live >= MAX_LIVE_DEMOS) throw new ServiceUnavailableException('The sample account is busy right now. Please try again later, or create your own free account.');
    const user = await this.prisma.user.create({
      data: {
        email: `sample-${randomToken(9)}@${DEMO_EMAIL_DOMAIN}`.toLowerCase(),
        name: 'Aarav Mehta',
        // Nobody knows this password, so the account can only be used through this session.
        passwordHash: await this.passwords.hash(randomToken()),
        emailVerifiedAt: new Date(),
        demoExpiresAt: new Date(Date.now() + DEMO_LIFETIME_MS),
        profile: { create: {} },
        preference: { create: {} },
      },
    });
    try {
      await seedSampleData(
        {
          prisma: this.prisma,
          profiles: this.profiles,
          salary: this.salary,
          budgets: this.budgets,
          transactions: this.transactions,
          goals: this.goals,
          investments: this.investments,
          netWorth: this.netWorth,
        },
        user.id,
        todayInZone('Asia/Kolkata'),
      );
    } catch (error) {
      await this.prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
      throw error;
    }
    await this.audit.log('auth.demo_started', user.id);
    const { csrfToken } = await this.sessions.create(user.id, userAgent, res);
    const fresh = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { preference: true } });
    return { user: toPublicUser(fresh), csrfToken };
  }

  /** Signing out of a sample account ends it straight away. */
  async endIfDemo(userId: string): Promise<void> {
    await this.prisma.user.deleteMany({ where: { id: userId, demoExpiresAt: { not: null } } });
  }

  @Cron(CronExpression.EVERY_HOUR, { name: 'purge-demo-accounts' })
  async scheduledPurge(): Promise<void> {
    if (this.config.get('NODE_ENV') === 'test') return;
    await this.purgeExpired();
  }

  /** Deletes every sample account past its expiry (cascades to all its data). */
  async purgeExpired(): Promise<number> {
    const { count } = await this.prisma.user.deleteMany({ where: { demoExpiresAt: { lt: new Date() } } });
    if (count) this.logger.log(`Deleted ${count} expired sample account(s)`);
    return count;
  }
}
