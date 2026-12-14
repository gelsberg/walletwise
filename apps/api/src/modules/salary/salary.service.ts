import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { IncomeSource, Prisma, SalaryRecord } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { assertFound } from '../../common/utils/ownership';
import { Decimal, money, percent, sum, toMoneyString } from '../../common/utils/money';
import {
  addMonths,
  financialYearLabel,
  financialYearRange,
  monthLabel,
  monthRangeWhere,
  monthsBetween,
  parseDateOnly,
  YearMonth,
} from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSalaryDto, IncomeSourceDto, UpdateSalaryDto } from './dto/salary.dto';

type SalaryWithSources = SalaryRecord & { incomeSources: IncomeSource[] };

export interface MonthlyIncome {
  year: number;
  month: number;
  currency: string;
  hasSalaryRecord: boolean;
  salaryRecordId: string | null;
  takeHome: Decimal;
  additional: Decimal;
  total: Decimal;
}

@Injectable()
export class SalaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ───────────────────────── queries ─────────────────────────

  async list(userId: string, year?: number) {
    const records = await this.prisma.salaryRecord.findMany({
      where: { userId, ...(year ? { year } : {}) },
      include: { incomeSources: { orderBy: { createdAt: 'asc' } } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    // Previous-month lookups for change comparison (including the month before the earliest shown).
    const all = year
      ? await this.prisma.salaryRecord.findMany({
          where: { userId, OR: [{ year }, { year: year - 1, month: 12 }] },
          include: { incomeSources: true },
        })
      : records;
    const byKey = new Map(all.map((r) => [`${r.year}-${r.month}`, r]));
    return records.map((r) => {
      const prev = addMonths({ year: r.year, month: r.month }, -1);
      return this.toView(r, byKey.get(`${prev.year}-${prev.month}`));
    });
  }

  async get(userId: string, id: string) {
    const record = assertFound(
      await this.prisma.salaryRecord.findFirst({ where: { id, userId }, include: { incomeSources: true } }),
      'Salary record',
    );
    const prevYm = addMonths({ year: record.year, month: record.month }, -1);
    const prev = await this.prisma.salaryRecord.findUnique({
      where: { userId_year_month: { userId, ...prevYm } },
      include: { incomeSources: true },
    });
    return this.toView(record, prev ?? undefined);
  }

  async findForMonth(userId: string, year: number, month: number) {
    const record = await this.prisma.salaryRecord.findUnique({
      where: { userId_year_month: { userId, year, month } },
      include: { incomeSources: true },
    });
    return record ? this.get(userId, record.id) : null;
  }

  /** Total income for a month. Missing months are reported explicitly, never invented. */
  async getMonthlyIncome(userId: string, year: number, month: number): Promise<MonthlyIncome> {
    const record = await this.prisma.salaryRecord.findUnique({
      where: { userId_year_month: { userId, year, month } },
      include: { incomeSources: true },
    });
    if (!record) {
      return {
        year,
        month,
        currency: 'INR',
        hasSalaryRecord: false,
        salaryRecordId: null,
        takeHome: new Decimal(0),
        additional: new Decimal(0),
        total: new Decimal(0),
      };
    }
    const additional = sum(record.incomeSources.map((s) => s.amount));
    return {
      year,
      month,
      currency: record.currency,
      hasSalaryRecord: true,
      salaryRecordId: record.id,
      takeHome: money(record.takeHomeAmount),
      additional,
      total: money(record.takeHomeAmount).plus(additional),
    };
  }

  async incomeByMonth(userId: string, from: YearMonth, to: YearMonth): Promise<Map<string, Decimal>> {
    const records = await this.prisma.salaryRecord.findMany({
      where: { userId, ...monthRangeWhere(from, to) },
      include: { incomeSources: true },
    });
    return new Map(
      records.map((r) => [`${r.year}-${r.month}`, money(r.takeHomeAmount).plus(sum(r.incomeSources.map((s) => s.amount)))]),
    );
  }

  /** Monthly and annual totals for a calendar year or an Indian financial year (Apr–Mar). */
  async summary(userId: string, year: number, basis: 'CALENDAR' | 'INDIAN_FY' = 'CALENDAR') {
    const range = basis === 'INDIAN_FY' ? financialYearRange(year) : { from: { year, month: 1 }, to: { year, month: 12 } };
    const income = await this.incomeByMonth(userId, range.from, range.to);
    const records = await this.prisma.salaryRecord.findMany({
      where: { userId, ...monthRangeWhere(range.from, range.to) },
      include: { incomeSources: true },
    });
    const recordByKey = new Map(records.map((r) => [`${r.year}-${r.month}`, r]));
    const months = monthsBetween(range.from, range.to).map((ym) => {
      const r = recordByKey.get(`${ym.year}-${ym.month}`);
      return {
        year: ym.year,
        month: ym.month,
        label: monthLabel(ym, true),
        recorded: Boolean(r),
        takeHome: r ? toMoneyString(r.takeHomeAmount) : null,
        additional: r ? toMoneyString(sum(r.incomeSources.map((s) => s.amount))) : null,
        total: r ? toMoneyString(income.get(`${ym.year}-${ym.month}`)) : null,
      };
    });
    const recorded = months.filter((m) => m.recorded);
    const annualTotal = sum(recorded.map((m) => m.total));
    const annualTakeHome = sum(recorded.map((m) => m.takeHome));
    return {
      basis,
      label: basis === 'INDIAN_FY' ? financialYearLabel(year) : String(year),
      months,
      monthsRecorded: recorded.length,
      annualTotal: toMoneyString(annualTotal),
      annualTakeHome: toMoneyString(annualTakeHome),
      annualAdditional: toMoneyString(annualTotal.minus(annualTakeHome)),
      averageMonthly: toMoneyString(recorded.length ? annualTotal.dividedBy(recorded.length) : 0),
    };
  }

  /** Suggested values for a new month: carry forward the latest salary and recurring income. */
  async defaultsFor(userId: string, year: number, month: number) {
    const latest = await this.prisma.salaryRecord.findFirst({
      where: {
        userId,
        OR: [{ year: { lt: year } }, { year, month: { lt: month } }],
      },
      include: { incomeSources: true },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    if (!latest) return null;
    return {
      basedOn: { year: latest.year, month: latest.month },
      amountBasis: latest.amountBasis,
      takeHomeAmount: toMoneyString(latest.takeHomeAmount),
      grossAmount: latest.grossAmount ? toMoneyString(latest.grossAmount) : null,
      deductions: latest.grossAmount ? toMoneyString(money(latest.grossAmount).minus(latest.takeHomeAmount)) : null,
      incomeSources: latest.incomeSources
        .filter((s) => s.isRecurring)
        .map((s) => ({ type: s.type, name: s.name, amount: toMoneyString(s.amount), isRecurring: true })),
    };
  }

  // ───────────────────────── commands ─────────────────────────

  async create(userId: string, dto: CreateSalaryDto, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    const existing = await client.salaryRecord.findUnique({
      where: { userId_year_month: { userId, year: dto.year, month: dto.month } },
    });
    if (existing) {
      throw new ConflictException({
        message: `A salary record for ${monthLabel(dto)} already exists. Edit it instead.`,
        details: { existingId: existing.id },
      });
    }
    const amounts = this.resolveAmounts(dto);
    const currency = await this.userCurrency(userId, client);
    const record = await client.salaryRecord.create({
      data: {
        userId,
        year: dto.year,
        month: dto.month,
        currency,
        amountBasis: dto.amountBasis,
        grossAmount: amounts.gross,
        takeHomeAmount: amounts.takeHome,
        payDate: dto.payDate ? parseDateOnly(dto.payDate) : null,
        notes: dto.notes,
        incomeSources: { create: this.sourcesData(userId, currency, dto.incomeSources) },
      },
    });
    await this.audit.log('salary.created', userId, { type: 'SalaryRecord', id: record.id }, { year: dto.year, month: dto.month }, tx);
    return tx ? record : this.get(userId, record.id);
  }

  /** Edits one month's record in place; other months are never touched. */
  async update(userId: string, id: string, dto: UpdateSalaryDto) {
    const existing = assertFound(await this.prisma.salaryRecord.findFirst({ where: { id, userId } }), 'Salary record');
    const amountBasis = dto.amountBasis ?? existing.amountBasis;
    const grossAmount = dto.grossAmount ?? existing.grossAmount?.toString();
    let deductions = dto.deductions;
    let takeHomeAmount = dto.takeHomeAmount;
    if (amountBasis === 'GROSS' && deductions === undefined && takeHomeAmount === undefined && existing.grossAmount) {
      // Keep the previously stored deductions when only gross pay changes.
      deductions = money(existing.grossAmount).minus(existing.takeHomeAmount).toString();
    }
    if (amountBasis === 'TAKE_HOME' && takeHomeAmount === undefined) {
      takeHomeAmount = existing.takeHomeAmount.toString();
    }
    const amounts = this.resolveAmounts({ amountBasis, grossAmount, deductions, takeHomeAmount });
    await this.prisma.$transaction(async (tx) => {
      await tx.salaryRecord.update({
        where: { id },
        data: {
          amountBasis,
          grossAmount: amounts.gross,
          takeHomeAmount: amounts.takeHome,
          payDate: dto.payDate === null ? null : dto.payDate ? parseDateOnly(dto.payDate) : undefined,
          notes: dto.notes,
        },
      });
      if (dto.incomeSources) {
        await tx.incomeSource.deleteMany({ where: { salaryRecordId: id, userId } });
        await tx.incomeSource.createMany({
          data: this.sourcesData(userId, existing.currency, dto.incomeSources).map((s) => ({ ...s, salaryRecordId: id })),
        });
      }
      await this.audit.log('salary.updated', userId, { type: 'SalaryRecord', id }, { year: existing.year, month: existing.month }, tx);
    });
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const record = assertFound(await this.prisma.salaryRecord.findFirst({ where: { id, userId } }), 'Salary record');
    const approved = await this.prisma.budgetPlan.findFirst({
      where: { userId, year: record.year, month: record.month, approvedVersionId: { not: null } },
    });
    if (approved) {
      throw new ConflictException('This month has an approved budget. Edit the salary instead of deleting it.');
    }
    await this.prisma.salaryRecord.delete({ where: { id } });
  }

  // ───────────────────────── helpers ─────────────────────────

  private resolveAmounts(dto: { amountBasis: string; takeHomeAmount?: string; grossAmount?: string | null; deductions?: string }) {
    if (dto.amountBasis === 'GROSS') {
      if (!dto.grossAmount) throw new BadRequestException('Gross salary is required when entering gross pay');
      const gross = money(dto.grossAmount);
      let takeHome: Decimal;
      if (dto.deductions !== undefined) {
        const deductions = money(dto.deductions);
        if (deductions.greaterThan(gross)) throw new BadRequestException('Deductions cannot exceed gross salary');
        takeHome = gross.minus(deductions);
      } else if (dto.takeHomeAmount !== undefined) {
        takeHome = money(dto.takeHomeAmount);
      } else {
        throw new BadRequestException('Enter your monthly deductions (PF, tax) so take-home pay can be calculated');
      }
      if (takeHome.greaterThan(gross)) throw new BadRequestException('Take-home salary cannot exceed gross salary');
      return { gross, takeHome };
    }
    if (dto.takeHomeAmount === undefined) throw new BadRequestException('Take-home salary is required');
    const takeHome = money(dto.takeHomeAmount);
    const gross = dto.grossAmount ? money(dto.grossAmount) : null;
    if (gross && takeHome.greaterThan(gross)) throw new BadRequestException('Take-home salary cannot exceed gross salary');
    return { gross, takeHome };
  }

  private sourcesData(userId: string, currency: string, sources: IncomeSourceDto[] = []) {
    return sources.map((s) => ({
      userId,
      type: s.type,
      name: s.name.trim(),
      amount: money(s.amount),
      currency,
      isRecurring: s.isRecurring ?? false,
    }));
  }

  private async userCurrency(userId: string, client: Prisma.TransactionClient | PrismaService): Promise<string> {
    const pref = await client.userPreference.findUnique({ where: { userId } });
    return pref?.currency ?? 'INR';
  }

  private toView(r: SalaryWithSources, previous?: SalaryWithSources) {
    const additional = sum(r.incomeSources.map((s) => s.amount));
    const total = money(r.takeHomeAmount).plus(additional);
    let change: { amount: string; percent: number; previousTotal: string } | null = null;
    if (previous) {
      const prevTotal = money(previous.takeHomeAmount).plus(sum(previous.incomeSources.map((s) => s.amount)));
      change = {
        amount: toMoneyString(total.minus(prevTotal)),
        percent: percent(total.minus(prevTotal), prevTotal),
        previousTotal: toMoneyString(prevTotal),
      };
    }
    return {
      id: r.id,
      year: r.year,
      month: r.month,
      label: monthLabel(r),
      currency: r.currency,
      amountBasis: r.amountBasis,
      grossAmount: r.grossAmount ? toMoneyString(r.grossAmount) : null,
      deductions: r.grossAmount ? toMoneyString(money(r.grossAmount).minus(r.takeHomeAmount)) : null,
      takeHomeAmount: toMoneyString(r.takeHomeAmount),
      additionalIncome: toMoneyString(additional),
      totalIncome: toMoneyString(total),
      payDate: r.payDate ? r.payDate.toISOString().slice(0, 10) : null,
      notes: r.notes,
      incomeSources: r.incomeSources.map((s) => ({
        id: s.id,
        type: s.type,
        name: s.name,
        amount: toMoneyString(s.amount),
        isRecurring: s.isRecurring,
      })),
      changeFromPreviousMonth: change,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
