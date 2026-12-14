import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CommitmentKind, CommitmentType, Frequency } from '@prisma/client';
import { IsDateOnly, IsMoney } from '../../../common/validation/money.validators';

export class CreateCommitmentDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @IsEnum(CommitmentType)
  type: CommitmentType;

  @IsOptional()
  @IsEnum(CommitmentKind)
  kind?: CommitmentKind;

  /** Defaults to the system category for the commitment type. */
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsMoney()
  amount: string;

  @IsOptional()
  @IsEnum(Frequency)
  frequency?: Frequency;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay?: number;

  @IsOptional()
  @IsDateOnly()
  startDate?: string;

  @IsOptional()
  @IsDateOnly()
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class UpdateCommitmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsEnum(CommitmentType)
  type?: CommitmentType;

  @IsOptional()
  @IsEnum(CommitmentKind)
  kind?: CommitmentKind;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsMoney()
  amount?: string;

  @IsOptional()
  @IsEnum(Frequency)
  frequency?: Frequency;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay?: number | null;

  @IsOptional()
  @IsDateOnly()
  startDate?: string | null;

  @IsOptional()
  @IsDateOnly()
  endDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
