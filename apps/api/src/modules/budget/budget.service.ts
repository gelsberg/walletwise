import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  BudgetAllocation,
  BudgetPlan,
  BudgetPlanVersion,
  Category,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { Decimal, money, monthlyEquivalent, sum, toMoneyString } from '../../common/utils/money';
import { assertFound } from '../../common/utils/ownership';
import { addMonths, monthLabel, monthRangeWhere, todayInZone, yearMonthOf } from '../../common/utils/period';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { systemCategoryId } from '../categories/system-categories';
import { CommitmentsService } from '../commitments/commitments.service';
import { SalaryService } from '../salary/salary.service';
import { computeGoalProgress } from '../savings-goals/goal-progress';
import { AllocationInputDto, UpdateDraftDto } from './dto/budget.dto';
import { AllocationForValidation, summariseAllocations } from './engine/allocation-validator';
import { EngineInput, EngineResult, EssentialSlug, formatAmount, generateBudget, goalPace } from './engine/budget-engine';
import { GoalSyncOutcome, SyncAllocation, syncGoalAllocation } from './engine/goal-sync';

type AllocationWithCategory = BudgetAllocation & { category: Category };
type VersionFull = BudgetPlanVersion & { allocations: AllocationWithCategory[] };

interface StoredSuggestion {
  categoryId: string;
  label: string;
  kind: 'EXPENSE' | 'SAVINGS' | 'INVESTMENT';
  amount: string;
  isMandatory: boolean;
  source: 'COMMITMENT' | 'ENGINE' | 'USER';
  explanation: string;
  savingsGoalId: string | null;
  sortOrder: number;
}

export interface BudgetGoalUpdate {
  planId: string;
  year: number;
  month: number;
  label: string;
  /** Whether the change went into an open draft or a new approved version. */
  target: 'draft' | 'approved';
  outcome: GoalSyncOutcome['kind'];
  amount: string | null;
  requested: string | null;
}

