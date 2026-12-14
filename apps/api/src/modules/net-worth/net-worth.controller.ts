import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Idempotent } from '../../common/idempotency/idempotency';
import type { AuthUser } from '../../common/types';
import { CreateNetWorthItemDto, UpdateNetWorthItemDto } from './net-worth.dto';
import { NetWorthService } from './net-worth.service';

@Controller('net-worth')
export class NetWorthController {
  constructor(private readonly netWorth: NetWorthService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser) {
    return this.netWorth.overview(user.id);
  }

  @Post('items')
  @Idempotent()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateNetWorthItemDto) {
    return this.netWorth.create(user.id, dto);
  }

  @Patch('items/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNetWorthItemDto) {
    return this.netWorth.update(user.id, id, dto);
  }

  @Delete('items/:id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.netWorth.remove(user.id, id);
    return { success: true };
  }
}
