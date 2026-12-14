import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { InvestmentInstrument } from '@prisma/client';
import { IsDateOnly, IsMoney, IsMonth, IsYear } from '../../common/validation/money.validators';

export class CreateInvestmentDto {
  @IsEnum(InvestmentInstrument)
  instrument: InvestmentInstrument;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsMoney()
  amount: string;

  @IsDateOnly()
  date: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class UpdateInvestmentDto {
  @IsOptional()
  @IsEnum(InvestmentInstrument)
  instrument?: InvestmentInstrument;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsMoney()
  amount?: string;

  @IsOptional()
  @IsDateOnly()
  date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListInvestmentsQuery {
  @IsOptional()
  @IsYear()
  year?: number;

  @IsOptional()
  @IsMonth()
  month?: number;
}
