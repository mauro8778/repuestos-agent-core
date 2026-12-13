import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CryptoService } from '../security/crypto.service';
import { parseCookieValue } from '../security/guards/jwt-auth.guard';

@WebSocketGateway({
  namespace: '/ws',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(NotificationsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly crypto: CryptoService,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const authToken = client.handshake.auth?.token as string | undefined;
    const headerAuth = client.handshake.headers?.authorization;
    const bearerToken =
      typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')
        ? headerAuth.slice(7).trim()
        : undefined;
    const cookieToken = parseCookieValue(client.handshake.headers?.cookie, 'rac_access');

    const token = authToken || bearerToken || cookieToken;
    if (!token) {
      client.disconnect(true);
      return;
    }

    const payload = this.crypto.verifyJwt(token);
    if (!payload) {
      client.disconnect(true);
      return;
    }

    const disabled = await this.redis.client.get(`user:disabled:${payload.sub}`);
    if (disabled) {
      client.disconnect(true);
      return;
    }

    client.data.user = payload;
    await client.join(`tenant:${payload.tenantId}`);
    await client.join(`user:${payload.sub}`);

    // Catch-up automático al conectar / reconectar / refrescar página
    const unread = await this.prisma.notification.findMany({
      where: { tenantId: payload.tenantId, isRead: false },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    client.emit('notifications:sync', {
      unreadCount: unread.length,
      items: unread,
    });

    this.logger.debug(`WS conectado: ${payload.email} (tenant:${payload.tenantId})`);
  }

  handleDisconnect(client: Socket): void {
    const email = client.data?.user?.email;
    if (email) {
      this.logger.debug(`WS desconectado: ${email}`);
    }
  }

  emitToTenant(tenantId: string, event: string, data: unknown): void {
    if (!this.server) return;
    this.server.to(`tenant:${tenantId}`).emit(event, data);
  }
}
