import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { OnboardingDto, UpdatePreferencesDto, UpdateProfileDto } from './dto/profile.dto';
import { ProfilesService } from './profiles.service';

@Controller()
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.profiles.getProfile(user.id);
  }

  @Patch('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.profiles.updateProfile(user.id, dto);
  }

  @Get('preferences')
  preferences(@CurrentUser() user: AuthUser) {
    return this.profiles.getPreferences(user.id);
  }

  @Patch('preferences')
  updatePreferences(@CurrentUser() user: AuthUser, @Body() dto: UpdatePreferencesDto) {
    return this.profiles.updatePreferences(user.id, dto);
  }

  @Get('onboarding')
  onboardingStatus(@CurrentUser() user: AuthUser) {
    return this.profiles.onboardingStatus(user.id);
  }

  @Post('onboarding')
  @HttpCode(200)
  completeOnboarding(@CurrentUser() user: AuthUser, @Body() dto: OnboardingDto) {
    return this.profiles.completeOnboarding(user.id, dto);
  }
}
