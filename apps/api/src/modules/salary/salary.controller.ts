import { Body, Controller, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CreateSalaryDto, SalaryListQuery, SalarySummaryQuery, UpdateSalaryDto } from './dto/salary.dto';
import { SalaryService } from './salary.service';
import { Idempotent } from '../../common/idempotency/idempotency';

@Controller('salary')
export class SalaryController {
  constructor(private readonly salary: SalaryService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: SalaryListQuery) {
    return this.salary.list(user.id, query.year);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() query: SalarySummaryQuery) {
    return this.salary.summary(user.id, query.year, query.basis);
  }

  @Get('month/:year/:month')
  async forMonth(
    @CurrentUser() user: AuthUser,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
  ) {
    return { record: await this.salary.findForMonth(user.id, year, month) };
  }

  @Get('defaults/:year/:month')
  async defaults(
    @CurrentUser() user: AuthUser,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
  ) {
    return { defaults: await this.salary.defaultsFor(user.id, year, month) };
  }

  @Post()
  @Idempotent()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateSalaryDto) {
    return this.salary.create(user.id, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.salary.get(user.id, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSalaryDto) {
    return this.salary.update(user.id, id, dto);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.salary.remove(user.id, id);
    return { success: true };
  }
}
