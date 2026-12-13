import { BullModule } from '@nestjs/bullmq';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AgentModule } from './agent/agent.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { ChannelsModule } from './channels/channels.module';
import { ConversationsModule } from './conversations/conversations.module';
import { EvolutionModule } from './evolution/evolution.module';
import { HandoffModule } from './handoff/handoff.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PanelModule } from './panel/panel.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { SecurityHeadersMiddleware } from './security/security-headers.middleware';
import { SecurityModule } from './security/security.module';
import { SimulatorModule } from './simulator/simulator.module';
import { SystemModule } from './system/system.module';
import { UsersModule } from './users/users.module';
import { WebhookModule } from './webhook/webhook.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = config.get<string>('REDIS_URL')?.trim();
        if (redisUrl) {
          const parsed = new URL(redisUrl);
          return {
            connection: {
              host: parsed.hostname,
              port: Number(parsed.port || 6379),
              username: parsed.username || undefined,
              password: parsed.password || undefined,
              ...(parsed.protocol === 'rediss:' ? { tls: { rejectUnauthorized: false } } : {}),
            },
          };
        }
        return {
          connection: {
            host: config.get<string>('REDIS_HOST') ?? '127.0.0.1',
            port: Number(config.get<string>('REDIS_PORT') ?? 6381),
            password: config.get<string>('REDIS_PASSWORD') || undefined,
          },
        };
      },
    }),
    PrismaModule,
    RedisModule,
    SecurityModule,
    NotificationsModule,
    EvolutionModule,
    CatalogModule,
    HandoffModule,
    AuthModule,
    UsersModule,
    ChannelsModule,
    ConversationsModule,
    SystemModule,
    AgentModule,
    WebhookModule,
    SimulatorModule,
    PanelModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(SecurityHeadersMiddleware).forRoutes('*');
  }
}
