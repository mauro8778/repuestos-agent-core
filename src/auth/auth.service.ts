import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CryptoService } from '../security/crypto.service';

export const RegisterSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(6).max(30),
});

export const LoginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

const REFRESH_TTL_SEC = 7 * 24 * 60 * 60;
const ACCESS_TTL_SEC = 15 * 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
  ) {}

  async register(input: unknown) {
    const parsed = RegisterSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Ya existe una cuenta registrada con ese email');
    }

    const passwordHash = await this.crypto.hashPassword(parsed.data.password);
    const cleanPhone = parsed.data.phone.replace(/\D/g, '');
    const instanceSlug = `rep-${cleanPhone.slice(-6) || 'wa'}-${randomBytes(3).toString('hex')}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          businessName: parsed.data.businessName,
          evolutionInstance: instanceSlug,
          ownerPhone: cleanPhone,
          sellerNotifyPhone: cleanPhone,
          selfTestMode: true,
          excelMapping: {
            headerRow: 1,
            sku: 'A',
            description: 'B',
            brand: 'C',
            price: 'D',
            stock: 'E',
          },
        },
      });

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email,
          passwordHash,
          fullName: parsed.data.fullName,
          role: UserRole.ADMIN,
          whatsappPhone: cleanPhone,
          lastLoginAt: new Date(),
        },
      });

      return { tenant, user };
    });

    const tokens = await this.issueTokenPair(result.user);
    return {
      ...tokens,
      user: this.sanitizeUser(result.user, result.tenant.businessName, result.tenant.evolutionInstance),
    };
  }

  async login(input: unknown) {
    const parsed = LoginSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException('Email o contraseña inválidos');
    }

    const email = parsed.data.email.toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { tenant: true },
    });

    if (!user || !user.active || !user.tenant.active) {
      throw new UnauthorizedException('Credenciales inválidas o cuenta inactiva');
    }

    const valid = await this.crypto.verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueTokenPair(user);
    return {
      ...tokens,
      user: this.sanitizeUser(user, user.tenant.businessName, user.tenant.evolutionInstance),
    };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token requerido');
    }
    const hash = this.hashRefreshToken(refreshToken);
    const key = `rt:${hash}`;
    const stored = await this.redis.getJson<{ userId: string }>(key);
    if (!stored?.userId) {
      throw new UnauthorizedException('Sesión expirada o revocada');
    }

    await this.redis.del(key);

    const user = await this.prisma.user.findUnique({
      where: { id: stored.userId },
      include: { tenant: true },
    });
    if (!user || !user.active || !user.tenant.active) {
      throw new UnauthorizedException('Usuario deshabilitado');
    }

    const tokens = await this.issueTokenPair(user);
    return {
      ...tokens,
      user: this.sanitizeUser(user, user.tenant.businessName, user.tenant.evolutionInstance),
    };
  }

  async logout(refreshToken?: string | null): Promise<void> {
    if (!refreshToken) return;
    await this.redis.del(`rt:${this.hashRefreshToken(refreshToken)}`);
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { tenant: true },
    });
    if (!user || !user.active) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    return this.sanitizeUser(user, user.tenant.businessName, user.tenant.evolutionInstance);
  }

  private async issueTokenPair(user: {
    id: string;
    tenantId: string;
    role: UserRole;
    email: string;
  }) {
    const accessToken = this.crypto.signJwt(
      {
        sub: user.id,
        tenantId: user.tenantId,
        role: user.role,
        email: user.email,
      },
      ACCESS_TTL_SEC,
    );

    const refreshToken = randomBytes(40).toString('hex');
    const hash = this.hashRefreshToken(refreshToken);
    await this.redis.setJson(`rt:${hash}`, { userId: user.id }, REFRESH_TTL_SEC);

    return { accessToken, refreshToken };
  }

  private hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private sanitizeUser(
    user: {
      id: string;
      tenantId: string;
      email: string;
      fullName: string;
      role: UserRole;
      whatsappPhone: string | null;
      active: boolean;
    },
    businessName: string,
    evolutionInstance: string,
  ) {
    return {
      id: user.id,
      tenantId: user.tenantId,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      whatsappPhone: user.whatsappPhone,
      active: user.active,
      businessName,
      evolutionInstance,
    };
  }
}
