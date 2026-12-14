import { IsIn, IsOptional, Matches } from 'class-validator';
import { IsMonth, IsYear } from '../../common/validation/money.validators';

export const PERIOD_PRESETS = [
  'this_month',
  'previous_month',
  'last_3_months',
  'last_6_months',
  'this_year',
  'this_financial_year',
  'custom',
] as const;

export class PeriodQuery {
  @IsOptional()
  @IsIn(PERIOD_PRESETS)
  period: (typeof PERIOD_PRESETS)[number] = 'this_month';

  /** YYYY-MM, required when period=custom */
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  to?: string;
}

export class YearlyQuery {
  @IsYear()
  year: number;

  @IsOptional()
  @IsIn(['CALENDAR', 'INDIAN_FY'])
  basis?: 'CALENDAR' | 'INDIAN_FY';
}

export class DashboardQuery {
  @IsOptional()
  @IsYear()
  year?: number;

  @IsOptional()
  @IsMonth()
  month?: number;
}
