import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { RedisService } from '../../redis/redis.service';
import { CryptoService } from '../crypto.service';
import { AuthenticatedUser } from './auth.decorators';

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly crypto: CryptoService,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const authHeader = req.headers.authorization;
    let token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      token = parseCookieValue(req.headers.cookie, 'rac_access');
    }

    if (!token) {
      throw new UnauthorizedException('Token de acceso requerido');
    }

    const payload = this.crypto.verifyJwt(token);
    if (!payload) {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const disabled = await this.redis.client.get(`user:disabled:${payload.sub}`);
    if (disabled) {
      throw new UnauthorizedException('Usuario deshabilitado');
    }

    req.user = {
      userId: payload.sub,
      tenantId: payload.tenantId,
      role: payload.role,
      email: payload.email,
    };

    return true;
  }
}
