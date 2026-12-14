import { FeedbackArea } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateFeedbackDto {
  @IsOptional()
  @IsEnum(FeedbackArea)
  area?: FeedbackArea;

  @IsString()
  @Transform(trim)
  @MinLength(3, { message: 'Tell us a little more (at least 3 characters)' })
  @MaxLength(2000)
  message: string;

  /** In-app path only (e.g. "/budget"); never a full URL. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^\/[\w\-/]*$/, { message: 'page must be an app path' })
  page?: string;
}
