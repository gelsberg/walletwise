import { BadRequestException, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import { NotificationsService } from '../notifications/notifications.service';
import { toPublicUser } from './user-view';

/** How recently a Google-only account must have signed in to delete itself. */
const RECENT_SIGN_IN_MS = 15 * 60 * 1000;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { preference: true } });
    return toPublicUser(user);
  }

  async updateMe(userId: string, data: { name?: string }) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { name: data.name },
      include: { preference: true },
    });
    await this.audit.log('user.updated', userId);
    return toPublicUser(user);
  }

  /** Complete machine-readable export of everything stored about the user (data portability). */
  async exportData(userId: string) {
    const [user, salaryRecords, commitments, categories, budgetPlans, transactions, recurring, goals, investments, netWorthItems, netWorthSnapshots, notifications, conversations, feedback] =
      await Promise.all([
        this.prisma.user.findUniqueOrThrow({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            name: true,
            emailVerifiedAt: true,
            onboardingCompletedAt: true,
            createdAt: true,
            profile: true,
            preference: true,
          },
        }),
        this.prisma.salaryRecord.findMany({ where: { userId }, include: { incomeSources: true }, orderBy: [{ year: 'asc' }, { month: 'asc' }] }),
        this.prisma.commitment.findMany({ where: { userId } }),
        this.prisma.category.findMany({ where: { userId } }),
        this.prisma.budgetPlan.findMany({
          where: { userId },
          include: { versions: { include: { allocations: true }, orderBy: { versionNumber: 'asc' } } },
          orderBy: [{ year: 'asc' }, { month: 'asc' }],
        }),
        this.prisma.transaction.findMany({ where: { userId }, orderBy: { date: 'asc' } }),
        this.prisma.recurringTransaction.findMany({ where: { userId } }),
        this.prisma.savingsGoal.findMany({ where: { userId }, include: { contributions: true } }),
        this.prisma.investmentContribution.findMany({ where: { userId }, orderBy: { date: 'asc' } }),
        this.prisma.netWorthItem.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
        this.prisma.netWorthSnapshot.findMany({ where: { userId }, orderBy: [{ year: 'asc' }, { month: 'asc' }] }),
        this.prisma.notification.findMany({ where: { userId } }),
        this.prisma.assistantConversation.findMany({ where: { userId }, include: { messages: true } }),
        this.prisma.feedback.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      ]);
    await this.audit.log('user.data_exported', userId);
    await this.notifications.securityEvent(userId, { kind: 'data_exported' }).catch(() => undefined);
    return {
      exportedAt: new Date().toISOString(),
      format: 'walletwise-export-v1',
      user,
      salaryRecords,
      commitments,
      customCategories: categories,
      budgetPlans,
      transactions,
      recurringTransactions: recurring,
      savingsGoals: goals,
      investmentContributions: investments,
      netWorthItems,
      netWorthSnapshots,
      notifications,
      assistantConversations: conversations,
      feedback,
    };
  }

  /** Permanently deletes the account and all financial records (cascade). */
  async deleteAccount(authUser: AuthUser, password: string, res: Response): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: authUser.id } });
    // A sample account has no password; deleting it needs nothing more than being signed in to it.
    if (user.passwordHash && !user.demoExpiresAt) {
      if (!password || !(await this.passwords.verify(user.passwordHash, password))) throw new BadRequestException('Password is incorrect');
    } else if (!user.demoExpiresAt) {
      // Google-only accounts have no password to re-enter, so they prove it's them with a fresh sign-in.
      const session = await this.prisma.session.findUnique({ where: { id: authUser.sessionId }, select: { createdAt: true } });
      if (!session || session.createdAt.getTime() < Date.now() - RECENT_SIGN_IN_MS) {
        throw new BadRequestException('For your security, sign out and sign in with Google again, then delete your account within 15 minutes.');
      }
    }
    await this.audit.log('user.deleted', null, { type: 'User', id: user.id });
    await this.prisma.user.delete({ where: { id: user.id } });
    this.sessions.clearCookie(res);
  }
}
