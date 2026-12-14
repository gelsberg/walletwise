import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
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

/** Every ISO 4217 currency the runtime can format. Budget heuristics are relative to income, so they are currency-neutral. */
export const SUPPORTED_CURRENCIES: readonly string[] = Intl.supportedValuesOf('currency');

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class UpdateProfileDto {
  /** Prefer dateOfBirth: when it is sent, ageRange is derived from it and this field is ignored. */
  @IsOptional() @IsEnum(AgeRange) ageRange?: AgeRange | null;
  /** YYYY-MM-DD. */
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dateOfBirth must be YYYY-MM-DD' }) dateOfBirth?: string | null;
  @IsOptional() @IsEnum(EmploymentStatus) employmentStatus?: EmploymentStatus | null;
  @IsOptional() @IsString() @trim() @MaxLength(80) occupation?: string | null;
  /** ISO 3166-1 alpha-2. */
  @IsOptional() @IsString() @Matches(/^[A-Z]{2}$/, { message: 'country must be a 2-letter ISO code' }) country?: string;
  /** Subdivision code within the country; the server stores its display name in `state`. */
  @IsOptional() @IsString() @Matches(/^[A-Z0-9]{1,10}$/, { message: 'stateCode is not valid' }) stateCode?: string | null;
  @IsOptional() @IsString() @trim() @MaxLength(80) city?: string | null;
  /** International format, e.g. +91 98765 43210; stored as E.164. */
  @IsOptional() @IsString() @MaxLength(24) phone?: string | null;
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

/** Cards the dashboard can show, in their default order. The month summary always shows first. */
export const DASHBOARD_WIDGETS = ['insights', 'upcoming', 'categories', 'goals', 'cashflow', 'netWorth', 'recent'] as const;

export class UpdatePreferencesDto {
  @IsOptional() @IsIn(SUPPORTED_CURRENCIES) currency?: string;
  @IsOptional() @IsEnum(YearBasis) yearBasis?: YearBasis;
  @IsOptional() @IsBoolean() aiEnabled?: boolean;
  @IsOptional() @IsBoolean() aiIncludeDescriptions?: boolean;
  @IsOptional() @IsBoolean() aiStoreConversations?: boolean;
  @IsOptional() @IsBoolean() notifyBudgetThreshold?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(50) @Max(100) budgetThresholdPercent?: number;
  /** Alert when a category reaches each of these percentages (50–99); over-budget (100%) is notifyOverspending. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @IsInt({ each: true }) @Min(50, { each: true }) @Max(99, { each: true }) budgetAlertLevels?: number[];
  @IsOptional() @IsBoolean() notifyOverspending?: boolean;
  @IsOptional() @IsBoolean() notifyGoalReminders?: boolean;
  @IsOptional() @IsBoolean() notifyRecurringDue?: boolean;
  @IsOptional() @IsBoolean() notifyMonthEndReview?: boolean;
  @IsOptional() @IsBoolean() notifyMissingBudget?: boolean;
  @IsOptional() @IsBoolean() notifyUnusualSpending?: boolean;
  @IsOptional() @IsBoolean() emailNotifications?: boolean;
  /** Dashboard cards in the user's order. Only known card ids are accepted. */
  @IsOptional() @IsArray() @ArrayMaxSize(DASHBOARD_WIDGETS.length) @IsIn(DASHBOARD_WIDGETS, { each: true }) dashboardOrder?: string[];
  /** Dashboard cards the user has hidden. */
  @IsOptional() @IsArray() @ArrayMaxSize(DASHBOARD_WIDGETS.length) @IsIn(DASHBOARD_WIDGETS, { each: true }) dashboardHidden?: string[];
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
