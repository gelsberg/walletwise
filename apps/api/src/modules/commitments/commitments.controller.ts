import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CommitmentsService } from './commitments.service';
import { CreateCommitmentDto, UpdateCommitmentDto } from './dto/commitment.dto';
import { Idempotent } from '../../common/idempotency/idempotency';

class ListCommitmentsQuery {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeArchived?: boolean;
}

@Controller('commitments')
export class CommitmentsController {
  constructor(private readonly commitments: CommitmentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListCommitmentsQuery) {
    return this.commitments.list(user.id, query.includeArchived);
  }

  @Post()
  @Idempotent()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCommitmentDto) {
    return this.commitments.create(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCommitmentDto) {
    return this.commitments.update(user.id, id, dto);
  }

  @Delete(':id')
  async archive(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.commitments.archive(user.id, id);
    return { success: true };
  }
}
