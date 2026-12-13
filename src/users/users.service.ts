import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CryptoService } from '../security/crypto.service';

const CreateUserSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['ADMIN', 'SELLER']).default('SELLER'),
  whatsappPhone: z.string().trim().max(30).optional(),
});

const UpdateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  whatsappPhone: z.string().trim().max(30).nullable().optional(),
  active: z.boolean().optional(),
  password: z.string().min(8).max(128).optional(),
});

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
  ) {}

  async listByTenant(tenantId: string) {
    return this.prisma.user.findMany({
      where: { tenantId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        whatsappPhone: true,
        active: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  }

  async createUser(tenantId: string, input: unknown) {
    const parsed = CreateUserSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Ese email ya está registrado');
    }

    const passwordHash = await this.crypto.hashPassword(parsed.data.password);
    return this.prisma.user.create({
      data: {
        tenantId,
        email,
        passwordHash,
        fullName: parsed.data.fullName,
        role: parsed.data.role as UserRole,
        whatsappPhone: parsed.data.whatsappPhone?.replace(/\D/g, '') || null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        whatsappPhone: true,
        active: true,
        createdAt: true,
      },
    });
  }

  async updateUser(tenantId: string, targetUserId: string, input: unknown) {
    const parsed = UpdateUserSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const existing = await this.prisma.user.findFirst({
      where: { id: targetUserId, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Usuario no encontrado en este local');
    }

    const passwordHash = parsed.data.password
      ? await this.crypto.hashPassword(parsed.data.password)
      : undefined;

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: {
        fullName: parsed.data.fullName,
        whatsappPhone:
          parsed.data.whatsappPhone === undefined
            ? undefined
            : parsed.data.whatsappPhone?.replace(/\D/g, '') || null,
        active: parsed.data.active,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        whatsappPhone: true,
        active: true,
        lastLoginAt: true,
      },
    });

    if (parsed.data.active === false) {
      await this.redis.client.set(`user:disabled:${targetUserId}`, '1', 'EX', 60 * 60 * 24 * 7);
    } else if (parsed.data.active === true) {
      await this.redis.del(`user:disabled:${targetUserId}`);
    }

    return updated;
  }
}
