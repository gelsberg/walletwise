import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { money, sum, ZERO } from '../../common/utils/money';
import { monthLabel, todayInZone, yearMonthOf } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { BudgetService } from '../budget/budget.service';
import { systemCategoryId } from '../categories/system-categories';
import { SalaryService } from '../salary/salary.service';
import { computeGoalProgress } from '../savings-goals/goal-progress';
import { BudgetSimulationDto, SavingsSimulationDto } from './simulator.dto';
import { BudgetBaseline, projectSavings, simulateBudget } from './simulate';

/** Read-only: every method only reads data and returns projections. */
@Injectable()
export class SimulatorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salary: SalaryService,
    private readonly budgets: BudgetService,
  ) {}

  async budget(userId: string, dto: BudgetSimulationDto) {
    const pref = await this.prisma.userPreference.findUnique({ where: { userId } });
    const today = todayInZone(pref?.timezone);
    const ym = dto.year && dto.month ? { year: dto.year, month: dto.month } : yearMonthOf(today);
    const income = await this.salary.getMonthlyIncome(userId, ym.year, ym.month);
    if (!income.hasSalaryRecord) {
      throw new UnprocessableEntityException(`Add your salary for ${monthLabel(ym)} to run a simulation.`);
    }

    const { baseline, basis } = await this.baseline(userId, ym.year, ym.month, income.total);
    const goals = await this.goalsForSimulation(userId, ym.year, ym.month, today);
    const categoryChanges = [...(dto.categoryChanges ?? [])];
    if (dto.rentChange) categoryChanges.push({ categoryId: systemCategoryId('housing'), change: dto.rentChange });
    if (dto.rentChange && !baseline.expensesByCategory.has(systemCategoryId('housing'))) {
      baseline.expensesByCategory.set(systemCategoryId('housing'), { name: 'Rent / Hostel', amount: ZERO });
    }
    for (const change of categoryChanges) {
      if (!baseline.expensesByCategory.has(change.categoryId)) {
        const category = await this.prisma.category.findFirst({ where: { id: change.categoryId, OR: [{ userId: null }, { userId }] } });
        if (category) baseline.expensesByCategory.set(category.id, { name: category.name, amount: ZERO });
      }
    }

    const result = simulateBudget(
      baseline,
      {
        salaryChange: dto.salaryChange,
        categoryChanges,
        extraMonthlySavings: dto.extraMonthlySavings,
        oneTimePurchase: dto.oneTimePurchase ?? null,
      },
      goals,
      dto.focusGoalId,
    );
    return {
      period: { ...ym, label: monthLabel(ym) },
      baselineSource: basis,
      categories: [...baseline.expensesByCategory.entries()].map(([id, c]) => ({ categoryId: id, name: c.name, amount: c.amount.toFixed(2) })),
      ...result,
      note: 'This is a simulation. Your approved budget and transactions have not been changed.',
    };
  }

  async savings(userId: string, dto: SavingsSimulationDto) {
    let targetAmount: string | undefined;
    let startingAmount = dto.startingAmount;
    let goalName: string | undefined;
    if (dto.goalId) {
      const goal = await this.prisma.savingsGoal.findFirst({ where: { id: dto.goalId, userId }, include: { contributions: true } });
      if (goal) {
        const progress = computeGoalProgress({ targetAmount: goal.targetAmount, contributions: goal.contributions, today: new Date() });
        targetAmount = goal.targetAmount.toString();
        startingAmount = startingAmount ?? progress.saved.toString();
        goalName = goal.name;
      }
    }
    return {
      goalName: goalName ?? null,
      targetAmount: targetAmount ?? null,
      ...projectSavings({
        monthlyAmount: dto.monthlyAmount,
        months: dto.months,
        startingAmount,
        annualReturnPercent: dto.annualReturnPercent,
        targetAmount,
      }),
    };
  }

  private async baseline(userId: string, year: number, month: number, totalIncome: ReturnType<typeof money>) {
    const plan = await this.budgets.findForMonth(userId, year, month);
    const version = plan?.approvedVersion ?? plan?.draftVersion ?? null;
    let allocations: { categoryId: string; name: string; kind: string; amount: string; selected: boolean }[];
    let basis: 'approved' | 'draft' | 'suggested';
    if (version) {
      basis = plan?.approvedVersion ? 'approved' : 'draft';
      allocations = version.allocations.map((a) => ({
        categoryId: a.category.id,
        name: a.category.name,
        kind: a.kind,
        amount: a.amount,
        selected: a.isSelected,
      }));
    } else {
      // No budget yet: simulate against fresh engine suggestions (not saved).
      basis = 'suggested';
      const { result } = await this.budgets.runEngine(userId, year, month, totalIncome);
      allocations = result.allocations.map((a) => ({
        categoryId: a.categoryId ?? systemCategoryId(a.categorySlug),
        name: a.label,
        kind: a.kind,
        amount: a.amount.toFixed(2),
        selected: true,
      }));
    }
    const selected = allocations.filter((a) => a.selected);
    const byCategory = new Map<string, { name: string; amount: ReturnType<typeof money> }>();
    for (const a of selected.filter((x) => x.kind === 'EXPENSE')) {
      const entry = byCategory.get(a.categoryId) ?? { name: a.name, amount: ZERO };
      entry.amount = entry.amount.plus(a.amount);
      byCategory.set(a.categoryId, entry);
    }
    const baseline: BudgetBaseline = {
      income: totalIncome,
      plannedExpenses: sum(selected.filter((a) => a.kind === 'EXPENSE').map((a) => a.amount)),
      plannedSavings: sum(selected.filter((a) => a.kind === 'SAVINGS').map((a) => a.amount)),
      plannedInvestments: sum(selected.filter((a) => a.kind === 'INVESTMENT').map((a) => a.amount)),
      expensesByCategory: byCategory,
    };
    return { baseline, basis };
  }

  private async goalsForSimulation(userId: string, year: number, month: number, today: Date) {
    const [goals, approved] = await Promise.all([
      this.prisma.savingsGoal.findMany({ where: { userId, status: 'ACTIVE' }, include: { contributions: true }, orderBy: { priority: 'asc' } }),
      this.budgets.approvedForMonth(userId, year, month),
    ]);
    return goals
      .map((g) => {
        const progress = computeGoalProgress({
          targetAmount: g.targetAmount,
          monthlyTarget: g.monthlyTarget,
          targetDate: g.targetDate,
          contributions: g.contributions,
          today,
        });
        const allocation = approved?.allocations.find((a) => a.savingsGoalId === g.id && a.isSelected);
        const monthly = allocation ? money(allocation.amount) : progress.monthlyContributionTarget ?? progress.recentMonthlyAverage;
        return { id: g.id, name: g.name, remaining: progress.remaining, monthlyContribution: monthly };
      })
      .filter((g) => g.remaining.greaterThan(0));
  }
}
