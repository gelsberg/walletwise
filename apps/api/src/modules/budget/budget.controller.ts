import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { BudgetService } from './budget.service';
import { GenerateBudgetDto, ListBudgetsQuery, UpdateDraftDto } from './dto/budget.dto';

@Controller('budgets')
export class BudgetController {
  constructor(private readonly budgets: BudgetService) {}

  @Post('generate')
  @HttpCode(200)
  generate(@CurrentUser() user: AuthUser, @Body() dto: GenerateBudgetDto) {
    return this.budgets.generate(user.id, dto.year, dto.month);
  }

  /** Start the month's draft from the previous month's approved budget. */
  @Post('copy-previous')
  @HttpCode(200)
  copyPrevious(@CurrentUser() user: AuthUser, @Body() dto: GenerateBudgetDto) {
    return this.budgets.copyPrevious(user.id, dto.year, dto.month);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListBudgetsQuery) {
    return this.budgets.list(user.id, query.year);
  }

  @Get('month/:year/:month')
  async forMonth(
    @CurrentUser() user: AuthUser,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
  ) {
    return { budget: await this.budgets.findForMonth(user.id, year, month) };
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.budgets.get(user.id, id);
  }

  @Get(':id/versions/:versionId')
  version(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    return this.budgets.getVersion(user.id, id, versionId);
  }

  /** Save Draft — edits the open draft only. */
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDraftDto) {
    return this.budgets.updateDraft(user.id, id, dto);
  }

  /** Live totals/validation for unsaved edits. Never persists. */
  @Post(':id/preview')
  @HttpCode(200)
  preview(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDraftDto) {
    return this.budgets.preview(user.id, id, dto);
  }

  @Post(':id/regenerate')
  @HttpCode(200)
  regenerate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.budgets.regenerate(user.id, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.budgets.restore(user.id, id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.budgets.approve(user.id, id);
  }

  @Post(':id/revisions')
  revise(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.budgets.createRevision(user.id, id);
  }

  @Delete(':id/draft')
  async discard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { budget: await this.budgets.discardDraft(user.id, id) };
  }
}
