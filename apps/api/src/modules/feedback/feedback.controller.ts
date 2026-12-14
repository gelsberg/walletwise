import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CreateFeedbackDto } from './feedback.dto';
import { FeedbackService } from './feedback.service';

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get('prompt')
  prompt(@CurrentUser() user: AuthUser) {
    return this.feedback.promptStatus(user.id);
  }

  @Post('prompt/dismiss')
  @HttpCode(200)
  async dismiss(@CurrentUser() user: AuthUser) {
    await this.feedback.dismissPrompt(user.id);
    return { success: true };
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFeedbackDto) {
    return this.feedback.create(user.id, dto);
  }
}
