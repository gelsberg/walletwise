import { BadRequestException, Injectable } from '@nestjs/common';
import { NetWorthItem } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { money, sum, toMoneyString } from '../../common/utils/money';
import { assertFound } from '../../common/utils/ownership';
import { formatDateOnly, parseDateOnly, todayInZone, yearMonthOf } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateNetWorthItemDto, UpdateNetWorthItemDto } from './net-worth.dto';
import { buildHistory, categoryMatchesKind, isStale, MAX_ITEMS, monthlyChange } from './net-worth-rules';

/**
 * What the user owns minus what they owe, from values they enter themselves. Walletwise never
 * connects to banks, so every figure is labelled as the user's own estimate.
 */
@Injectable()
export class NetWorthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async overview(userId: string) {
    const { today, currency } = await this.context(userId);
    const current = yearMonthOf(today);
    const items = await this.liveItems(userId);
    const snapshots = await this.prisma.netWorthSnapshot.findMany({ where: { userId }, orderBy: [{ year: 'asc' }, { month: 'asc' }] });
    const history = buildHistory(
      snapshots.map((s) => ({ year: s.year, month: s.month, assets: Number(s.assets), liabilities: Number(s.liabilities) })),
      current,
    );
    const totals = this.totals(items);
    return {
      currency,
      totals,
      change: items.length ? monthlyChange(history) : null,
      history: items.length ? history : [],
      items: items.map((i) => this.toView(i, today)),
      fromRecords: await this.fromRecords(userId),
    };
  }

  /** Compact figures for the dashboard card. */
  async summary(userId: string) {
    const overview = await this.overview(userId);
    return {
      hasItems: overview.items.length > 0,
      ...overview.totals,
      change: overview.change,
      staleCount: overview.items.filter((i) => i.stale).length,
    };
  }

  async create(userId: string, dto: CreateNetWorthItemDto) {
    if (!categoryMatchesKind(dto.kind, dto.category)) throw new BadRequestException('That category doesn’t match the item type');
    const { today, currency } = await this.context(userId);
    const count = await this.prisma.netWorthItem.count({ where: { userId, deletedAt: null } });
    if (count >= MAX_ITEMS) throw new BadRequestException(`You can track up to ${MAX_ITEMS} items. Combine a few small ones to add more.`);
    const created = await this.prisma.netWorthItem.create({
      data: {
        userId,
        kind: dto.kind,
        category: dto.category,
        name: dto.name,
        value: dto.value,
        currency,
        valuedOn: this.valuedOn(dto.valuedOn, today),
        note: dto.note || null,
      },
    });
    await this.audit.log('net_worth.item_created', userId, { type: 'NetWorthItem', id: created.id });
    await this.snapshot(userId, await this.liveItems(userId), today);
    return this.toView(created, today);
  }

  async update(userId: string, id: string, dto: UpdateNetWorthItemDto) {
    const item = assertFound(await this.prisma.netWorthItem.findFirst({ where: { id, userId, deletedAt: null } }), 'Item');
    if (dto.category && !categoryMatchesKind(item.kind, dto.category)) throw new BadRequestException('That category doesn’t match the item type');
    const { today } = await this.context(userId);
    const updated = await this.prisma.netWorthItem.update({
      where: { id },
      data: {
        category: dto.category,
        name: dto.name,
        value: dto.value,
        note: dto.note === undefined ? undefined : dto.note || null,
        // A new value without a date is a value as of today.
        valuedOn: dto.valuedOn ? this.valuedOn(dto.valuedOn, today) : dto.value !== undefined ? today : undefined,
      },
    });
    await this.audit.log('net_worth.item_updated', userId, { type: 'NetWorthItem', id });
    await this.snapshot(userId, await this.liveItems(userId), today);
    return this.toView(updated, today);
  }

  async remove(userId: string, id: string): Promise<void> {
    assertFound(await this.prisma.netWorthItem.findFirst({ where: { id, userId, deletedAt: null } }), 'Item');
    await this.prisma.netWorthItem.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log('net_worth.item_deleted', userId, { type: 'NetWorthItem', id });
    const { today } = await this.context(userId);
    await this.snapshot(userId, await this.liveItems(userId), today);
  }

  // ───────────────────────── helpers ─────────────────────────

  /** Rewrites this month's snapshot from the current values; earlier months stay as they were. */
  private async snapshot(userId: string, items: NetWorthItem[], today: Date): Promise<void> {
    const { year, month } = yearMonthOf(today);
    const t = this.totals(items);
    const data = { assets: t.assets, liabilities: t.liabilities };
    await this.prisma.netWorthSnapshot.upsert({
      where: { userId_year_month: { userId, year, month } },
      create: { userId, year, month, ...data },
      update: data,
    });
  }

  private totals(items: NetWorthItem[]) {
    const assets = sum(items.filter((i) => i.kind === 'ASSET').map((i) => i.value));
    const liabilities = sum(items.filter((i) => i.kind === 'LIABILITY').map((i) => i.value));
    return { assets: toMoneyString(assets), liabilities: toMoneyString(liabilities), netWorth: toMoneyString(assets.minus(liabilities)) };
  }

  /** Figures Walletwise already has, offered as starting points (the page hides ones already added). */
  private async fromRecords(userId: string) {
    const [contributions, investments, loans] = await Promise.all([
      this.prisma.goalContribution.findMany({
        where: { userId, goal: { status: { in: ['ACTIVE', 'COMPLETED'] } } },
        select: { type: true, amount: true },
      }),
      this.prisma.investmentContribution.aggregate({ where: { userId, deletedAt: null }, _sum: { amount: true } }),
      this.prisma.commitment.findMany({
        where: { userId, archivedAt: null, type: 'EMI' },
        select: { name: true, amount: true },
        orderBy: { amount: 'desc' },
        take: 5,
      }),
    ]);
    const goalSavings = contributions.reduce(
      (acc, c) => (c.type === 'WITHDRAWAL' ? acc.minus(money(c.amount)) : acc.plus(money(c.amount))),
      money(0),
    );
    return {
      goalSavings: goalSavings.greaterThan(0) ? toMoneyString(goalSavings) : null,
      investmentContributions: investments._sum.amount && money(investments._sum.amount).greaterThan(0) ? toMoneyString(investments._sum.amount) : null,
      loans: loans.map((l) => ({ name: l.name, monthlyPayment: toMoneyString(l.amount) })),
    };
  }

  private liveItems(userId: string) {
    return this.prisma.netWorthItem.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ kind: 'asc' }, { value: 'desc' }, { createdAt: 'asc' }],
    });
  }

  private async context(userId: string) {
    const pref = await this.prisma.userPreference.findUnique({ where: { userId }, select: { timezone: true, currency: true } });
    return { today: todayInZone(pref?.timezone), currency: pref?.currency ?? 'INR' };
  }

  private valuedOn(value: string | undefined, today: Date): Date {
    if (!value) return today;
    const date = parseDateOnly(value);
    if (date > today) throw new BadRequestException('The value date can’t be in the future');
    return date;
  }

  private toView(i: NetWorthItem, today: Date) {
    return {
      id: i.id,
      kind: i.kind,
      category: i.category,
      name: i.name,
      value: toMoneyString(i.value),
      currency: i.currency,
      valuedOn: formatDateOnly(i.valuedOn),
      stale: isStale(i.valuedOn, today),
      note: i.note,
    };
  }
}
