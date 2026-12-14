import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  AgeRange,
  EmploymentStatus,
  IncomeType,
  LivingSituation,
  SalaryStability,
  SpendingLevel,
  TransportMode,
  YearBasis,
} from '@prisma/client';
import { CreateCommitmentDto } from '../../commitments/dto/commitment.dto';
import { CreateSalaryDto } from '../../salary/dto/salary.dto';
import { CreateGoalDto } from '../../savings-goals/dto/goal.dto';

/** Currencies the UI can format today. Budget heuristics are relative to income, so they are currency-neutral. */
export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'] as const;

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class UpdateProfileDto {
  @IsOptional() @IsEnum(AgeRange) ageRange?: AgeRange | null;
  @IsOptional() @IsEnum(EmploymentStatus) employmentStatus?: EmploymentStatus | null;
  @IsOptional() @IsString() @trim() @MaxLength(80) occupation?: string | null;
  @IsOptional() @IsString() @trim() @MaxLength(80) city?: string | null;
  @IsOptional() @IsEnum(IncomeType) incomeType?: IncomeType | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(31) salaryPayDay?: number | null;
  @IsOptional() @IsEnum(SalaryStability) salaryStability?: SalaryStability | null;
  @IsOptional() @IsEnum(LivingSituation) livingSituation?: LivingSituation | null;
  @IsOptional() @IsEnum(SpendingLevel) foodSpending?: SpendingLevel | null;
  @IsOptional() @IsBoolean() eatsOutOften?: boolean | null;
  @IsOptional() @IsEnum(SpendingLevel) entertainment?: SpendingLevel | null;
  @IsOptional() @IsEnum(SpendingLevel) shopping?: SpendingLevel | null;
  @IsOptional() @IsEnum(TransportMode) transportMode?: TransportMode | null;
}

export class UpdatePreferencesDto {
  @IsOptional() @IsIn(SUPPORTED_CURRENCIES) currency?: string;
  @IsOptional() @IsEnum(YearBasis) yearBasis?: YearBasis;
  @IsOptional() @IsBoolean() aiEnabled?: boolean;
  @IsOptional() @IsBoolean() aiIncludeDescriptions?: boolean;
  @IsOptional() @IsBoolean() aiStoreConversations?: boolean;
  @IsOptional() @IsBoolean() notifyBudgetThreshold?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(50) @Max(100) budgetThresholdPercent?: number;
  @IsOptional() @IsBoolean() notifyOverspending?: boolean;
  @IsOptional() @IsBoolean() notifyGoalReminders?: boolean;
  @IsOptional() @IsBoolean() notifyRecurringDue?: boolean;
  @IsOptional() @IsBoolean() notifyMonthEndReview?: boolean;
  @IsOptional() @IsBoolean() notifyMissingBudget?: boolean;
  @IsOptional() @IsBoolean() emailNotifications?: boolean;
}

/** Everything gathered by the onboarding wizard; every section except name is optional. */
export class OnboardingDto {
  @IsOptional() @IsString() @trim() @MinLength(2) @MaxLength(80) name?: string;

  @IsOptional() @IsIn(SUPPORTED_CURRENCIES) currency?: string;

  @IsOptional() @ValidateNested() @Type(() => UpdateProfileDto) profile?: UpdateProfileDto;

  @IsOptional() @ValidateNested() @Type(() => CreateSalaryDto) salary?: CreateSalaryDto;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateCommitmentDto)
  @ArrayMaxSize(40)
  commitments?: CreateCommitmentDto[];

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateGoalDto)
  @ArrayMaxSize(20)
  goals?: CreateGoalDto[];
}
