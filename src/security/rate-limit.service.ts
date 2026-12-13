import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Response } from 'express';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async enforce(
    key: string,
    limit: number,
    windowSec: number,
    res?: Response,
  ): Promise<void> {
    const result = await this.redis.slidingWindowAllow(key, limit, windowSec);
    if (!result.allowed) {
      if (res) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
      }
      throw new HttpException(
        `Demasiados intentos. Esperá ${result.retryAfterSec}s e intentá de nuevo.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
