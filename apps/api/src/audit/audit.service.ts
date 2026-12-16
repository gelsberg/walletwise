import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type AuditAction =
  | 'auth.register'
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.google_linked'
  | 'auth.logout'
  | 'auth.password_reset_requested'
  | 'auth.password_reset'
  | 'auth.email_verified'
  | 'auth.password_changed'
  | 'auth.demo_started'
  | 'user.updated'
  | 'user.data_exported'
  | 'user.deleted'
  | 'onboarding.completed'
  | 'salary.created'
  | 'salary.updated'
  | 'commitment.created'
  | 'commitment.updated'
  | 'commitment.archived'
  | 'budget.generated'
  | 'budget.draft_updated'
  | 'budget.approved'
  | 'budget.revision_created'
  | 'budget.goal_synced'
  | 'budget.copied'
  | 'budget.draft_discarded'
  | 'transaction.deleted'
  | 'transaction.imported'
  | 'goal.created'
  | 'goal.completed'
  | 'goal.deleted'
  | 'investment.deleted'
  | 'net_worth.item_created'
  | 'net_worth.item_updated'
  | 'net_worth.item_deleted'
  | 'feedback.submitted';

/**
 * Append-only audit trail of security and financial-change events.
 * Metadata must not include raw amounts, descriptions or credentials.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(
    action: AuditAction,
    userId: string | null,
    entity?: { type: string; id: string },
    metadata?: Record<string, string | number | boolean | null>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          action,
          userId,
          entityType: entity?.type,
          entityId: entity?.id,
          metadata: metadata ?? undefined,
        },
      });
    } catch (error) {
      if (tx) throw error;
      this.logger.warn(`Failed to write audit log for ${action}`);
    }
  }
}
