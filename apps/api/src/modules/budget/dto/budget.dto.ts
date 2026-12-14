import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CategoryKind } from '@prisma/client';
import { IsMoney, IsMonth, IsYear } from '../../../common/validation/money.validators';

export class GenerateBudgetDto {
  @IsYear()
  year: number;

  @IsMonth()
  month: number;
}

export class AllocationInputDto {
  /** Existing allocation id (omit for a new custom category). */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsUUID()
  categoryId: string;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1)
  @MaxLength(60)
  label: string;

  @IsEnum(CategoryKind)
  kind: CategoryKind;

  @IsMoney({ allowZero: true })
  amount: string;

  @IsBoolean()
  isSelected: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  exclusionReason?: string | null;

  @IsOptional()
  @IsUUID()
  savingsGoalId?: string | null;
}

export class UpdateDraftDto {
  @ValidateNested({ each: true })
  @Type(() => AllocationInputDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  allocations: AllocationInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ListBudgetsQuery {
  @IsOptional()
  @IsYear()
  year?: number;
}
