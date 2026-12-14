import { BadRequestException, Injectable } from '@nestjs/common';
import { Category, Commitment, CommitmentKind, CommitmentType, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { monthlyEquivalent, sum, toMoneyString } from '../../common/utils/money';
import { assertFound } from '../../common/utils/ownership';
import { monthEnd, monthStart, parseDateOnly } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { COMMITMENT_TYPE_CATEGORY, systemCategoryId } from '../categories/system-categories';
import { CreateCommitmentDto, UpdateCommitmentDto } from './dto/commitment.dto';

/** Variable essentials are budget estimates; everything else is a fixed obligation by default. */
const ESTIMATED_BY_DEFAULT: CommitmentType[] = ['FOOD', 'TRANSPORT'];

export function defaultCommitmentKind(type: CommitmentType): CommitmentKind {
  return ESTIMATED_BY_DEFAULT.includes(type) ? 'ESTIMATED' : 'FIXED';
}

@Injectable()
export class CommitmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, includeArchived = false) {
    const items = await this.prisma.commitment.findMany({
      where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
      include: { category: true },
      orderBy: [{ archivedAt: 'asc' }, { createdAt: 'asc' }],
    });
    const active = items.filter((c) => !c.archivedAt);
    return {
      items: items.map((c) => this.toView(c)),
      totals: {
        monthlyFixed: toMoneyString(sum(active.filter((c) => c.kind === 'FIXED').map((c) => monthlyEquivalent(c.amount, c.frequency)))),
        monthlyEstimated: toMoneyString(
          sum(active.filter((c) => c.kind === 'ESTIMATED').map((c) => monthlyEquivalent(c.amount, c.frequency))),
        ),
        monthlyTotal: toMoneyString(sum(active.map((c) => monthlyEquivalent(c.amount, c.frequency)))),
      },
    };
  }

  /** Commitments in force during a given month (used by the budget engine). */
  activeForMonth(userId: string, year: number, month: number) {
    return this.prisma.commitment.findMany({
      where: {
        userId,
        archivedAt: null,
        AND: [
          { OR: [{ startDate: null }, { startDate: { lte: monthEnd(year, month) } }] },
          { OR: [{ endDate: null }, { endDate: { gte: monthStart(year, month) } }] },
        ],
      },
      include: { category: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(userId: string, dto: CreateCommitmentDto, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    const categoryId = dto.categoryId ?? systemCategoryId(COMMITMENT_TYPE_CATEGORY[dto.type]);
    if (dto.categoryId) await this.categories.getUsable(userId, dto.categoryId, 'EXPENSE');
    this.assertDates(dto.startDate, dto.endDate);
    const created = await client.commitment.create({
      data: {
        userId,
        categoryId,
        name: dto.name,
        type: dto.type,
        kind: dto.kind ?? defaultCommitmentKind(dto.type),
        amount: dto.amount,
        frequency: dto.frequency ?? 'MONTHLY',
        dueDay: dto.dueDay,
        startDate: dto.startDate ? parseDateOnly(dto.startDate) : null,
        endDate: dto.endDate ? parseDateOnly(dto.endDate) : null,
        notes: dto.notes,
      },
      include: { category: true },
    });
    await this.audit.log('commitment.created', userId, { type: 'Commitment', id: created.id }, undefined, tx);
    return this.toView(created);
  }

  async update(userId: string, id: string, dto: UpdateCommitmentDto) {
    const existing = assertFound(await this.prisma.commitment.findFirst({ where: { id, userId } }), 'Commitment');
    if (dto.categoryId) await this.categories.getUsable(userId, dto.categoryId, 'EXPENSE');
    const startDate = dto.startDate === undefined ? existing.startDate : dto.startDate ? parseDateOnly(dto.startDate) : null;
    const endDate = dto.endDate === undefined ? existing.endDate : dto.endDate ? parseDateOnly(dto.endDate) : null;
    if (startDate && endDate && endDate < startDate) throw new BadRequestException('End date must be after start date');
    const updated = await this.prisma.commitment.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
        kind: dto.kind,
        categoryId: dto.categoryId ?? (dto.type && dto.type !== existing.type ? systemCategoryId(COMMITMENT_TYPE_CATEGORY[dto.type]) : undefined),
        amount: dto.amount,
        frequency: dto.frequency,
        dueDay: dto.dueDay,
        startDate,
        endDate,
        notes: dto.notes,
      },
      include: { category: true },
    });
    await this.audit.log('commitment.updated', userId, { type: 'Commitment', id });
    return this.toView(updated);
  }

  /** Archived, not deleted: approved budgets keep referencing what was committed at the time. */
  async archive(userId: string, id: string): Promise<void> {
    assertFound(await this.prisma.commitment.findFirst({ where: { id, userId, archivedAt: null } }), 'Commitment');
    await this.prisma.commitment.update({ where: { id }, data: { archivedAt: new Date() } });
    await this.audit.log('commitment.archived', userId, { type: 'Commitment', id });
  }

  private assertDates(start?: string, end?: string): void {
    if (start && end && parseDateOnly(end) < parseDateOnly(start)) {
      throw new BadRequestException('End date must be after start date');
    }
  }

  toView(c: Commitment & { category: Category }) {
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      kind: c.kind,
      amount: toMoneyString(c.amount),
      monthlyAmount: toMoneyString(monthlyEquivalent(c.amount, c.frequency)),
      currency: c.currency,
      frequency: c.frequency,
      dueDay: c.dueDay,
      startDate: c.startDate?.toISOString().slice(0, 10) ?? null,
      endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
      notes: c.notes,
      archived: Boolean(c.archivedAt),
      category: { id: c.category.id, name: c.category.name, icon: c.category.icon, slug: c.category.slug },
      createdAt: c.createdAt,
    };
  }
}
