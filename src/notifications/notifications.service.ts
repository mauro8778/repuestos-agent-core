import { Injectable, NotFoundException } from '@nestjs/common';
import { ChannelType, ConversationState, NotificationType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsGateway } from './notifications.gateway';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
  ) {}

  async emitAndPersist(params: {
    tenantId: string;
    conversationId?: string | null;
    channel?: ChannelType;
    type: NotificationType;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
  }) {
    const notification = await this.prisma.notification.create({
      data: {
        tenantId: params.tenantId,
        conversationId: params.conversationId ?? null,
        channel: params.channel ?? ChannelType.WHATSAPP,
        type: params.type,
        title: params.title,
        body: params.body,
        metadata: (params.metadata ?? {}) as object,
      },
    });

    this.gateway.emitToTenant(params.tenantId, 'notification:new', notification);

    if (params.type === NotificationType.PURCHASE_ALERT) {
      this.gateway.emitToTenant(params.tenantId, 'purchase:alert', notification);
    }

    if (params.conversationId) {
      this.gateway.emitToTenant(params.tenantId, 'conversation:updated', {
        conversationId: params.conversationId,
        type: params.type,
      });
    }

    return notification;
  }

  async listForTenant(
    tenantId: string,
    filters: { unreadOnly?: boolean; type?: NotificationType },
  ) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          tenantId,
          isRead: filters.unreadOnly ? false : undefined,
          type: filters.type,
        },
        orderBy: { createdAt: 'desc' },
        take: 60,
      }),
      this.prisma.notification.count({
        where: { tenantId, isRead: false },
      }),
    ]);

    return { unreadCount, items };
  }

  async markRead(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Notificación no encontrada');
    }

    const updated = await this.prisma.notification.update({
      where: { id },
      data: {
        isRead: true,
        readByUserId: userId,
        readAt: new Date(),
      },
    });

    this.gateway.emitToTenant(tenantId, 'notification:read', { id });
    return updated;
  }

  async markAllRead(tenantId: string, userId: string) {
    await this.prisma.notification.updateMany({
      where: { tenantId, isRead: false },
      data: {
        isRead: true,
        readByUserId: userId,
        readAt: new Date(),
      },
    });
    this.gateway.emitToTenant(tenantId, 'notifications:read_all', { byUserId: userId });
    return { ok: true };
  }

  async claimPurchaseAlert(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Alerta de compra no encontrada');
    }

    const updated = await this.prisma.notification.update({
      where: { id },
      data: {
        isRead: true,
        readByUserId: userId,
        readAt: new Date(),
        claimedByUserId: userId,
      },
    });

    if (existing.conversationId) {
      await this.prisma.conversation.updateMany({
        where: { id: existing.conversationId, tenantId },
        data: {
          state: ConversationState.HUMAN_TAKEOVER,
          pausedUntil: new Date(Date.now() + 12 * 60 * 60 * 1000),
          assignedSellerId: userId,
        },
      });
    }

    this.gateway.emitToTenant(tenantId, 'notification:claimed', {
      id: updated.id,
      conversationId: updated.conversationId,
      claimedByUserId: userId,
    });

    return updated;
  }
}
