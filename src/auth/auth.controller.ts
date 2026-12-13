import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../security/guards/auth.decorators';
import { JwtAuthGuard, parseCookieValue } from '../security/guards/jwt-auth.guard';
import { RateLimitService } from '../security/rate-limit.service';
import { AuthService } from './auth.service';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post('register')
  async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip || 'unknown';
    await this.rateLimit.enforce(`rl:reg:${ip}`, 5, 3600, res);

    const session = await this.auth.register(body);
    this.setAuthCookies(res, session.accessToken, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post('login')
  async login(
    @Body() body: { email?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip || 'unknown';
    const emailKey = (body?.email ?? '').trim().toLowerCase() || 'empty';
    await this.rateLimit.enforce(`rl:login:${ip}:${emailKey}`, 7, 900, res);

    const session = await this.auth.login(body);
    this.setAuthCookies(res, session.accessToken, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = parseCookieValue(req.headers.cookie, 'rac_refresh') ?? '';
    const session = await this.auth.refresh(refreshToken);
    this.setAuthCookies(res, session.accessToken, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = parseCookieValue(req.headers.cookie, 'rac_refresh');
    await this.auth.logout(refreshToken);
    res.clearCookie('rac_access', { path: '/' });
    res.clearCookie('rac_refresh', { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.getProfile(user.userId);
  }

  private setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    const secure = process.env.NODE_ENV === 'production';
    res.cookie('rac_access', accessToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure,
      path: '/',
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('rac_refresh', refreshToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
}
