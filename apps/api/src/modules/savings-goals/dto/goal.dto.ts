import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ContributionType, GoalStatus, GoalType } from '@prisma/client';
import { IsDateOnly, IsMoney } from '../../../common/validation/money.validators';

export class CreateGoalDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(60)
  name: string;

  @IsEnum(GoalType)
  type: GoalType;

  @IsMoney()
  targetAmount: string;

  @IsOptional()
  @IsMoney()
  monthlyTarget?: string;

  @IsOptional()
  @IsDateOnly()
  targetDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  /** Optional amount already saved before joining Walletwise (recorded as an opening contribution). */
  @IsOptional()
  @IsMoney()
  initialSaved?: string;

  /** Add the goal to this month's (and later months') budgets right away. Defaults to true. */
  @IsOptional()
  @IsBoolean()
  addToBudget?: boolean;
}

export class UpdateGoalDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsEnum(GoalType)
  type?: GoalType;

  @IsOptional()
  @IsMoney()
  targetAmount?: string;

  @IsOptional()
  @IsMoney({ allowZero: true })
  monthlyTarget?: string | null;

  @IsOptional()
  @IsDateOnly()
  targetDate?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CreateContributionDto {
  @IsMoney()
  amount: string;

  @IsDateOnly()
  date: string;

  /** Opening balances are created only with a new goal, never through this endpoint. */
  @IsOptional()
  @IsIn(['CONTRIBUTION', 'WITHDRAWAL'])
  type?: Extract<ContributionType, 'CONTRIBUTION' | 'WITHDRAWAL'>;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListGoalsQuery {
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;
}
