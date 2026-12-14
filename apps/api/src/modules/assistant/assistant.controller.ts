import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { AssistantService } from './assistant.service';

class ChatDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1)
  @MaxLength(1000)
  message: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('status')
  status(@CurrentUser() user: AuthUser) {
    return this.assistant.status(user.id);
  }

  /** AI calls cost money: limit to 20 messages a minute per client. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('chat')
  @HttpCode(200)
  chat(@CurrentUser() user: AuthUser, @Body() dto: ChatDto) {
    return this.assistant.chat(user.id, dto.message, dto.conversationId);
  }

  @Get('insights')
  insights(@CurrentUser() user: AuthUser) {
    return this.assistant.insights(user.id);
  }

  @Get('conversations')
  conversations(@CurrentUser() user: AuthUser) {
    return this.assistant.listConversations(user.id);
  }

  @Get('conversations/:id')
  conversation(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assistant.getConversation(user.id, id);
  }

  @Delete('conversations/:id')
  async deleteConversation(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.assistant.deleteConversation(user.id, id);
    return { success: true };
  }

  @Delete('conversations')
  async deleteAll(@CurrentUser() user: AuthUser) {
    return { deleted: await this.assistant.deleteAllConversations(user.id) };
  }
}
