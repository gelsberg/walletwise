import { BadRequestException, Injectable } from '@nestjs/common';
import { InvestmentContribution } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { money, sum, toMoneyString } from '../../common/utils/money';
import { assertFound } from '../../common/utils/ownership';
import { formatDateOnly, monthRangeWhere, parseDateOnly, todayInZone, yearMonthOf, YearMonth } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateInvestmentDto, ListInvestmentsQuery, UpdateInvestmentDto } from './investment.dto';

/**
 * Records money the user has actually put into investments. Walletwise tracks contributions only;
 * it does not value holdings or project returns.
 */
@Injectable()
export class InvestmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, query: ListInvestmentsQuery) {
    const items = await this.prisma.investmentContribution.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(query.year ? { year: query.year } : {}),
        ...(query.month ? { month: query.month } : {}),
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
    const byInstrument = new Map<string, ReturnType<typeof money>>();
    for (const i of items) byInstrument.set(i.instrument, (byInstrument.get(i.instrument) ?? money(0)).plus(i.amount));
    return {
      items: items.map((i) => this.toView(i)),
      total: toMoneyString(sum(items.map((i) => i.amount))),
      byInstrument: [...byInstrument.entries()]
        .map(([instrument, amount]) => ({ instrument, amount: toMoneyString(amount) }))
        .sort((a, b) => Number(b.amount) - Number(a.amount)),
    };
  }

  async create(userId: string, dto: CreateInvestmentDto) {
    const date = await this.validDate(userId, dto.date);
    const { year, month } = yearMonthOf(date);
    const created = await this.prisma.investmentContribution.create({
      data: { userId, instrument: dto.instrument, name: dto.name, amount: dto.amount, date, year, month, note: dto.note },
    });
    return this.toView(created);
  }

  async update(userId: string, id: string, dto: UpdateInvestmentDto) {
    assertFound(await this.prisma.investmentContribution.findFirst({ where: { id, userId, deletedAt: null } }), 'Investment');
    const date = dto.date ? await this.validDate(userId, dto.date) : undefined;
    const updated = await this.prisma.investmentContribution.update({
      where: { id },
      data: {
        instrument: dto.instrument,
        name: dto.name,
        amount: dto.amount,
        note: dto.note,
        ...(date ? { date, ...yearMonthOf(date) } : {}),
      },
    });
    return this.toView(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    assertFound(await this.prisma.investmentContribution.findFirst({ where: { id, userId, deletedAt: null } }), 'Investment');
    await this.prisma.investmentContribution.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log('investment.deleted', userId, { type: 'InvestmentContribution', id });
  }

  inRange(userId: string, from: YearMonth, to: YearMonth) {
    return this.prisma.investmentContribution.findMany({ where: { userId, deletedAt: null, ...monthRangeWhere(from, to) } });
  }

  private async validDate(userId: string, value: string): Promise<Date> {
    const date = parseDateOnly(value);
    const pref = await this.prisma.userPreference.findUnique({ where: { userId }, select: { timezone: true } });
    if (date > todayInZone(pref?.timezone)) throw new BadRequestException('Date cannot be in the future');
    return date;
  }

  private toView(i: InvestmentContribution) {
    return {
      id: i.id,
      instrument: i.instrument,
      name: i.name,
      amount: toMoneyString(i.amount),
      currency: i.currency,
      date: formatDateOnly(i.date),
      note: i.note,
      createdAt: i.createdAt,
    };
  }
}
