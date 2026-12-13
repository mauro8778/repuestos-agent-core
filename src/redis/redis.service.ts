import { createHash } from 'node:crypto';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface BufferedInboundMessage {
  senderRole: 'CUSTOMER';
  mediaType: 'text' | 'audio' | 'image';
  content: string;
  customerName?: string | null;
  receivedAt: number;
}

const LUA_DRAIN_LIST = `
local items = redis.call('LRANGE', KEYS[1], 0, -1)
if #items > 0 then
  redis.call('DEL', KEYS[1])
end
return items
`;

const LUA_SLIDING_COUNTER = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
return { current, ttl }
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  public readonly client: Redis;

  constructor(config: ConfigService) {
    const redisUrl = config.get<string>('REDIS_URL')?.trim();
    this.client = redisUrl
      ? new Redis(redisUrl, {
          maxRetriesPerRequest: 3,
          enableReadyCheck: true,
          ...(redisUrl.startsWith('rediss://') ? { tls: { rejectUnauthorized: false } } : {}),
        })
      : new Redis({
          host: config.get<string>('REDIS_HOST') ?? '127.0.0.1',
          port: Number(config.get<string>('REDIS_PORT') ?? 6381),
          password: config.get<string>('REDIS_PASSWORD') || undefined,
          maxRetriesPerRequest: 3,
          enableReadyCheck: true,
        });

    this.client.on('error', (err) => {
      this.logger.warn(`Redis error: ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  async claimWebhookMessageOnce(provider: string, msgId: string, ttlSec = 86400): Promise<boolean> {
    if (!msgId) return true;
    const res = await this.client.set(`dedup:${provider}:${msgId}`, '1', 'EX', ttlSec, 'NX');
    return res === 'OK';
  }

  async appendTurnMessage(bufferKey: string, item: BufferedInboundMessage): Promise<number> {
    const pipeline = this.client.pipeline();
    pipeline.rpush(bufferKey, JSON.stringify(item));
    pipeline.expire(bufferKey, 3600);
    const results = await pipeline.exec();
    const len = results?.[0]?.[1];
    return typeof len === 'number' ? len : 1;
  }

  async drainTurnMessages(bufferKey: string): Promise<BufferedInboundMessage[]> {
    const raw = (await this.client.eval(LUA_DRAIN_LIST, 1, bufferKey)) as string[];
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const parsed: BufferedInboundMessage[] = [];
    for (const entry of raw) {
      try {
        parsed.push(JSON.parse(entry) as BufferedInboundMessage);
      } catch {
        // ignore malformed entry
      }
    }
    return parsed;
  }

  async markBotOutbound(instance: string, phone: string, text: string, msgId?: string): Promise<void> {
    const digits = phone.replace(/\D/g, '');
    const digest = this.hashText(text);
    const pipeline = this.client.pipeline();
    if (msgId) {
      pipeline.set(`out:id:${instance}:${msgId}`, '1', 'EX', 90);
    }
    pipeline.set(`out:txt:${instance}:${digits}:${digest}`, '1', 'EX', 90);
    await pipeline.exec();
  }

  async isBotOutboundEcho(
    instance: string,
    phone: string,
    text?: string,
    msgId?: string,
  ): Promise<boolean> {
    if (msgId) {
      const byId = await this.client.get(`out:id:${instance}:${msgId}`);
      if (byId) return true;
    }
    if (text) {
      const digits = phone.replace(/\D/g, '');
      const digest = this.hashText(text);
      const byText = await this.client.get(`out:txt:${instance}:${digits}:${digest}`);
      if (byText) return true;
    }
    return false;
  }

  async slidingWindowAllow(
    key: string,
    limit: number,
    windowSec: number,
  ): Promise<{ allowed: boolean; current: number; retryAfterSec: number }> {
    const [current, ttl] = (await this.client.eval(
      LUA_SLIDING_COUNTER,
      1,
      key,
      String(windowSec),
    )) as [number, number];
    return {
      allowed: current <= limit,
      current,
      retryAfterSec: ttl > 0 ? ttl : windowSec,
    };
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSec: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSec);
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  private hashText(text: string): string {
    return createHash('sha256').update(text.trim()).digest('hex').slice(0, 24);
  }
}
