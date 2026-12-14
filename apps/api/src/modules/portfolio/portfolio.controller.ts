import { BadRequestException, Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { PortfolioService } from './portfolio.service';

class AnnualQuery {
  @IsOptional()
  @IsIn(['CALENDAR', 'INDIAN_FY'])
  basis?: 'CALENDAR' | 'INDIAN_FY';
}

function assertPeriod(year: number, month?: number) {
  if (year < 2000 || year > 2100 || (month !== undefined && (month < 1 || month > 12))) {
    throw new BadRequestException('Invalid year or month');
  }
}

@Controller('portfolio')
export class PortfolioController {
  constructor(private readonly portfolio: PortfolioService) {}

  @Get(':year/:month')
  month(
    @CurrentUser() user: AuthUser,
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
  ) {
    assertPeriod(year, month);
    return this.portfolio.monthSnapshot(user.id, year, month);
  }

  @Get(':year')
  annual(@CurrentUser() user: AuthUser, @Param('year', ParseIntPipe) year: number, @Query() query: AnnualQuery) {
    assertPeriod(year);
    return this.portfolio.annual(user.id, year, query.basis);
  }
}
