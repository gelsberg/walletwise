import { Body, Controller, Delete, Get, HttpCode, Logger, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public, SkipCsrf } from '../../common/decorators/public.decorator';
import type { AuthUser } from '../../common/types';
import { DemoService } from '../demo/demo.service';
import { AppConfig } from '../../config/app-config.service';
import { AuthService } from './auth.service';
import { GoogleOAuthService, GoogleSignInError } from './google-oauth.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly demo: DemoService,
    private readonly google: GoogleOAuthService,
    private readonly config: AppConfig,
  ) {}

  /** Which sign-in options the sign-in and register pages should offer. */
  @Public()
  @Get('providers')
  providers() {
    return { google: this.google.enabled };
  }

  /** "Continue with Google": a full-page navigation here redirects to Google's account chooser. */
  @Public()
  @Get('google')
  googleStart(@Res() res: Response) {
    res.redirect(302, this.google.begin(res));
  }

  /** Google sends the browser back here; it always ends with a redirect into the web app. */
  @Public()
  @Get('google/callback')
  async googleCallback(@Req() req: Request, @Res() res: Response) {
    const web = this.config.get('WEB_APP_URL');
    try {
      const profile = await this.google.complete(req, res);
      const { onboardingCompleted } = await this.auth.signInWithGoogle(profile, req.headers['user-agent'], res);
      res.redirect(302, `${web}${onboardingCompleted ? '/' : '/onboarding'}`);
    } catch (error) {
      const reason = error instanceof GoogleSignInError ? error.reason : 'failed';
      if (reason === 'failed') this.logger.warn(`Google sign-in failed: ${(error as Error).message}`);
      res.redirect(302, `${web}/login?oauth=${reason}`);
    }
  }

  /** Starts a throwaway account filled with sample data (see DemoService). */
  @Public()
  @SkipCsrf()
  @Post('demo')
  startDemo(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.demo.start(req.headers['user-agent'], res);
  }

  @Public()
  @SkipCsrf()
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.register(dto, req.headers['user-agent'], res);
  }

  @Public()
  @SkipCsrf()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(dto, req.headers['user-agent'], res);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user, res);
    await this.demo.endIfDemo(user.id);
    return { success: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @Public()
  @SkipCsrf()
  @Post('forgot-password')
  @HttpCode(202)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: 'If an account exists for this email, a reset link has been sent.' };
  }

  @Public()
  @SkipCsrf()
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto);
    return { message: 'Your password has been reset. Please sign in.' };
  }

  @Public()
  @SkipCsrf()
  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    await this.auth.verifyEmail(dto.token);
    return { message: 'Email verified' };
  }

  @Post('resend-verification')
  @HttpCode(202)
  async resendVerification(@CurrentUser() user: AuthUser) {
    await this.auth.resendVerification(user);
    return { message: 'Verification email sent' };
  }

  @Post('change-password')
  @HttpCode(200)
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user, dto);
    return { message: 'Password updated. Other sessions have been signed out.' };
  }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser) {
    return this.auth.listSessions(user);
  }

  @Delete('sessions/:id')
  async revokeSession(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.auth.revokeSession(user, id);
    return { success: true };
  }
}
