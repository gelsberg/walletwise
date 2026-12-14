import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CreateContributionDto, CreateGoalDto, ListGoalsQuery, UpdateGoalDto } from './dto/goal.dto';
import { BudgetService } from '../budget/budget.service';
import { SavingsGoalsService } from './savings-goals.service';
import { Idempotent } from '../../common/idempotency/idempotency';

@Controller('goals')
export class SavingsGoalsController {
  constructor(
    private readonly goals: SavingsGoalsService,
    private readonly budgets: BudgetService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListGoalsQuery) {
    return this.goals.list(user.id, query.status);
  }

  @Post()
  @Idempotent()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateGoalDto) {
    const goal = await this.goals.create(user.id, dto);
    const budgetUpdates = dto.addToBudget === false ? [] : await this.budgets.syncGoal(user.id, goal.id);
    return { ...goal, budgetUpdates };
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.goals.get(user.id, id);
  }

  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGoalDto) {
    const goal = await this.goals.update(user.id, id, dto);
    // Only changes that affect how much the goal needs each month touch the budget.
    const affectsBudget = ['targetAmount', 'monthlyTarget', 'targetDate', 'status'].some((k) => k in dto);
    const budgetUpdates = affectsBudget ? await this.budgets.syncGoal(user.id, id) : [];
    return { ...goal, budgetUpdates };
  }

  @Post(':id/complete')
  async complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const goal = await this.goals.complete(user.id, id);
    return { ...goal, budgetUpdates: await this.budgets.syncGoal(user.id, id, 'remove') };
  }

  /** Permanently deletes the goal and its contributions. Plain DELETE /goals/:id archives instead. */
  @Delete(':id/permanent')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    // Take it out of budgets first: deleting the goal unlinks its allocations.
    const budgetUpdates = await this.budgets.syncGoal(user.id, id, 'remove');
    return { ...(await this.goals.remove(user.id, id)), budgetUpdates };
  }

  @Delete(':id')
  async archive(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const goal = await this.goals.archive(user.id, id);
    return { ...goal, budgetUpdates: await this.budgets.syncGoal(user.id, id, 'remove') };
  }

  @Post(':id/contributions')
  @Idempotent()
  contribute(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateContributionDto) {
    return this.goals.addContribution(user.id, id, dto);
  }

  @Delete(':id/contributions/:contributionId')
  removeContribution(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contributionId', ParseUUIDPipe) contributionId: string,
  ) {
    return this.goals.removeContribution(user.id, id, contributionId);
  }
}
