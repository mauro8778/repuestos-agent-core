import { Injectable } from '@nestjs/common';
import { ChannelType, SocialChannel, Tenant } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from './redis.service';

interface MemoryEntry<T> {
  value: T;
  expiresAt: number;
}

@Injectable()
export class TenantCacheService {
  private readonly l1 = new Map<string, MemoryEntry<unknown>>();
  private readonly l1TtlMs = 15_000;
  private readonly l2TtlSec = 300;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async findByEvolutionInstance(instance: string): Promise<Tenant | null> {
    const key = `tenant:inst:${instance}`;
    const cached = await this.getCached<Tenant>(key);
    if (cached) return cached;

    const tenant = await this.prisma.tenant.findUnique({
      where: { evolutionInstance: instance },
    });
    if (tenant) {
      await this.setCached(key, tenant);
      await this.setCached(`tenant:id:${tenant.id}`, tenant);
    }
    return tenant;
  }

  async findById(tenantId: string): Promise<Tenant | null> {
    const key = `tenant:id:${tenantId}`;
    const cached = await this.getCached<Tenant>(key);
    if (cached) return cached;

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (tenant) {
      await this.setCached(key, tenant);
      await this.setCached(`tenant:inst:${tenant.evolutionInstance}`, tenant);
    }
    return tenant;
  }

  async findSocialChannel(
    platform: ChannelType,
    accountIdentifier: string,
  ): Promise<(SocialChannel & { tenant: Tenant }) | null> {
    const key = `social:${platform}:${accountIdentifier}`;
    const cached = await this.getCached<SocialChannel & { tenant: Tenant }>(key);
    if (cached) return cached;

    const channel = await this.prisma.socialChannel.findFirst({
      where: {
        platform,
        accountIdentifier,
        status: 'CONNECTED',
      },
      include: { tenant: true },
    });
    if (channel) {
      await this.setCached(key, channel);
    }
    return channel;
  }

  async invalidateTenant(tenantId: string, evolutionInstance?: string): Promise<void> {
    this.l1.delete(`tenant:id:${tenantId}`);
    await this.redis.del(`tenant:id:${tenantId}`);
    if (evolutionInstance) {
      this.l1.delete(`tenant:inst:${evolutionInstance}`);
      await this.redis.del(`tenant:inst:${evolutionInstance}`);
    }
  }

  async invalidateSocialChannel(platform: ChannelType, accountIdentifier: string): Promise<void> {
    const key = `social:${platform}:${accountIdentifier}`;
    this.l1.delete(key);
    await this.redis.del(key);
  }

  private async getCached<T>(key: string): Promise<T | null> {
    const mem = this.l1.get(key);
    if (mem && mem.expiresAt > Date.now()) {
      return mem.value as T;
    }
    if (mem) this.l1.delete(key);

    const fromRedis = await this.redis.getJson<T>(key);
    if (fromRedis) {
      this.l1.set(key, { value: fromRedis, expiresAt: Date.now() + this.l1TtlMs });
      return fromRedis;
    }
    return null;
  }

  private async setCached(key: string, value: unknown): Promise<void> {
    this.l1.set(key, { value, expiresAt: Date.now() + this.l1TtlMs });
    await this.redis.setJson(key, value, this.l2TtlSec);
  }
}
