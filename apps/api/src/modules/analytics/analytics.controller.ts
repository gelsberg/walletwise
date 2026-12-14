import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { DashboardQuery, PeriodQuery, YearlyQuery } from './analytics.dto';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: AuthUser, @Query() q: DashboardQuery) {
    return this.analytics.dashboard(user.id, q.year, q.month);
  }

  @Get('monthly')
  monthly(@CurrentUser() user: AuthUser, @Query() q: PeriodQuery) {
    return this.analytics.summary(user.id, q);
  }

  @Get('yearly')
  yearly(@CurrentUser() user: AuthUser, @Query() q: YearlyQuery) {
    return this.analytics.yearly(user.id, q.year, q.basis);
  }

  @Get('categories')
  categories(@CurrentUser() user: AuthUser, @Query() q: PeriodQuery) {
    return this.analytics.categories(user.id, q);
  }

  @Get('trends')
  trends(@CurrentUser() user: AuthUser, @Query() q: PeriodQuery) {
    return this.analytics.trends(user.id, q);
  }
}
