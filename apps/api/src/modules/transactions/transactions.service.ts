import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Category, Frequency, Prisma, RecurringTransaction, Transaction } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { paginated } from '../../common/types';
import { money, sum, toMoneyString } from '../../common/utils/money';
import { assertFound } from '../../common/utils/ownership';
import { formatDateOnly, parseDateOnly, todayInZone, yearMonthOf } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { NotificationsService } from '../notifications/notifications.service';
import { importHashes, parseCsv } from './csv-import';
import {
  CreateRecurringDto,
  CreateTransactionDto,
  ListTransactionsQuery,
  LogRecurringDto,
  UpdateRecurringDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';

type TxWithCategory = Transaction & { category: Category };

export function advanceDate(date: Date, frequency: Frequency): Date {
  const d = new Date(date);
  switch (frequency) {
    case 'WEEKLY':
      d.setUTCDate(d.getUTCDate() + 7);
      return d;
    case 'QUARTERLY':
      return addMonthsClamped(d, 3);
    case 'YEARLY':
      return addMonthsClamped(d, 12);
    default:
      return addMonthsClamped(d, 1);
  }
}

/** Month arithmetic that keeps month-end dates sensible (31 Jan → 28/29 Feb). */
function addMonthsClamped(date: Date, months: number): Date {
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target;
}

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ───────────────────────── expenses ─────────────────────────

  async list(userId: string, q: ListTransactionsQuery) {
    const where: Prisma.TransactionWhereInput = {
      userId,
      deletedAt: null,
      ...(q.year ? { year: q.year } : {}),
      ...(q.month ? { month: q.month } : {}),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.paymentMethod ? { paymentMethod: q.paymentMethod } : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(q.recurringOnly ? { isRecurring: true } : {}),
    };
    if (q.from || q.to) {
      where.date = {
        ...(q.from ? { gte: parseDateOnly(q.from) } : {}),
        ...(q.to ? { lte: parseDateOnly(q.to) } : {}),
      };
    }
    if (q.minAmount || q.maxAmount) {
      where.amount = {
        ...(q.minAmount ? { gte: money(q.minAmount) } : {}),
        ...(q.maxAmount ? { lte: money(q.maxAmount) } : {}),
      };
    }
    if (q.search?.trim()) {
      const term = q.search.trim();
      where.OR = [
        { description: { contains: term, mode: 'insensitive' } },
        { merchant: { contains: term, mode: 'insensitive' } },
        { category: { name: { contains: term, mode: 'insensitive' } } },
      ];
    }
    const primary: Prisma.TransactionOrderByWithRelationInput = q.sortBy === 'category' ? { category: { name: q.sortOrder } } : { [q.sortBy]: q.sortOrder };
    // Ties fall back to newest first, so equal amounts / names keep a stable, sensible order across pages.
    const orderBy: Prisma.TransactionOrderByWithRelationInput[] = [primary, ...(q.sortBy === 'date' ? [] : [{ date: 'desc' as const }]), { createdAt: 'desc' }];
    const [items, total, aggregates] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include: { category: true },
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.groupBy({ by: ['type'], where, _sum: { amount: true } }),
    ]);
    const spent = money(aggregates.find((a) => a.type === 'EXPENSE')?._sum.amount);
    const refunded = money(aggregates.find((a) => a.type === 'REFUND')?._sum.amount);
    return {
      ...paginated(items.map((t) => this.toView(t)), total, q.page, q.pageSize),
      totals: { expenses: toMoneyString(spent), refunds: toMoneyString(refunded), net: toMoneyString(spent.minus(refunded)) },
    };
  }

  async get(userId: string, id: string) {
    const t = assertFound(
      await this.prisma.transaction.findFirst({ where: { id, userId, deletedAt: null }, include: { category: true } }),
      'Transaction',
    );
    return this.toView(t);
  }

  async create(userId: string, dto: CreateTransactionDto) {
    await this.categories.getUsable(userId, dto.categoryId, 'EXPENSE');
    const date = await this.validDate(userId, dto.date);
    const { year, month } = yearMonthOf(date);
    const created = await this.prisma.$transaction(async (tx) => {
      let recurringId: string | undefined;
      if (dto.isRecurring) {
        const frequency = dto.recurrenceFrequency ?? 'MONTHLY';
        const template = await tx.recurringTransaction.create({
          data: {
            userId,
            categoryId: dto.categoryId,
            description: dto.description,
            amount: dto.amount,
            paymentMethod: dto.paymentMethod ?? 'UPI',
            frequency,
            nextDueDate: advanceDate(date, frequency),
          },
        });
        recurringId = template.id;
      }
      return tx.transaction.create({
        data: {
          userId,
          categoryId: dto.categoryId,
          recurringTransactionId: recurringId,
          type: dto.type ?? 'EXPENSE',
          amount: dto.amount,
          date,
          year,
          month,
          description: dto.description,
          merchant: dto.merchant || null,
          paymentMethod: dto.paymentMethod ?? 'UPI',
          isRecurring: dto.isRecurring ?? false,
        },
        include: { category: true },
      });
    });
    this.afterChange(userId, year, month);
    this.notifications.evaluateNewExpense(userId, created.id).catch((error: Error) => {
      this.logger.warn(`Unusual-spending check failed: ${error.message}`);
    });
    return this.toView(created);
  }

  async update(userId: string, id: string, dto: UpdateTransactionDto) {
    const existing = assertFound(
      await this.prisma.transaction.findFirst({ where: { id, userId, deletedAt: null } }),
      'Transaction',
    );
    if (dto.categoryId) await this.categories.getUsable(userId, dto.categoryId, 'EXPENSE');
    const date = dto.date ? await this.validDate(userId, dto.date) : undefined;
    const updated = await this.prisma.transaction.update({
      where: { id },
      data: {
        amount: dto.amount,
        categoryId: dto.categoryId,
        description: dto.description,
        merchant: dto.merchant === null ? null : dto.merchant,
        paymentMethod: dto.paymentMethod,
        type: dto.type,
        isRecurring: dto.isRecurring,
        ...(date ? { date, ...yearMonthOf(date) } : {}),
      },
      include: { category: true },
    });
    this.afterChange(userId, updated.year, updated.month);
    if (updated.year !== existing.year || updated.month !== existing.month) this.afterChange(userId, existing.year, existing.month);
    return this.toView(updated);
  }

  /** Soft delete: the row is hidden from every total but retained for audit. */
  async remove(userId: string, id: string): Promise<void> {
    const existing = assertFound(
      await this.prisma.transaction.findFirst({ where: { id, userId, deletedAt: null } }),
      'Transaction',
    );
    await this.prisma.transaction.update({ where: { id }, data: { deletedAt: new Date() } }); // importHash kept: a deleted import is not re-imported
    await this.audit.log('transaction.deleted', userId, { type: 'Transaction', id });
    this.afterChange(userId, existing.year, existing.month);
  }

  // ───────────────────────── CSV import ─────────────────────────

  async import(userId: string, content: string, dryRun = false) {
    let parsed: ReturnType<typeof parseCsv>;
    try {
      parsed = parseCsv(content);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    if (parsed.rows.length > 2000) throw new BadRequestException('Import at most 2,000 rows at a time');

    const today = await this.today(userId);
    const usable = await this.categories.list(userId, 'EXPENSE');
    const fallback = usable.find((c) => c.slug === 'other')!;
    const resolveCategory = (hint: string | null) => {
      if (!hint) return fallback;
      const h = hint.trim().toLowerCase();
      return usable.find((c) => c.name.toLowerCase() === h || c.slug === h) ?? fallback;
    };

    const hashes = importHashes(userId, parsed.rows);
    const existing = new Set(
      (
        await this.prisma.transaction.findMany({
          where: { userId, importHash: { in: hashes } },
          select: { importHash: true },
        })
      ).map((t) => t.importHash),
    );

    const errors = [...parsed.errors];
    const duplicates: { line: number; description: string }[] = [];
    const toCreate: Prisma.TransactionCreateManyInput[] = [];
    parsed.rows.forEach((row, i) => {
      const date = parseDateOnly(row.date);
      if (date > today) {
        errors.push({ line: row.line, reason: 'Date is in the future' });
        return;
      }
      if (existing.has(hashes[i])) {
        duplicates.push({ line: row.line, description: row.description });
        return;
      }
      const category = resolveCategory(row.categoryHint);
      toCreate.push({
        userId,
        categoryId: category.id,
        type: 'EXPENSE',
        source: 'CSV_IMPORT',
        amount: row.amount,
        date,
        ...yearMonthOf(date),
        description: row.description,
        merchant: row.merchant,
        paymentMethod: row.paymentMethod,
        importHash: hashes[i],
      });
    });

    let imported = 0;
    if (!dryRun && toCreate.length) {
      // skipDuplicates + the (userId, importHash) unique index make concurrent re-imports safe.
      const result = await this.prisma.transaction.createMany({ data: toCreate, skipDuplicates: true });
      imported = result.count;
      await this.audit.log('transaction.imported', userId, undefined, { rows: imported });
      const months = new Set(toCreate.map((t) => `${t.year}-${t.month}`));
      for (const key of months) {
        const [y, m] = key.split('-').map(Number);
        this.afterChange(userId, y, m);
      }
    }
    return {
      dryRun,
      totalRows: parsed.rows.length + parsed.errors.length + parsed.skipped.length,
      importable: toCreate.length,
      imported,
      duplicates,
      skipped: parsed.skipped,
      errors,
      totalAmount: toMoneyString(sum(toCreate.map((t) => t.amount as string))),
      preview: toCreate.slice(0, 20).map((t) => ({
        date: formatDateOnly(t.date as Date),
        description: t.description,
        amount: toMoneyString(t.amount as string),
        category: usable.find((c) => c.id === t.categoryId)?.name,
        paymentMethod: t.paymentMethod,
      })),
    };
  }

  // ───────────────────────── recurring ─────────────────────────

  async listRecurring(userId: string) {
    const items = await this.prisma.recurringTransaction.findMany({
      where: { userId },
      include: { category: true },
      orderBy: [{ active: 'desc' }, { nextDueDate: 'asc' }],
    });
    return items.map((r) => this.recurringView(r));
  }

  async createRecurring(userId: string, dto: CreateRecurringDto) {
    await this.categories.getUsable(userId, dto.categoryId, 'EXPENSE');
    const created = await this.prisma.recurringTransaction.create({
      data: {
        userId,
        categoryId: dto.categoryId,
        description: dto.description,
        amount: dto.amount,
        paymentMethod: dto.paymentMethod ?? 'UPI',
        frequency: dto.frequency ?? 'MONTHLY',
        nextDueDate: parseDateOnly(dto.nextDueDate),
      },
      include: { category: true },
    });
    return this.recurringView(created);
  }

  async updateRecurring(userId: string, id: string, dto: UpdateRecurringDto) {
    assertFound(await this.prisma.recurringTransaction.findFirst({ where: { id, userId } }), 'Recurring expense');
    if (dto.categoryId) await this.categories.getUsable(userId, dto.categoryId, 'EXPENSE');
    const updated = await this.prisma.recurringTransaction.update({
      where: { id },
      data: {
        categoryId: dto.categoryId,
        description: dto.description,
        amount: dto.amount,
        paymentMethod: dto.paymentMethod,
        frequency: dto.frequency,
        nextDueDate: dto.nextDueDate ? parseDateOnly(dto.nextDueDate) : undefined,
        active: dto.active,
      },
      include: { category: true },
    });
    return this.recurringView(updated);
  }

  async deactivateRecurring(userId: string, id: string) {
    return this.updateRecurring(userId, id, { active: false });
  }

  /** Records the due occurrence as a real expense (user-confirmed) and schedules the next one. */
  async logRecurring(userId: string, id: string, dto: LogRecurringDto) {
    const template = assertFound(
      await this.prisma.recurringTransaction.findFirst({ where: { id, userId, active: true } }),
      'Recurring expense',
    );
    const date = dto.date ? await this.validDate(userId, dto.date) : template.nextDueDate;
    const today = await this.today(userId);
    if (date > today) throw new BadRequestException('This expense is not due yet');
    const { year, month } = yearMonthOf(date);
    const created = await this.prisma.$transaction(async (tx) => {
      const t = await tx.transaction.create({
        data: {
          userId,
          categoryId: template.categoryId,
          recurringTransactionId: template.id,
          source: 'RECURRING',
          amount: dto.amount ?? template.amount,
          date,
          year,
          month,
          description: template.description,
          paymentMethod: template.paymentMethod,
          isRecurring: true,
        },
        include: { category: true },
      });
      await tx.recurringTransaction.update({
        where: { id: template.id },
        data: { nextDueDate: advanceDate(template.nextDueDate, template.frequency) },
      });
      return t;
    });
    this.afterChange(userId, year, month);
    return this.toView(created);
  }

  // ───────────────────────── helpers ─────────────────────────

  private afterChange(userId: string, year: number, month: number): void {
    // Budget alerts are best-effort and must never fail the user's write.
    this.notifications.evaluateBudgetAlerts(userId, year, month).catch((error: Error) => {
      this.logger.warn(`Budget alert evaluation failed: ${error.message}`);
    });
  }

  private async today(userId: string): Promise<Date> {
    const pref = await this.prisma.userPreference.findUnique({ where: { userId }, select: { timezone: true } });
    return todayInZone(pref?.timezone);
  }

  private async validDate(userId: string, value: string): Promise<Date> {
    const date = parseDateOnly(value);
    if (date > (await this.today(userId))) throw new BadRequestException('Expense date cannot be in the future');
    return date;
  }

  toView(t: TxWithCategory) {
    return {
      id: t.id,
      type: t.type,
      source: t.source,
      amount: toMoneyString(t.amount),
      currency: t.currency,
      date: formatDateOnly(t.date),
      description: t.description,
      merchant: t.merchant,
      paymentMethod: t.paymentMethod,
      isRecurring: t.isRecurring,
      recurringTransactionId: t.recurringTransactionId,
      category: { id: t.category.id, name: t.category.name, icon: t.category.icon, color: t.category.color, slug: t.category.slug },
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }

  private recurringView(r: RecurringTransaction & { category: Category }) {
    return {
      id: r.id,
      description: r.description,
      amount: toMoneyString(r.amount),
      paymentMethod: r.paymentMethod,
      frequency: r.frequency,
      nextDueDate: formatDateOnly(r.nextDueDate),
      active: r.active,
      category: { id: r.category.id, name: r.category.name, icon: r.category.icon, color: r.category.color },
    };
  }
}
