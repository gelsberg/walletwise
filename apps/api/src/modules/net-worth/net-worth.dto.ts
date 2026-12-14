import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { NetWorthCategory, NetWorthKind } from '@prisma/client';
import { IsDateOnly, IsMoney } from '../../common/validation/money.validators';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateNetWorthItemDto {
  @IsEnum(NetWorthKind)
  kind: NetWorthKind;

  @IsEnum(NetWorthCategory)
  category: NetWorthCategory;

  @IsString()
  @trim()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  /** What it's worth today (asset) or what's still owed (liability). Zero is allowed, e.g. a paid-off card. */
  @IsMoney({ allowZero: true })
  value: string;

  /** Date the value applies to; defaults to today. */
  @IsOptional()
  @IsDateOnly()
  valuedOn?: string;

  @IsOptional()
  @IsString()
  @trim()
  @MaxLength(200)
  note?: string;
}

export class UpdateNetWorthItemDto {
  @IsOptional()
  @IsEnum(NetWorthCategory)
  category?: NetWorthCategory;

  @IsOptional()
  @IsString()
  @trim()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsMoney({ allowZero: true })
  value?: string;

  @IsOptional()
  @IsDateOnly()
  valuedOn?: string;

  @IsOptional()
  @IsString()
  @trim()
  @MaxLength(200)
  note?: string;
}
