import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Frequency, PaymentMethod, TransactionType } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/validation/pagination.dto';
import { IsDateOnly, IsMoney, IsMonth, IsYear } from '../../../common/validation/money.validators';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateTransactionDto {
  @IsMoney()
  amount: string;

  @IsUUID()
  categoryId: string;

  @IsDateOnly()
  date: string;

  @IsString()
  @trim()
  @MinLength(1)
  @MaxLength(140)
  description: string;

  @IsOptional()
  @IsString()
  @trim()
  @MaxLength(80)
  merchant?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  /** Marks the expense as recurring and creates a reminder template for the next occurrence. */
  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsEnum(Frequency)
  recurrenceFrequency?: Frequency;
}

export class UpdateTransactionDto {
  @IsOptional()
  @IsMoney()
  amount?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsDateOnly()
  date?: string;

  @IsOptional()
  @IsString()
  @trim()
  @MinLength(1)
  @MaxLength(140)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  merchant?: string | null;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;
}

export class ListTransactionsQuery extends PaginationQueryDto {
  @IsOptional() @IsYear() year?: number;
  @IsOptional() @IsMonth() month?: number;
  @IsOptional() @IsDateOnly() from?: string;
  @IsOptional() @IsDateOnly() to?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsEnum(TransactionType) type?: TransactionType;
  @IsOptional() @IsString() @MaxLength(80) search?: string;
  @IsOptional() @IsMoney() minAmount?: string;
  @IsOptional() @IsMoney() maxAmount?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() recurringOnly?: boolean;
  @IsOptional() @IsIn(['date', 'amount', 'createdAt', 'description', 'category', 'paymentMethod']) sortBy: 'date' | 'amount' | 'createdAt' | 'description' | 'category' | 'paymentMethod' = 'date';
}

export class ImportQuery {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  dryRun?: boolean;
}

export class CreateRecurringDto {
  @IsUUID()
  categoryId: string;

  @IsString()
  @trim()
  @MinLength(1)
  @MaxLength(140)
  description: string;

  @IsMoney()
  amount: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsEnum(Frequency)
  frequency?: Frequency;

  @IsDateOnly()
  nextDueDate: string;
}

export class UpdateRecurringDto {
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(140) description?: string;
  @IsOptional() @IsMoney() amount?: string;
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsEnum(Frequency) frequency?: Frequency;
  @IsOptional() @IsDateOnly() nextDueDate?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class LogRecurringDto {
  /** Defaults to the scheduled due date. */
  @IsOptional() @IsDateOnly() date?: string;
  @IsOptional() @IsMoney() amount?: string;
}
