import { Body, Controller, Delete, Get, Header, HttpCode, Patch, Res } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Equals, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { UsersService } from './users.service';

class UpdateMeDto {
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(80)
  name?: string;
}

class DeleteAccountDto {
  /** Required when the account has a password; Google-only accounts confirm by having signed in recently. */
  @IsOptional()
  @IsString()
  @MaxLength(256)
  password?: string;

  @Equals('DELETE', { message: 'Type DELETE to confirm' })
  confirmation: string;
}

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.getMe(user.id);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(user.id, dto);
  }

  @Get('me/export')
  @Header('Content-Type', 'application/json; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="walletwise-data-export.json"')
  @Header('Cache-Control', 'no-store')
  export(@CurrentUser() user: AuthUser) {
    return this.users.exportData(user.id);
  }

  @Delete('me')
  @HttpCode(200)
  async delete(@CurrentUser() user: AuthUser, @Body() dto: DeleteAccountDto, @Res({ passthrough: true }) res: Response) {
    await this.users.deleteAccount(user, dto.password ?? '', res);
    return { success: true };
  }
}