const versionInclude = {
  allocations: { include: { category: true }, orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.BudgetPlanVersionInclude;

@Injectable()
export class BudgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salary: SalaryService,
    private readonly commitments: CommitmentsService,
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  // ───────────────────────── queries ─────────────────────────

  async list(userId: string, year?: number) {
    const plans = await this.prisma.budgetPlan.findMany({
      where: { userId, ...(year ? { year } : {}) },
      include: { versions: { orderBy: { versionNumber: 'asc' } } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    return plans.map((plan) => {
      const approved = plan.versions.find((v) => v.id === plan.approvedVersionId) ?? null;
      const draft = plan.versions.find((v) => v.status === 'DRAFT') ?? null;
      const current = approved ?? draft;
      return {
        id: plan.id,
        year: plan.year,
        month: plan.month,
        label: monthLabel(plan),
        status: plan.status,
        hasDraft: Boolean(draft),
        versionCount: plan.versions.filter((v) => v.status !== 'DISCARDED').length,
        approvedVersionNumber: approved?.versionNumber ?? null,
        approvedAt: approved?.approvedAt ?? null,
        totalIncome: current ? toMoneyString(current.totalIncome) : null,
        totalAllocated: current ? toMoneyString(current.totalAllocated) : null,
        unallocated: current ? toMoneyString(current.unallocated) : null,
      };
    });
  }

  async get(userId: string, planId: string) {
    const plan = assertFound(
      await this.prisma.budgetPlan.findFirst({
        where: { id: planId, userId },
        include: { versions: { include: versionInclude, orderBy: { versionNumber: 'asc' } } },
      }),
      'Budget',
    );
    return this.planView(plan);
  }

  async findForMonth(userId: string, year: number, month: number) {
    const plan = await this.prisma.budgetPlan.findUnique({ where: { userId_year_month: { userId, year, month } } });
    return plan ? this.get(userId, plan.id) : null;
  }

  async getVersion(userId: string, planId: string, versionId: string) {
    const version = assertFound(
      await this.prisma.budgetPlanVersion.findFirst({
        where: { id: versionId, budgetPlanId: planId, plan: { userId } },
        include: versionInclude,
      }),
      'Budget version',
    );
    return this.versionView(version);
  }

  /** The approved allocations for a month (used by portfolio, analytics, assistant). */
  async approvedForMonth(userId: string, year: number, month: number): Promise<VersionFull | null> {
    const plan = await this.prisma.budgetPlan.findUnique({
      where: { userId_year_month: { userId, year, month } },
      include: { approvedVersion: { include: versionInclude } },
    });
    return plan?.approvedVersion ?? null;
  }

  // ───────────────────────── generation ─────────────────────────

  /**
   * Generate suggestions for a month:
   *  - no plan yet          → new plan with draft v1
   *  - plan with a draft    → draft allocations replaced by fresh suggestions
   *  - approved, no draft   → new draft version; the approved version is untouched
   */
  async generate(userId: string, year: number, month: number) {
    const income = await this.salary.getMonthlyIncome(userId, year, month);
    if (!income.hasSalaryRecord) {
      throw new UnprocessableEntityException(`Add your salary for ${monthLabel({ year, month })} before generating a budget.`);
    }
    const { engineInput, result } = await this.runEngine(userId, year, month, income.total);
    const suggestions = this.toSuggestions(result);

    const planId = await this.saveDraft(userId, year, month, income.currency, this.versionEngineData(result, engineInput, suggestions), suggestions, 'budget.generated');
    return this.get(userId, planId);
  }

  /**
   * Puts a set of allocations into the month's draft: replaces an open draft, or starts a new draft
   * version next to an approved one (which stays untouched), creating the plan if needed.
   */
  private async saveDraft(
    userId: string,
    year: number,
    month: number,
    currency: string,
    versionData: Omit<Prisma.BudgetPlanVersionUncheckedCreateInput, 'budgetPlanId' | 'versionNumber'>,
    suggestions: StoredSuggestion[],
    auditAction: 'budget.generated' | 'budget.copied',
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      let plan = await tx.budgetPlan.findUnique({ where: { userId_year_month: { userId, year, month } }, include: { versions: true } });
      if (!plan) plan = await tx.budgetPlan.create({ data: { userId, year, month, currency }, include: { versions: true } });
      const draft = plan.versions.find((v) => v.status === 'DRAFT');
      if (draft) {
        await tx.budgetAllocation.deleteMany({ where: { versionId: draft.id } });
        await tx.budgetPlanVersion.update({ where: { id: draft.id }, data: versionData });
        await this.createAllocations(tx, draft.id, suggestions);
      } else {
        const approved = plan.versions.find((v) => v.id === plan!.approvedVersionId);
        const version = await tx.budgetPlanVersion.create({
          data: {
            ...versionData,
            budgetPlanId: plan.id,
            versionNumber: Math.max(0, ...plan.versions.map((v) => v.versionNumber)) + 1,
            basedOnVersion: approved?.versionNumber ?? null,
          },
        });
        await this.createAllocations(tx, version.id, suggestions);
      }
      await this.audit.log(auditAction, userId, { type: 'BudgetPlan', id: plan.id }, { year, month }, tx);
      return plan.id;
    });
  }

  /**
   * Starts this month's draft from last month's approved budget, at this month's income.
   * Rows for goals that are no longer active are left out; nothing else is changed, so the
   * draft can be over income — it then shows a warning and can't be approved until adjusted.
   */
  async copyPrevious(userId: string, year: number, month: number) {
    const income = await this.salary.getMonthlyIncome(userId, year, month);
    if (!income.hasSalaryRecord) {
      throw new UnprocessableEntityException(`Add your salary for ${monthLabel({ year, month })} before planning its budget.`);
    }
    const prev = addMonths({ year, month }, -1);
    const prevLabel = monthLabel(prev);
    const prevPlan = await this.prisma.budgetPlan.findUnique({
      where: { userId_year_month: { userId, year: prev.year, month: prev.month } },
      include: { approvedVersion: { include: versionInclude } },
    });
    const source = prevPlan?.approvedVersion;
    if (!source) throw new UnprocessableEntityException(`There’s no approved budget for ${prevLabel} to copy.`);

    const activeGoals = new Set((await this.prisma.savingsGoal.findMany({ where: { userId, status: 'ACTIVE' }, select: { id: true } })).map((g) => g.id));
    const dropped = source.allocations.filter((a) => a.isSelected && a.savingsGoalId && !activeGoals.has(a.savingsGoalId));
    const rows = source.allocations.filter((a) => a.isSelected && !dropped.includes(a));
    const suggestions: StoredSuggestion[] = rows.map((a, index) => ({
      categoryId: a.categoryId,
      label: a.label,
      kind: a.kind,
      amount: money(a.amount).toFixed(2),
      isMandatory: a.isMandatory,
      source: a.source,
      explanation: a.explanation ?? `Same as ${prevLabel}.`,
      savingsGoalId: a.savingsGoalId,
      sortOrder: index,
    }));
    const total = sum(rows.map((a) => money(a.amount)));
    const currency = prevPlan.currency;
    const f = (d: Prisma.Decimal) => formatAmount(d, currency);
    const warnings: { code: string; severity: 'info' | 'warning' | 'critical'; message: string }[] = [];
    if (total.greaterThan(income.total)) {
      warnings.push({
        code: 'COPIED_OVER_INCOME',
        severity: 'critical',
        message: `${prevLabel}’s plan adds up to ${f(total)}, but your ${monthLabel({ year, month })} income is ${f(income.total)}. Lower some amounts by ${f(total.minus(income.total))} before approving.`,
      });
    } else if (total.lessThan(income.total)) {
      warnings.push({
        code: 'UNALLOCATED_BALANCE',
        severity: 'info',
        message: `Your income is ${f(income.total.minus(total))} higher than ${prevLabel}. Give it a job: add it to a goal, savings or flexible spending.`,
      });
    }
    if (dropped.length) {
      warnings.push({ code: 'GOALS_DROPPED', severity: 'info', message: `Left out finished goals: ${dropped.map((a) => a.label.replace(/^Goal: /, '')).join(', ')}.` });
    }
    const planId = await this.saveDraft(
      userId,
      year,
      month,
      income.currency,
      {
        status: 'DRAFT',
        totalIncome: income.total,
        totalAllocated: total,
        unallocated: income.total.minus(total),
        engineVersion: source.engineVersion,
        engineInputs: JSON.parse(JSON.stringify({ copiedFrom: { ...prev, versionNumber: source.versionNumber }, suggestions })) as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        note: `Copied from ${prevLabel} (version ${source.versionNumber}).`,
      },
      suggestions,
      'budget.copied',
    );
    return this.get(userId, planId);
  }

  /** Re-run the engine for the plan's month (Regenerate Suggestions). */
  async regenerate(userId: string, planId: string) {
    const plan = assertFound(await this.prisma.budgetPlan.findFirst({ where: { id: planId, userId } }), 'Budget');
    return this.generate(userId, plan.year, plan.month);
  }

  /** Reset the draft to the engine's original suggestions (Restore Original Recommendations). */
  async restore(userId: string, planId: string) {
    const draft = await this.requireDraft(userId, planId);
    const suggestions = (draft.engineInputs as { suggestions?: StoredSuggestion[] }).suggestions ?? [];
    await this.prisma.$transaction(async (tx) => {
      await tx.budgetAllocation.deleteMany({ where: { versionId: draft.id } });
      await this.createAllocations(tx, draft.id, suggestions);
      await this.refreshTotals(tx, draft.id);
    });
    return this.get(userId, planId);
  }

  // ───────────────────────── drafts ─────────────────────────

  /** Live validation of proposed allocations without saving anything. */
  async preview(userId: string, planId: string, dto: UpdateDraftDto) {
    const version = await this.currentEditableOrApproved(userId, planId);
    const existing = new Map(version.allocations.map((a) => [a.id, a]));
    return summariseAllocations(version.totalIncome, dto.allocations.map((a, i) => this.forValidation(a, existing, i)));
  }

  /** Save edits to the draft (Save Draft). Approved versions can never be edited in place. */
  async updateDraft(userId: string, planId: string, dto: UpdateDraftDto) {
    const draft = await this.requireDraft(userId, planId);
    const existing = new Map(draft.allocations.map((a) => [a.id, a]));
    const incomingIds = new Set(dto.allocations.filter((a) => a.id).map((a) => a.id!));

    for (const a of dto.allocations) {
      if (a.id && !existing.has(a.id)) throw new BadRequestException('Allocation does not belong to this draft');
    }
    // Mandatory commitments may be deselected (with a reason) but never silently removed.
    for (const a of draft.allocations) {
      if (a.isMandatory && !incomingIds.has(a.id)) {
        throw new BadRequestException(
          `"${a.label}" is mandatory and cannot be removed. Untick it and give a reason if it does not apply this month.`,
        );
      }
    }
    await this.assertCategoriesAndGoals(userId, dto.allocations);

    await this.prisma.$transaction(async (tx) => {
      const removed = draft.allocations.filter((a) => !incomingIds.has(a.id)).map((a) => a.id);
      if (removed.length) await tx.budgetAllocation.deleteMany({ where: { id: { in: removed }, versionId: draft.id } });
      for (const [index, a] of dto.allocations.entries()) {
        const prior = a.id ? existing.get(a.id) : undefined;
        const data = {
          categoryId: a.categoryId,
          label: a.label,
          kind: a.kind,
          amount: money(a.amount),
          isSelected: a.isSelected,
          exclusionReason: !a.isSelected && prior?.isMandatory ? a.exclusionReason?.trim() || null : null,
          savingsGoalId: a.savingsGoalId ?? null,
          sortOrder: index,
        };
        if (prior) {
          await tx.budgetAllocation.update({ where: { id: prior.id }, data });
        } else {
          await tx.budgetAllocation.create({
            data: { ...data, versionId: draft.id, source: 'USER', isMandatory: false, explanation: 'Added by you.' },
          });
        }
      }
      if (dto.note !== undefined) await tx.budgetPlanVersion.update({ where: { id: draft.id }, data: { note: dto.note } });
      await this.refreshTotals(tx, draft.id);
      await this.audit.log('budget.draft_updated', userId, { type: 'BudgetPlanVersion', id: draft.id }, undefined, tx);
    });
    return this.get(userId, planId);
  }

  /** Approve the draft. Validation errors block approval; previous approval is superseded, not edited. */
  async approve(userId: string, planId: string) {
    const draft = await this.requireDraft(userId, planId);
    const summary = summariseAllocations(draft.totalIncome, draft.allocations.map((a) => this.storedForValidation(a)));
    if (!summary.canApprove) {
      throw new UnprocessableEntityException({
        message: summary.errors[0]?.message ?? 'This budget cannot be approved yet',
        details: summary,
      });
    }
    // Income may have changed since generation; approval always checks the latest salary record.
    const plan = await this.prisma.budgetPlan.findUniqueOrThrow({ where: { id: planId } });
    const income = await this.salary.getMonthlyIncome(userId, plan.year, plan.month);
    if (income.hasSalaryRecord && !income.total.equals(draft.totalIncome)) {
      await this.prisma.$transaction(async (tx) => {
        await tx.budgetPlanVersion.update({ where: { id: draft.id }, data: { totalIncome: income.total } });
        await this.refreshTotals(tx, draft.id);
      });
      throw new ConflictException(
        'Your income for this month changed since this draft was prepared. The draft now uses your latest income — please review it and approve again.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (plan.approvedVersionId) {
        await tx.budgetPlanVersion.update({ where: { id: plan.approvedVersionId }, data: { status: 'SUPERSEDED' } });
      }
      await tx.budgetPlanVersion.update({ where: { id: draft.id }, data: { status: 'APPROVED', approvedAt: new Date() } });
      await tx.budgetPlan.update({ where: { id: planId }, data: { status: 'APPROVED', approvedVersionId: draft.id } });
      await this.audit.log('budget.approved', userId, { type: 'BudgetPlanVersion', id: draft.id }, { version: draft.versionNumber }, tx);
    });
    return this.get(userId, planId);
  }

  /** Start a revision of the approved budget: a new draft copied from it. */
  async createRevision(userId: string, planId: string) {
    const plan = assertFound(
      await this.prisma.budgetPlan.findFirst({
        where: { id: planId, userId },
        include: { versions: true, approvedVersion: { include: { allocations: { orderBy: { sortOrder: 'asc' } } } } },
      }),
      'Budget',
    );
    if (!plan.approvedVersion) throw new BadRequestException('Only an approved budget can be revised. Edit the draft instead.');
    if (plan.versions.some((v) => v.status === 'DRAFT')) {
      throw new ConflictException('A revision is already in progress for this month');
    }
    const source = plan.approvedVersion;
    const income = await this.salary.getMonthlyIncome(userId, plan.year, plan.month);
    await this.prisma.$transaction(async (tx) => {
      const version = await tx.budgetPlanVersion.create({
        data: {
          budgetPlanId: plan.id,
          versionNumber: Math.max(...plan.versions.map((v) => v.versionNumber)) + 1,
          basedOnVersion: source.versionNumber,
          status: 'DRAFT',
          totalIncome: income.hasSalaryRecord ? income.total : source.totalIncome,
          totalAllocated: source.totalAllocated,
          unallocated: source.unallocated,
          engineVersion: source.engineVersion,
          engineInputs: source.engineInputs as Prisma.InputJsonValue,
          warnings: source.warnings as Prisma.InputJsonValue,
        },
      });
      await tx.budgetAllocation.createMany({
        data: source.allocations.map((a) => ({
          versionId: version.id,
          categoryId: a.categoryId,
          savingsGoalId: a.savingsGoalId,
          label: a.label,
          kind: a.kind,
          suggestedAmount: a.suggestedAmount,
          amount: a.amount,
          isMandatory: a.isMandatory,
          isSelected: a.isSelected,
          exclusionReason: a.exclusionReason,
          source: a.source,
          explanation: a.explanation,
          sortOrder: a.sortOrder,
        })),
      });
      await this.refreshTotals(tx, version.id);
      await this.audit.log('budget.revision_created', userId, { type: 'BudgetPlanVersion', id: version.id }, undefined, tx);
    });
    return this.get(userId, planId);
  }

  /** Discard the open draft. A plan that was never approved is removed entirely. */
  async discardDraft(userId: string, planId: string) {
    const draft = await this.requireDraft(userId, planId);
    const plan = await this.prisma.budgetPlan.findUniqueOrThrow({ where: { id: planId } });
    if (!plan.approvedVersionId) {
      await this.prisma.budgetPlan.delete({ where: { id: planId } });
      await this.audit.log('budget.draft_discarded', userId, { type: 'BudgetPlan', id: planId });
      return null;
    }
    await this.prisma.budgetPlanVersion.update({ where: { id: draft.id }, data: { status: 'DISCARDED' } });
    await this.audit.log('budget.draft_discarded', userId, { type: 'BudgetPlanVersion', id: draft.id });
    return this.get(userId, planId);
  }

  // ───────────────────────── goals ↔ budgets ─────────────────────────

  /**
   * Reflects a goal in this month's and any later months' budgets, without regenerating them.
   * An open draft is edited in place; an approved budget gets a new approved version (the previous one
   * is kept as history) with a note saying what changed. `remove` takes the goal out instead.
   */
  async syncGoal(userId: string, goalId: string, mode: 'apply' | 'remove' = 'apply'): Promise<BudgetGoalUpdate[]> {
    const [goal, pref] = await Promise.all([
      this.prisma.savingsGoal.findFirst({ where: { id: goalId, userId }, include: { contributions: true } }),
      this.prisma.userPreference.findUnique({ where: { userId } }),
    ]);
    if (!goal) return [];
    const currency = pref?.currency ?? 'INR';
    const today = todayInZone(pref?.timezone);
    const current = yearMonthOf(today);
    let monthly: Prisma.Decimal | null = null;
    if (mode === 'apply' && goal.status === 'ACTIVE' && goal.type !== 'EMERGENCY_FUND') {
      const progress = computeGoalProgress({ targetAmount: goal.targetAmount, monthlyTarget: goal.monthlyTarget, targetDate: goal.targetDate, contributions: goal.contributions, today });
      monthly = goalPace({ remaining: progress.remaining, monthlyTarget: goal.monthlyTarget ? money(goal.monthlyTarget) : null, requiredMonthly: progress.requiredMonthly });
      if (monthly.lessThanOrEqualTo(0)) monthly = null;
    }

    const plans = await this.prisma.budgetPlan.findMany({
      where: { userId, OR: [{ year: { gt: current.year } }, { year: current.year, month: { gte: current.month } }] },
      include: { versions: { where: { status: { in: ['DRAFT', 'APPROVED'] } }, include: versionInclude } },
      orderBy: [{ year: 'asc' }, { month: 'asc' }],
    });
    const updates: BudgetGoalUpdate[] = [];
    for (const plan of plans) {
      const draft = plan.versions.find((v) => v.status === 'DRAFT');
      const approved = plan.versions.find((v) => v.id === plan.approvedVersionId);
      const version = draft ?? approved;
      if (!version) continue;
      const { allocations, outcome } = syncGoalAllocation(
        version.allocations.map((a) => this.toSyncAllocation(a)),
        money(version.totalIncome),
        { goalId, goalName: goal.name, monthly, goalCategoryId: systemCategoryId('goal_savings'), flexibleCategoryId: systemCategoryId('other') },
        (d) => formatAmount(d, currency),
      );
      const label = monthLabel({ year: plan.year, month: plan.month });
      const update: BudgetGoalUpdate = {
        planId: plan.id,
        year: plan.year,
        month: plan.month,
        label,
        target: draft ? 'draft' : 'approved',
        outcome: outcome.kind,
        amount: 'amount' in outcome ? toMoneyString(outcome.amount) : null,
        requested: 'requested' in outcome ? toMoneyString(outcome.requested) : null,
      };
      if (outcome.kind === 'unchanged') continue;
      updates.push(update);
      if (outcome.kind === 'no_room') continue;

      const note = this.goalChangeNote(goal.name, outcome, currency);
      await this.prisma.$transaction(async (tx) => {
        if (draft) {
          await tx.budgetAllocation.deleteMany({ where: { versionId: draft.id } });
          await tx.budgetAllocation.createMany({ data: allocations.map((a) => this.fromSyncAllocation(draft.id, a)) });
          await this.refreshTotals(tx, draft.id);
        } else {
          const next = await tx.budgetPlanVersion.create({
            data: {
              budgetPlanId: plan.id,
              versionNumber: Math.max(...plan.versions.map((v) => v.versionNumber), 0) + 1,
              basedOnVersion: approved!.versionNumber,
              status: 'APPROVED',
              approvedAt: new Date(),
              totalIncome: approved!.totalIncome,
              totalAllocated: approved!.totalAllocated,
              unallocated: approved!.unallocated,
              engineVersion: approved!.engineVersion,
              engineInputs: approved!.engineInputs as Prisma.InputJsonValue,
              warnings: approved!.warnings as Prisma.InputJsonValue,
              note,
            },
          });
          await tx.budgetAllocation.createMany({ data: allocations.map((a) => this.fromSyncAllocation(next.id, a)) });
          await this.refreshTotals(tx, next.id);
          await tx.budgetPlanVersion.update({ where: { id: approved!.id }, data: { status: 'SUPERSEDED' } });
          await tx.budgetPlan.update({ where: { id: plan.id }, data: { approvedVersionId: next.id } });
        }
        await this.audit.log('budget.goal_synced', userId, { type: 'BudgetPlan', id: plan.id }, { goalId, outcome: outcome.kind }, tx);
      });
    }
    return updates;
  }

  private goalChangeNote(name: string, outcome: GoalSyncOutcome, currency: string): string {
    const f = (d: Prisma.Decimal) => formatAmount(d, currency);
    switch (outcome.kind) {
      case 'added':
      case 'increased':
        return `${outcome.kind === 'added' ? 'Added' : 'Raised'} goal “${name}” to ${f(outcome.amount)}/month, from ${outcome.fundedFrom.join(' and ')}.`;
      case 'decreased':
        return `Lowered goal “${name}” to ${f(outcome.amount)}/month; ${f(outcome.freed)} moved to flexible spending.`;
      case 'removed':
        return `Removed goal “${name}”; ${f(outcome.freed)} moved to flexible spending.`;
      default:
        return '';
    }
  }

  private toSyncAllocation(a: AllocationWithCategory): SyncAllocation {
    return {
      id: a.id,
      categoryId: a.categoryId,
      categorySlug: a.category.slug,
      savingsGoalId: a.savingsGoalId,
      label: a.label,
      kind: a.kind,
      amount: money(a.amount),
      suggestedAmount: a.suggestedAmount ? money(a.suggestedAmount) : null,
      isMandatory: a.isMandatory,
      isSelected: a.isSelected,
      exclusionReason: a.exclusionReason,
      source: a.source,
      explanation: a.explanation,
      sortOrder: a.sortOrder,
    };
  }

  private fromSyncAllocation(versionId: string, a: SyncAllocation): Prisma.BudgetAllocationCreateManyInput {
    return {
      versionId,
      categoryId: a.categoryId,
      savingsGoalId: a.savingsGoalId,
      label: a.label,
      kind: a.kind,
      amount: a.amount,
      suggestedAmount: a.suggestedAmount,
      isMandatory: a.isMandatory,
      isSelected: a.isSelected,
      exclusionReason: a.exclusionReason,
      source: a.source,
      explanation: a.explanation,
      sortOrder: a.sortOrder,
    };
  }

  // ───────────────────────── engine wiring ─────────────────────────

  async runEngine(userId: string, year: number, month: number, totalIncome: Prisma.Decimal) {
    const [commitments, profile, goals, pref, history] = await Promise.all([
      this.commitments.activeForMonth(userId, year, month),
      this.prisma.userProfile.findUnique({ where: { userId } }),
      this.prisma.savingsGoal.findMany({ where: { userId, status: 'ACTIVE' }, include: { contributions: true } }),
      this.prisma.userPreference.findUnique({ where: { userId } }),
      this.essentialSpendingHistory(userId, year, month),
    ]);
    const today = todayInZone(pref?.timezone);
    const goalStates = goals.map((g) => ({
      goal: g,
      progress: computeGoalProgress({
        targetAmount: g.targetAmount,
        monthlyTarget: g.monthlyTarget,
        targetDate: g.targetDate,
        contributions: g.contributions,
        today,
      }),
    }));
    const emergencyGoals = goalStates.filter((s) => s.goal.type === 'EMERGENCY_FUND');
    const engineInput: EngineInput = {
      totalIncome,
      currency: pref?.currency ?? 'INR',
      history,
      commitments: commitments.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        kind: c.kind,
        categorySlug: c.category.slug,
        categoryId: c.categoryId,
        categoryName: c.category.name,
        monthlyAmount: monthlyEquivalent(c.amount, c.frequency),
      })),
      profile: {
        livingSituation: profile?.livingSituation,
        salaryStability: profile?.salaryStability,
        employmentStatus: profile?.employmentStatus,
        foodSpending: profile?.foodSpending,
        eatsOutOften: profile?.eatsOutOften,
        entertainment: profile?.entertainment,
        shopping: profile?.shopping,
        transportMode: profile?.transportMode,
      },
      goals: goalStates.map(({ goal, progress }) => ({
        id: goal.id,
        name: goal.name,
        type: goal.type,
        priority: goal.priority,
        remaining: progress.remaining,
        monthlyTarget: goal.monthlyTarget ? money(goal.monthlyTarget) : null,
        requiredMonthly: progress.requiredMonthly,
      })),
      emergencyFund: {
        goalId: emergencyGoals[0]?.goal.id ?? null,
        saved: sum(emergencyGoals.map((s) => s.progress.saved)),
        goalRemaining: emergencyGoals.length ? sum(emergencyGoals.map((s) => s.progress.remaining)) : null,
      },
    };
    return { engineInput, result: generateBudget(engineInput) };
  }

  /** Average monthly spending per essential category over the 3 months before this one (months with any spending only). */
  private async essentialSpendingHistory(userId: string, year: number, month: number): Promise<EngineInput['history']> {
    const slugs: EssentialSlug[] = ['food', 'transport', 'utilities', 'mobile_internet'];
    const ids = new Map(slugs.map((slug) => [systemCategoryId(slug), slug]));
    const ym = { year, month };
    const rows = await this.prisma.transaction.groupBy({
      by: ['categoryId', 'year', 'month'],
      where: { userId, type: 'EXPENSE', deletedAt: null, categoryId: { in: [...ids.keys()] }, ...monthRangeWhere(addMonths(ym, -3), addMonths(ym, -1)) },
      _sum: { amount: true },
    });
    const history: NonNullable<EngineInput['history']> = {};
    for (const slug of slugs) {
      const months = rows.filter((r) => ids.get(r.categoryId) === slug && r._sum.amount && money(r._sum.amount).greaterThan(0));
      if (!months.length) continue;
      const total = sum(months.map((r) => money(r._sum.amount!)));
      history[slug] = { average: total.dividedBy(months.length) as Decimal, months: months.length };
    }
    return history;
  }

  private toSuggestions(result: EngineResult): StoredSuggestion[] {
    return result.allocations.map((a, index) => ({
      // Commitments may use a custom category; engine-made rows map to system categories.
      categoryId: a.categoryId ?? systemCategoryId(a.categorySlug),
      label: a.label,
      kind: a.kind,
      amount: a.amount.toFixed(2),
      isMandatory: a.isMandatory,
      source: a.source,
      explanation: a.explanation,
      savingsGoalId: a.savingsGoalId ?? null,
      sortOrder: index,
    }));
  }

  private versionEngineData(result: EngineResult, input: EngineInput, suggestions: StoredSuggestion[]) {
    return {
      status: 'DRAFT' as const,
      totalIncome: result.totalIncome,
      totalAllocated: result.totalAllocated,
      unallocated: result.unallocated,
      engineVersion: result.engineVersion,
      engineInputs: JSON.parse(
        JSON.stringify({ input, status: result.status, metrics: result.metrics, suggestions }),
      ) as Prisma.InputJsonValue,
      warnings: JSON.parse(JSON.stringify(result.warnings)) as Prisma.InputJsonValue,
    };
  }

  private async createAllocations(tx: Prisma.TransactionClient, versionId: string, suggestions: StoredSuggestion[]) {
    if (!suggestions.length) return;
    await tx.budgetAllocation.createMany({
      data: suggestions.map((s) => ({
        versionId,
        categoryId: s.categoryId,
        savingsGoalId: s.savingsGoalId,
        label: s.label,
        kind: s.kind,
        suggestedAmount: s.amount,
        amount: s.amount,
        isMandatory: s.isMandatory,
        isSelected: true,
        source: s.source,
        explanation: s.explanation,
        sortOrder: s.sortOrder,
      })),
    });
  }

  private async refreshTotals(tx: Prisma.TransactionClient, versionId: string) {
    const version = await tx.budgetPlanVersion.findUniqueOrThrow({ where: { id: versionId }, include: { allocations: true } });
    const total = sum(version.allocations.filter((a) => a.isSelected).map((a) => a.amount));
    await tx.budgetPlanVersion.update({
      where: { id: versionId },
      data: { totalAllocated: total, unallocated: money(version.totalIncome).minus(total) },
    });
  }

  private async requireDraft(userId: string, planId: string): Promise<VersionFull> {
    const plan = assertFound(await this.prisma.budgetPlan.findFirst({ where: { id: planId, userId } }), 'Budget');
    const draft = await this.prisma.budgetPlanVersion.findFirst({
      where: { budgetPlanId: plan.id, status: 'DRAFT' },
      include: versionInclude,
    });
    if (!draft) {
      throw new ConflictException(
        plan.approvedVersionId
          ? 'This budget is approved and cannot be edited directly. Create a revision to make changes.'
          : 'There is no draft to edit. Generate a budget first.',
      );
    }
    return draft;
  }

  private async currentEditableOrApproved(userId: string, planId: string): Promise<VersionFull> {
    const plan = assertFound(await this.prisma.budgetPlan.findFirst({ where: { id: planId, userId } }), 'Budget');
    const version =
      (await this.prisma.budgetPlanVersion.findFirst({ where: { budgetPlanId: plan.id, status: 'DRAFT' }, include: versionInclude })) ??
      (plan.approvedVersionId
        ? await this.prisma.budgetPlanVersion.findUnique({ where: { id: plan.approvedVersionId }, include: versionInclude })
        : null);
    if (!version) throw new NotFoundException('Budget version not found');
    return version;
  }

  private async assertCategoriesAndGoals(userId: string, allocations: AllocationInputDto[]) {
    const categoryIds = [...new Set(allocations.map((a) => a.categoryId))];
    for (const id of categoryIds) {
      const category = await this.categories.getUsable(userId, id);
      for (const a of allocations.filter((x) => x.categoryId === id)) {
        if (a.kind !== category.kind) {
          throw new BadRequestException(`"${a.label}" must use a ${a.kind.toLowerCase()} category`);
        }
      }
    }
    const goalIds = [...new Set(allocations.map((a) => a.savingsGoalId).filter((g): g is string => Boolean(g)))];
    if (goalIds.length) {
      const owned = await this.prisma.savingsGoal.count({ where: { id: { in: goalIds }, userId } });
      if (owned !== goalIds.length) throw new NotFoundException('Goal not found');
    }
  }

  private forValidation(a: AllocationInputDto, existing: Map<string, BudgetAllocation>, index: number): AllocationForValidation {
    const prior = a.id ? existing.get(a.id) : undefined;
    return {
      key: a.id ?? `new-${index}`,
      label: a.label,
      kind: a.kind,
      amount: a.amount,
      suggestedAmount: prior?.suggestedAmount ?? undefined,
      isMandatory: prior?.isMandatory ?? false,
      isSelected: a.isSelected,
      exclusionReason: a.exclusionReason,
      source: prior?.source ?? 'USER',
    };
  }

  private storedForValidation(a: BudgetAllocation): AllocationForValidation {
    return {
      key: a.id,
      label: a.label,
      kind: a.kind,
      amount: a.amount,
      suggestedAmount: a.suggestedAmount ?? undefined,
      isMandatory: a.isMandatory,
      isSelected: a.isSelected,
      exclusionReason: a.exclusionReason,
      source: a.source,
    };
  }

  // ───────────────────────── views ─────────────────────────

  private planView(plan: BudgetPlan & { versions: VersionFull[] }) {
    const visible = plan.versions.filter((v) => v.status !== 'DISCARDED');
    const approved = visible.find((v) => v.id === plan.approvedVersionId) ?? null;
    const draft = visible.find((v) => v.status === 'DRAFT') ?? null;
    return {
      id: plan.id,
      year: plan.year,
      month: plan.month,
      label: monthLabel(plan),
      currency: plan.currency,
      status: plan.status,
      approvedVersion: approved ? this.versionView(approved) : null,
      draftVersion: draft ? this.versionView(draft) : null,
      versions: visible
        .map((v) => ({
          id: v.id,
          versionNumber: v.versionNumber,
          status: v.status,
          basedOnVersion: v.basedOnVersion,
          totalIncome: toMoneyString(v.totalIncome),
          totalAllocated: toMoneyString(v.totalAllocated),
          unallocated: toMoneyString(v.unallocated),
          note: v.note,
          approvedAt: v.approvedAt,
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
        }))
        .reverse(),
    };
  }

  versionView(v: VersionFull) {
    const engine = v.engineInputs as { status?: string; metrics?: Record<string, unknown> };
    return {
      id: v.id,
      versionNumber: v.versionNumber,
      status: v.status,
      basedOnVersion: v.basedOnVersion,
      totalIncome: toMoneyString(v.totalIncome),
      totalAllocated: toMoneyString(v.totalAllocated),
      unallocated: toMoneyString(v.unallocated),
      engineVersion: v.engineVersion,
      engineStatus: engine.status ?? null,
      engineMetrics: engine.metrics ?? null,
      warnings: v.warnings,
      note: v.note,
      approvedAt: v.approvedAt,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
      summary: summariseAllocations(v.totalIncome, v.allocations.map((a) => this.storedForValidation(a))),
      allocations: v.allocations.map((a) => ({
        id: a.id,
        label: a.label,
        kind: a.kind,
        amount: toMoneyString(a.amount),
        suggestedAmount: a.suggestedAmount ? toMoneyString(a.suggestedAmount) : null,
        isMandatory: a.isMandatory,
        isSelected: a.isSelected,
        exclusionReason: a.exclusionReason,
        source: a.source,
        explanation: a.explanation,
        savingsGoalId: a.savingsGoalId,
        category: {
          id: a.category.id,
          slug: a.category.slug,
          name: a.category.name,
          icon: a.category.icon,
          color: a.category.color,
          kind: a.category.kind,
        },
      })),
    };
  }
}
