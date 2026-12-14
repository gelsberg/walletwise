import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateCategoryDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(40)
  name: string;

  @IsIn(['EXPENSE', 'SAVINGS', 'INVESTMENT'])
  kind: 'EXPENSE' | 'SAVINGS' | 'INVESTMENT' = 'EXPENSE';

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  icon?: string;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  color?: string;

  @IsOptional()
  @IsBoolean()
  isEssential?: boolean;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  icon?: string;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  color?: string;

  @IsOptional()
  @IsBoolean()
  isEssential?: boolean;
}
