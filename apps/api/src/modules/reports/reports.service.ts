import { Injectable } from '@nestjs/common';
import { formatINR, money, toMoneyString } from '../../common/utils/money';
import { financialYearRange, formatDateOnly, monthLabel } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { toCsv } from './csv';
import { pdfMoney, ReportPdf } from './pdf';

type Basis = 'CALENDAR' | 'INDIAN_FY';
const DISCLAIMER =
  'Walletwise provides budgeting information only. It is not investment, tax or legal advice, and projections are not guarantees.';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portfolio: PortfolioService,
    private readonly analytics: AnalyticsService,
    private readonly goals: SavingsGoalsService,
  ) {}

  async monthly(userId: string, year: number, month: number) {
    const [snapshot, goals, plan] = await Promise.all([
      this.portfolio.monthSnapshot(userId, year, month),
      this.goals.list(userId),
      this.prisma.budgetPlan.findUnique({
        where: { userId_year_month: { userId, year, month } },
        include: { approvedVersion: true },
      }),
    ]);
    const deviations = snapshot.categories
      .filter((c) => c.status === 'over' || c.status === 'unplanned' || Number(c.remaining) !== 0)
      .map((c) => ({ category: c.name, planned: c.planned, actual: c.actual, deviation: toMoneyString(money(c.actual).minus(c.planned)), status: c.status }))
      .sort((a, b) => Math.abs(Number(b.deviation)) - Math.abs(Number(a.deviation)));
    return {
      period: { year, month, label: monthLabel({ year, month }) },
      generatedAt: new Date().toISOString(),
      income: snapshot.income,
      budget: snapshot.budget,
      totals: snapshot.totals,
      categories: snapshot.categories,
      savings: snapshot.savings,
      investments: snapshot.investments,
      deviations,
      goals: goals.items.map((g) => ({
        name: g.name,
        status: g.status,
        target: g.targetAmount,
        saved: g.savedAmount,
        progressPercent: g.progressPercent,
      })),
      health: snapshot.health,
      engineWarnings: (plan?.approvedVersion?.warnings as { message: string }[] | undefined)?.map((w) => w.message) ?? [],
      insights: this.monthInsights(snapshot),
    };
  }

  async yearly(userId: string, year: number, basis: Basis = 'CALENDAR') {
    const range = basis === 'INDIAN_FY' ? financialYearRange(year) : { from: { year, month: 1 }, to: { year, month: 12 } };
    const [annual, categories, goals] = await Promise.all([
      this.portfolio.annual(userId, year, basis),
      this.analytics.categoryBreakdown(userId, range.from, range.to),
      this.goals.list(userId),
    ]);
    const withData = annual.months.filter((m) => m.incomeRecorded || Number(m.actualExpenses) > 0);
    const highest = [...withData].sort((a, b) => Number(b.actualExpenses) - Number(a.actualExpenses))[0];
    const insights: string[] = [];
    if (withData.length) {
      insights.push(`You recorded income in ${annual.months.filter((m) => m.incomeRecorded).length} month(s) and approved budgets for ${annual.monthsWithBudget}.`);
      if (highest) insights.push(`Highest spending month: ${highest.label} (${formatINR(highest.actualExpenses)}).`);
      if (categories.items[0]) insights.push(`Largest spending category: ${categories.items[0].name} (${formatINR(categories.items[0].actual)}, ${categories.items[0].sharePercent}% of spending).`);
      insights.push(`You saved and invested ${annual.totals.savingsRatePercent}% of recorded income.`);
    } else {
      insights.push('No data recorded for this period yet.');
    }
    return {
      period: { year, basis, label: annual.label },
      generatedAt: new Date().toISOString(),
      months: annual.months,
      totals: annual.totals,
      monthsWithBudget: annual.monthsWithBudget,
      categories: categories.items,
      goals: goals.items.map((g) => ({ name: g.name, status: g.status, target: g.targetAmount, saved: g.savedAmount, progressPercent: g.progressPercent })),
      insights,
    };
  }

  // ───────────────────────── exports ─────────────────────────

  async exportMonthlyCsv(userId: string, year: number, month: number): Promise<string> {
    const r = await this.monthly(userId, year, month);
    const rows: unknown[][] = [
      ['Walletwise monthly report', r.period.label],
      [],
      ['Summary', 'Amount (INR)'],
      ['Total income', r.income.total],
      ['Planned expenses', r.totals.plannedExpenses],
      ['Actual expenses', r.totals.actualExpenses],
      ['Planned savings', r.totals.plannedSavings],
      ['Actual savings contributions', r.totals.actualSavings],
      ['Planned investments', r.totals.plannedInvestments],
      ['Actual investment contributions', r.totals.actualInvestments],
      ['Left in account (not savings)', r.totals.leftInAccount],
      ['Budget health', r.health.label + (r.health.score !== null ? ` (${r.health.score}/100)` : '')],
      [],
      ['Category', 'Planned', 'Actual', 'Remaining', 'Status'],
      ...r.categories.map((c) => [c.name, c.planned, c.actual, c.remaining, c.status]),
      [],
      ['Savings', 'Planned', 'Actual', 'Remaining'],
      ...r.savings.map((s) => [s.label, s.planned, s.actual, s.remaining]),
      [],
      ['Goal', 'Target', 'Saved', 'Progress %'],
      ...r.goals.map((g) => [g.name, g.target, g.saved, g.progressPercent]),
    ];
    return toCsv(rows);
  }

  async exportYearlyCsv(userId: string, year: number, basis: Basis): Promise<string> {
    const r = await this.yearly(userId, year, basis);
    return toCsv([
      ['Walletwise annual report', r.period.label],
      [],
      ['Month', 'Income', 'Planned expenses', 'Actual expenses', 'Planned savings', 'Actual savings', 'Planned investments', 'Actual investments', 'Left in account', 'Budget'],
      ...r.months.map((m) => [m.label, m.income, m.plannedExpenses, m.actualExpenses, m.plannedSavings, m.actualSavings, m.plannedInvestments, m.actualInvestments, m.leftInAccount, m.budgetStatus]),
      ['Total', r.totals.income, r.totals.plannedExpenses, r.totals.actualExpenses, r.totals.plannedSavings, r.totals.actualSavings, r.totals.plannedInvestments, r.totals.actualInvestments, r.totals.leftInAccount, ''],
      [],
      ['Category', 'Actual', 'Planned', 'Share %'],
      ...r.categories.map((c) => [c.name, c.actual, c.planned, c.sharePercent]),
    ]);
  }

  async exportTransactionsCsv(userId: string, year: number, month?: number): Promise<string> {
    const items = await this.prisma.transaction.findMany({
      where: { userId, deletedAt: null, year, ...(month ? { month } : {}) },
      include: { category: true },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });
    return toCsv([
      ['date', 'description', 'amount', 'type', 'category', 'payment_method', 'merchant', 'recurring', 'source'],
      ...items.map((t) => [formatDateOnly(t.date), t.description, toMoneyString(t.amount), t.type, t.category.name, t.paymentMethod, t.merchant ?? '', t.isRecurring ? 'yes' : 'no', t.source]),
    ]);
  }

  async exportMonthlyPdf(userId: string, year: number, month: number): Promise<Buffer> {
    const r = await this.monthly(userId, year, month);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const pdf = new ReportPdf(`Monthly report — ${r.period.label}`, `Prepared for ${user.name} · Generated ${formatDateOnly(new Date())}`);
    pdf.heading('Summary').keyValues([
      ['Total income', pdfMoney(r.income.total)],
      ['Planned expenses', pdfMoney(r.totals.plannedExpenses)],
      ['Actual expenses', pdfMoney(r.totals.actualExpenses)],
      ['Planned savings', pdfMoney(r.totals.plannedSavings)],
      ['Actual savings contributions', pdfMoney(r.totals.actualSavings)],
      ['Planned investments', pdfMoney(r.totals.plannedInvestments)],
      ['Actual investment contributions', pdfMoney(r.totals.actualInvestments)],
      ['Left in account (not counted as savings)', pdfMoney(r.totals.leftInAccount)],
    ]);
    pdf.paragraph(`Budget health: ${r.health.label}${r.health.score !== null ? ` (${r.health.score}/100)` : ''}. ${r.health.reasons.join(' ')}`);
    if (r.categories.length) {
      pdf.heading('Planned vs actual by category').table(
        ['Category', 'Planned', 'Actual', 'Remaining'],
        r.categories.map((c) => [c.name, pdfMoney(c.planned), pdfMoney(c.actual), pdfMoney(c.remaining)]),
      );
    }
    if (r.savings.length) {
      pdf.heading('Savings').table(['Savings', 'Planned', 'Actual', 'Remaining'], r.savings.map((s) => [s.label, pdfMoney(s.planned), pdfMoney(s.actual), pdfMoney(s.remaining)]));
    }
    if (r.goals.length) {
      pdf.heading('Goal progress').table(['Goal', 'Target', 'Saved', 'Progress'], r.goals.map((g) => [g.name, pdfMoney(g.target), pdfMoney(g.saved), `${g.progressPercent}%`]));
    }
    pdf.heading('Insights').bullets(r.insights.map((i) => i.replace(/₹/g, 'Rs. ')));
    pdf.footer(DISCLAIMER);
    return pdf.toBuffer();
  }

  async exportYearlyPdf(userId: string, year: number, basis: Basis): Promise<Buffer> {
    const r = await this.yearly(userId, year, basis);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const pdf = new ReportPdf(`Annual report — ${r.period.label}`, `Prepared for ${user.name} · Generated ${formatDateOnly(new Date())}`);
    pdf.heading('Totals').keyValues([
      ['Income', pdfMoney(r.totals.income)],
      ['Actual expenses', pdfMoney(r.totals.actualExpenses)],
      ['Actual savings contributions', pdfMoney(r.totals.actualSavings)],
      ['Actual investment contributions', pdfMoney(r.totals.actualInvestments)],
      ['Left in account', pdfMoney(r.totals.leftInAccount)],
    ]);
    pdf.heading('Month by month').table(
      ['Month', 'Income', 'Expenses', 'Savings', 'Invested'],
      r.months.map((m) => [m.label, pdfMoney(m.income), pdfMoney(m.actualExpenses), pdfMoney(m.actualSavings), pdfMoney(m.actualInvestments)]),
    );
    if (r.categories.length) {
      pdf.heading('Spending by category').table(['Category', 'Actual', 'Planned', 'Share'], r.categories.map((c) => [c.name, pdfMoney(c.actual), pdfMoney(c.planned), `${c.sharePercent}%`]));
    }
    pdf.heading('Insights').bullets(r.insights.map((i) => i.replace(/₹/g, 'Rs. ')));
    pdf.footer(DISCLAIMER);
    return pdf.toBuffer();
  }

  // ───────────────────────── helpers ─────────────────────────

  private monthInsights(s: Awaited<ReturnType<PortfolioService['monthSnapshot']>>): string[] {
    const out: string[] = [];
    if (!s.income.recorded) out.push('No income recorded for this month.');
    if (s.budget.status !== 'APPROVED') out.push('No approved budget — planned figures are empty.');
    const over = s.categories.filter((c) => c.status === 'over');
    if (over.length) out.push(`Over budget in ${over.map((c) => `${c.name} by ${formatINR(money(c.remaining).abs())}`).join(', ')}.`);
    const unplanned = s.categories.filter((c) => c.status === 'unplanned');
    if (unplanned.length) out.push(`Spending without a budget line: ${unplanned.map((c) => `${c.name} (${formatINR(c.actual)})`).join(', ')}.`);
    const plannedSave = money(s.totals.plannedSavings).plus(s.totals.plannedInvestments);
    const actualSave = money(s.totals.actualSavings).plus(s.totals.actualInvestments);
    if (plannedSave.greaterThan(0)) {
      out.push(`You contributed ${formatINR(actualSave)} of ${formatINR(plannedSave)} planned to savings and investments (${Math.round(actualSave.dividedBy(plannedSave).times(100).toNumber())}%).`);
    }
    if (money(s.totals.leftInAccount).greaterThan(0) && s.elapsedFraction >= 1) {
      out.push(`${formatINR(s.totals.leftInAccount)} remained in your account. It only counts as savings once you transfer it to a goal.`);
    }
    if (!out.length) out.push('Everything went to plan this month.');
    return out;
  }
}

