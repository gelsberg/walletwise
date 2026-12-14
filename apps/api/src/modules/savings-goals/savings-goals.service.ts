import { BadRequestException, Injectable } from '@nestjs/common';
import { GoalContribution, GoalStatus, Prisma, SavingsGoal } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { money, sum, toMoneyString } from '../../common/utils/money';
import { assertFound } from '../../common/utils/ownership';
import { formatDateOnly, monthRangeWhere, parseDateOnly, todayInZone, yearMonthOf, YearMonth } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateContributionDto, CreateGoalDto, UpdateGoalDto } from './dto/goal.dto';
import { computeGoalProgress, netSaved } from './goal-progress';

type GoalWithContributions = SavingsGoal & { contributions: GoalContribution[] };

@Injectable()
export class SavingsGoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, status?: GoalStatus) {
    const goals = await this.prisma.savingsGoal.findMany({
      where: { userId, ...(status ? { status } : { status: { not: 'ARCHIVED' } }) },
      include: { contributions: true },
      orderBy: [{ status: 'asc' }, { priority: 'asc' }, { createdAt: 'asc' }],
    });
    const today = await this.today(userId);
    const views = goals.map((g) => this.toView(g, today));
    return {
      items: views,
      totals: {
        target: toMoneyString(sum(views.map((v) => v.targetAmount))),
        saved: toMoneyString(sum(views.map((v) => v.savedAmount))),
        activeCount: views.filter((v) => v.status === 'ACTIVE').length,
      },
    };
  }

  async get(userId: string, id: string) {
    const goal = assertFound(
      await this.prisma.savingsGoal.findFirst({
        where: { id, userId },
        include: { contributions: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] } },
      }),
      'Goal',
    );
    const view = this.toView(goal, await this.today(userId));
    return {
      ...view,
      contributions: goal.contributions.map((c) => ({
        id: c.id,
        type: c.type,
        amount: toMoneyString(c.amount),
        date: formatDateOnly(c.date),
        note: c.note,
        createdAt: c.createdAt,
      })),
    };
  }

  async create(userId: string, dto: CreateGoalDto, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    const today = await this.today(userId);
    if (dto.targetDate && parseDateOnly(dto.targetDate) <= today) {
      throw new BadRequestException('Target date must be in the future');
    }
    const goal = await client.savingsGoal.create({
      data: {
        userId,
        name: dto.name,
        type: dto.type,
        targetAmount: dto.targetAmount,
        monthlyTarget: dto.monthlyTarget,
        targetDate: dto.targetDate ? parseDateOnly(dto.targetDate) : null,
        priority: dto.priority ?? (dto.type === 'EMERGENCY_FUND' ? 1 : 3),
        notes: dto.notes,
      },
    });
    if (dto.initialSaved) {
      const { year, month } = yearMonthOf(today);
      await client.goalContribution.create({
        data: { userId, goalId: goal.id, type: 'OPENING_BALANCE', amount: dto.initialSaved, date: today, year, month, note: 'Saved before tracking' },
      });
    }
    await this.audit.log('goal.created', userId, { type: 'SavingsGoal', id: goal.id }, undefined, tx);
    return tx ? goal : this.get(userId, goal.id);
  }

  async update(userId: string, id: string, dto: UpdateGoalDto) {
    const goal = assertFound(await this.prisma.savingsGoal.findFirst({ where: { id, userId } }), 'Goal');
    const completing = dto.status === 'COMPLETED' && goal.status !== 'COMPLETED';
    await this.prisma.savingsGoal.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
        targetAmount: dto.targetAmount,
        monthlyTarget: dto.monthlyTarget === null || dto.monthlyTarget === '0' ? null : dto.monthlyTarget,
        targetDate: dto.targetDate === null ? null : dto.targetDate ? parseDateOnly(dto.targetDate) : undefined,
        priority: dto.priority,
        status: dto.status,
        completedAt: completing ? new Date() : dto.status === 'ACTIVE' ? null : undefined,
        notes: dto.notes,
      },
    });
    if (completing) await this.audit.log('goal.completed', userId, { type: 'SavingsGoal', id });
    return this.get(userId, id);
  }

  async complete(userId: string, id: string) {
    return this.update(userId, id, { status: 'COMPLETED' });
  }

  async archive(userId: string, id: string) {
    return this.update(userId, id, { status: 'ARCHIVED' });
  }

  /**
   * Permanently deletes a goal and all of its contributions (they stop counting as actual savings in
   * portfolio and reports). Budget allocations that referenced the goal keep their label and amount
   * but lose the link. Prefer archive() when the history should be kept.
   */
  async remove(userId: string, id: string) {
    assertFound(await this.prisma.savingsGoal.findFirst({ where: { id, userId }, select: { id: true } }), 'Goal');
    await this.prisma.$transaction(async (tx) => {
      await tx.savingsGoal.delete({ where: { id } });
      await this.audit.log('goal.deleted', userId, { type: 'SavingsGoal', id }, undefined, tx);
    });
    return { id, deleted: true };
  }

  async addContribution(userId: string, goalId: string, dto: CreateContributionDto) {
    const goal = assertFound(
      await this.prisma.savingsGoal.findFirst({ where: { id: goalId, userId }, include: { contributions: true } }),
      'Goal',
    );
    if (goal.status === 'ARCHIVED') throw new BadRequestException('Archived goals cannot receive contributions');
    const date = parseDateOnly(dto.date);
    const today = await this.today(userId);
    if (date > today) throw new BadRequestException('Contribution date cannot be in the future');
    const type = dto.type ?? 'CONTRIBUTION';
    if (type === 'WITHDRAWAL' && money(dto.amount).greaterThan(netSaved(goal.contributions))) {
      throw new BadRequestException('Withdrawal cannot exceed the amount saved in this goal');
    }
    const { year, month } = yearMonthOf(date);
    await this.prisma.goalContribution.create({
      data: { userId, goalId, type, amount: dto.amount, currency: goal.currency, date, year, month, note: dto.note },
    });
    return this.get(userId, goalId);
  }

  async removeContribution(userId: string, goalId: string, contributionId: string) {
    assertFound(
      await this.prisma.goalContribution.findFirst({ where: { id: contributionId, goalId, userId } }),
      'Contribution',
    );
    await this.prisma.goalContribution.delete({ where: { id: contributionId } });
    return this.get(userId, goalId);
  }

  /** Net confirmed savings contributions in a month range (actual savings — not unspent budget). */
  async contributionsInRange(userId: string, from: YearMonth, to: YearMonth) {
    return this.prisma.goalContribution.findMany({
      where: { userId, ...monthRangeWhere(from, to) },
      include: { goal: { select: { id: true, name: true, type: true } } },
    });
  }

  toView(goal: GoalWithContributions, today: Date) {
    const progress = computeGoalProgress({
      targetAmount: goal.targetAmount,
      monthlyTarget: goal.monthlyTarget,
      targetDate: goal.targetDate,
      contributions: goal.contributions,
      today,
    });
    return {
      id: goal.id,
      name: goal.name,
      type: goal.type,
      status: goal.status,
      priority: goal.priority,
      currency: goal.currency,
      targetAmount: toMoneyString(goal.targetAmount),
      savedAmount: toMoneyString(progress.saved),
      remainingAmount: toMoneyString(progress.remaining),
      progressPercent: progress.progressPercent,
      targetReached: progress.targetReached,
      targetDate: goal.targetDate ? formatDateOnly(goal.targetDate) : null,
      monthlyTarget: goal.monthlyTarget ? toMoneyString(goal.monthlyTarget) : null,
      requiredMonthly: progress.requiredMonthly ? toMoneyString(progress.requiredMonthly) : null,
      monthlyContributionTarget: progress.monthlyContributionTarget
        ? toMoneyString(progress.monthlyContributionTarget)
        : null,
      recentMonthlyAverage: toMoneyString(progress.recentMonthlyAverage),
      monthsRemainingToTarget: progress.monthsRemainingToTarget,
      estimatedCompletion: progress.estimatedCompletion,
      onTrack: progress.onTrack,
      contributionCount: goal.contributions.length,
      completedAt: goal.completedAt,
      notes: goal.notes,
      createdAt: goal.createdAt,
    };
  }

  private async today(userId: string): Promise<Date> {
    const pref = await this.prisma.userPreference.findUnique({ where: { userId }, select: { timezone: true } });
    return todayInZone(pref?.timezone ?? 'Asia/Kolkata');
  }
}
