import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IncomeSourceType, SalaryAmountBasis } from '@prisma/client';
import { IsDateOnly, IsMoney, IsMonth, IsYear } from '../../../common/validation/money.validators';

export class IncomeSourceDto {
  @IsEnum(IncomeSourceType)
  type: IncomeSourceType;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @IsMoney()
  amount: string;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;
}

/**
 * Either take-home salary is entered directly (amountBasis = TAKE_HOME), or gross salary plus
 * total monthly deductions (PF, TDS, professional tax) from which take-home is derived on the server.
 */
export class CreateSalaryDto {
  @IsYear()
  year: number;

  @IsMonth()
  month: number;

  @IsEnum(SalaryAmountBasis)
  amountBasis: SalaryAmountBasis = 'TAKE_HOME';

  @IsOptional()
  @IsMoney({ allowZero: true })
  takeHomeAmount?: string;

  @IsOptional()
  @IsMoney({ allowZero: true })
  grossAmount?: string;

  @IsOptional()
  @IsMoney({ allowZero: true })
  deductions?: string;

  @IsOptional()
  @IsDateOnly()
  payDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => IncomeSourceDto)
  @ArrayMaxSize(20)
  incomeSources?: IncomeSourceDto[];
}

export class UpdateSalaryDto {
  @IsOptional()
  @IsEnum(SalaryAmountBasis)
  amountBasis?: SalaryAmountBasis;

  @IsOptional()
  @IsMoney({ allowZero: true })
  takeHomeAmount?: string;

  @IsOptional()
  @IsMoney({ allowZero: true })
  grossAmount?: string;

  @IsOptional()
  @IsMoney({ allowZero: true })
  deductions?: string;

  @IsOptional()
  @IsDateOnly()
  payDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  /** When provided, replaces the month's additional income entries. */
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => IncomeSourceDto)
  @ArrayMaxSize(20)
  incomeSources?: IncomeSourceDto[];
}

export class SalaryListQuery {
  @IsOptional()
  @IsYear()
  year?: number;
}

export class SalarySummaryQuery {
  @IsYear()
  year: number;

  @IsOptional()
  @IsEnum({ CALENDAR: 'CALENDAR', INDIAN_FY: 'INDIAN_FY' })
  basis?: 'CALENDAR' | 'INDIAN_FY';
}
