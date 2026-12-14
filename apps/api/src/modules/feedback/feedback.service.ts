import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { AppConfig } from '../../config/app-config.service';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateFeedbackDto } from './feedback.dto';

/** After answering or dismissing, a user is not asked again for this long. */
export const FEEDBACK_PROMPT_COOLDOWN_DAYS = 30;

const AREA_LABELS: Record<string, string> = {
  BUDGET: 'Budget planning',
  EXPENSES: 'Expense tracking',
  GOALS_INVESTMENTS: 'Goals & investments',
  REPORTS: 'Reports & insights',
  ASSISTANT: 'Walletwise AI',
  DESIGN: 'Design & ease of use',
  OTHER: 'Something else',
};

/**
 * "What would you like us to improve?" — asks signed-in users for product feedback after they
 * sign in (at most once per cooldown window) and stores what they say.
 */
@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  /** Whether the web app should ask this user for feedback now. */
  async promptStatus(userId: string, now = new Date()): Promise<{ show: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { onboardingCompletedAt: true, feedbackPromptedAt: true },
    });
    if (!user.onboardingCompletedAt) return { show: false };
    if (!user.feedbackPromptedAt) return { show: true };
    const cooldownMs = FEEDBACK_PROMPT_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
    return { show: now.getTime() - user.feedbackPromptedAt.getTime() >= cooldownMs };
  }

  /** "Not now": restart the cooldown without storing anything else. */
  async dismissPrompt(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { feedbackPromptedAt: new Date() } });
  }

  async create(userId: string, dto: CreateFeedbackDto) {
    const [feedback, user] = await this.prisma.$transaction([
      this.prisma.feedback.create({
        data: { userId, area: dto.area ?? null, message: dto.message, page: dto.page ?? null },
        select: { id: true, area: true, message: true, page: true, createdAt: true },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { feedbackPromptedAt: new Date() },
        select: { name: true, email: true },
      }),
    ]);
    // Metadata stays free of the message text (see AuditService).
    await this.audit.log('feedback.submitted', userId, { type: 'Feedback', id: feedback.id }, { area: feedback.area });

    const inbox = this.config.get('FEEDBACK_EMAIL');
    if (inbox) {
      await this.mail.send({
        to: inbox,
        subject: `Walletwise feedback: ${feedback.area ? AREA_LABELS[feedback.area] : 'General'}`,
        text: [
          `From: ${user.name} <${user.email}>`,
          `Area: ${feedback.area ? AREA_LABELS[feedback.area] : '—'}`,
          `Page: ${feedback.page ?? '—'}`,
          '',
          feedback.message,
        ].join('\n'),
      });
    }
    return feedback;
  }
}
