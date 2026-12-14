import { Type } from 'class-transformer';
import { ArrayMaxSize, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsMoney, IsMonth, IsYear } from '../../common/validation/money.validators';

const SIGNED_MONEY = /^-?\d{1,12}(\.\d{1,2})?$/;
const signed = () => Matches(SIGNED_MONEY, { message: '$property must be an amount (may be negative)' });

export class CategoryChangeDto {
  @IsUUID()
  categoryId: string;

  @Type(() => String)
  @signed()
  change: string;
}

export class PurchaseDto {
  @IsMoney()
  amount: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string;
}

export class BudgetSimulationDto {
  @IsOptional() @IsYear() year?: number;
  @IsOptional() @IsMonth() month?: number;

  @IsOptional() @Type(() => String) @signed() salaryChange?: string;

  /** Shortcut for a change to the Rent / Hostel category. */
  @IsOptional() @Type(() => String) @signed() rentChange?: string;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CategoryChangeDto)
  @ArrayMaxSize(20)
  categoryChanges?: CategoryChangeDto[];

  @IsOptional() @IsMoney({ allowZero: true }) extraMonthlySavings?: string;

  @IsOptional() @ValidateNested() @Type(() => PurchaseDto) oneTimePurchase?: PurchaseDto;

  @IsOptional() @IsUUID() focusGoalId?: string;
}

export class SavingsSimulationDto {
  @IsMoney()
  monthlyAmount: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(480)
  months: number;

  @IsOptional() @IsMoney({ allowZero: true }) startingAmount?: string;

  /** Optional illustrative rate (0–15% a year). Never presented as a guarantee. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(15) annualReturnPercent?: number;

  @IsOptional() @IsUUID() goalId?: string;
}
