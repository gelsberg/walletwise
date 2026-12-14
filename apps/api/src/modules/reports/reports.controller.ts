import { BadRequestException, Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { IsMonth, IsYear } from '../../common/validation/money.validators';
import { ReportsService } from './reports.service';

class MonthlyReportQuery {
  @IsYear() year: number;
  @IsMonth() month: number;
}

class YearlyReportQuery {
  @IsYear() year: number;
  @IsOptional() @IsIn(['CALENDAR', 'INDIAN_FY']) basis?: 'CALENDAR' | 'INDIAN_FY';
}

class ExportQuery {
  @IsIn(['monthly', 'yearly', 'transactions']) type: 'monthly' | 'yearly' | 'transactions';
  @IsIn(['csv', 'pdf']) format: 'csv' | 'pdf';
  @IsYear() year: number;
  @IsOptional() @IsMonth() month?: number;
  @IsOptional() @IsIn(['CALENDAR', 'INDIAN_FY']) basis?: 'CALENDAR' | 'INDIAN_FY';
}

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('monthly')
  monthly(@CurrentUser() user: AuthUser, @Query() q: MonthlyReportQuery) {
    return this.reports.monthly(user.id, q.year, q.month);
  }

  @Get('yearly')
  yearly(@CurrentUser() user: AuthUser, @Query() q: YearlyReportQuery) {
    return this.reports.yearly(user.id, q.year, q.basis ?? 'CALENDAR');
  }

  @Get('export')
  async export(@CurrentUser() user: AuthUser, @Query() q: ExportQuery, @Res({ passthrough: true }) res: Response) {
    const basis = q.basis ?? 'CALENDAR';
    const period = q.type === 'yearly' ? `${q.year}${basis === 'INDIAN_FY' ? '-fy' : ''}` : `${q.year}-${String(q.month ?? 0).padStart(2, '0')}`;
    res.setHeader('Cache-Control', 'no-store');
    if (q.type === 'monthly' && !q.month) throw new BadRequestException('month is required for a monthly report');

    if (q.format === 'csv') {
      let csv: string;
      if (q.type === 'monthly') csv = await this.reports.exportMonthlyCsv(user.id, q.year, q.month!);
      else if (q.type === 'yearly') csv = await this.reports.exportYearlyCsv(user.id, q.year, basis);
      else csv = await this.reports.exportTransactionsCsv(user.id, q.year, q.month);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="walletwise-${q.type}-${q.type === 'transactions' && !q.month ? q.year : period}.csv"`);
      return csv;
    }
    if (q.type === 'transactions') throw new BadRequestException('Transactions can be exported as CSV only');
    const pdf =
      q.type === 'monthly'
        ? await this.reports.exportMonthlyPdf(user.id, q.year, q.month!)
        : await this.reports.exportYearlyPdf(user.id, q.year, basis);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="walletwise-${q.type}-${period}.pdf"`);
    return new StreamableFile(pdf);
  }
}
