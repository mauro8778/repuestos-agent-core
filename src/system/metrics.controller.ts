import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { AuthenticatedUser, CurrentUser } from '../security/guards/auth.decorators';
import { JwtAuthGuard } from '../security/guards/jwt-auth.guard';

@Controller('api/system')
@UseGuards(JwtAuthGuard)
export class MetricsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @InjectQueue('agent-debounce') private readonly debounceQueue: Queue,
    @InjectQueue('outbound-dispatch') private readonly outboundQueue: Queue,
    @InjectQueue('excel-ingest') private readonly excelQueue: Queue,
  ) {}

  @Get('metrics')
  async getMetrics(@CurrentUser() user: AuthenticatedUser) {
    const [ping, dbCounts, debounceCounts, outboundCounts, excelCounts] = await Promise.all([
      this.redis.client.ping(),
      Promise.all([
        this.prisma.catalogItem.count({ where: { tenantId: user.tenantId } }),
        this.prisma.conversation.count({ where: { tenantId: user.tenantId } }),
        this.prisma.user.count({ where: { tenantId: user.tenantId, active: true } }),
        this.prisma.socialChannel.count({ where: { tenantId: user.tenantId } }),
      ]),
      this.debounceQueue.getJobCounts('waiting', 'delayed', 'active', 'completed', 'failed'),
      this.outboundQueue.getJobCounts('waiting', 'delayed', 'active', 'completed', 'failed'),
      this.excelQueue.getJobCounts('waiting', 'delayed', 'active', 'completed', 'failed'),
    ]);

    return {
      redis: { status: ping },
      tenantStats: {
        catalogItems: dbCounts[0],
        conversations: dbCounts[1],
        activeUsers: dbCounts[2],
        socialChannels: dbCounts[3],
      },
      queues: {
        agentDebounce: debounceCounts,
        outboundDispatch: outboundCounts,
        excelIngest: excelCounts,
      },
      security: {
        passwordHashing: 'scrypt (N=16384, r=8, p=1)',
        vaultEncryption: 'AES-256-GCM + HKDF-SHA256',
        jwtMode: 'HS256 15m + HttpOnly SameSite=Strict + Rotating Redis Refresh',
        rateLimiting: 'Redis Lua Sliding Window',
      },
    };
  }
}
