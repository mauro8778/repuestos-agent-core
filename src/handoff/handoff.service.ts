import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelType, ConversationState, NotificationType } from '@prisma/client';
import { CatalogMatch } from '../catalog/catalog-search.service';
import { EvolutionClient } from '../evolution/evolution.client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

export interface QuotedTicketItem {
  sku: string;
  rawDescription: string;
  partBrand?: string | null;
  unitPrice: number;
  qty: number;
  subtotal: number;
  isSuggested?: boolean;
}

export interface VehicleContext {
  brand?: string | null;
  model?: string | null;
  year?: string | null;
  engine?: string | null;
  part?: string | null;
  vinOrPlate?: string | null;
  quotedItems?: QuotedTicketItem[];
  missingParts?: string[];
}

@Injectable()
export class HandoffService {
  private readonly logger = new Logger(HandoffService.name);
  private readonly takeoverHours: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly evolution: EvolutionClient,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.takeoverHours = Number(config.get<string>('HUMAN_TAKEOVER_HOURS') ?? 12);
  }

  async pauseConversation(conversationId: string): Promise<void> {
    const pausedUntil = new Date(Date.now() + this.takeoverHours * 60 * 60 * 1000);
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        state: ConversationState.HUMAN_TAKEOVER,
        pausedUntil,
      },
    });
  }

  async notifySellerAndPause(params: {
    tenantId: string;
    channel?: ChannelType;
    conversationId: string;
    evolutionInstance: string;
    sellerNotifyPhone: string;
    customerPhone: string;
    customerName?: string | null;
    vehicle: VehicleContext;
    reason: string;
    matchedItems?: CatalogMatch[];
    ticketItems?: QuotedTicketItem[];
    transcript?: string;
    pauseBot?: boolean;
  }): Promise<void> {
    if (params.pauseBot !== false) {
      await this.pauseConversation(params.conversationId);
    }

    const vehicleLine = [params.vehicle.brand, params.vehicle.model, params.vehicle.year, params.vehicle.engine]
      .filter(Boolean)
      .join(' ');

    const ticketItems: QuotedTicketItem[] =
      params.ticketItems && params.ticketItems.length > 0
        ? params.ticketItems
        : (params.matchedItems ?? []).map((m) => ({
            sku: m.sku,
            rawDescription: m.rawDescription,
            partBrand: m.partBrand,
            unitPrice: m.finalPrice,
            qty: 1,
            subtotal: m.finalPrice,
          }));
    const totalAmount = ticketItems.reduce((acc, it) => acc + it.subtotal, 0);
    const missingParts = params.vehicle.missingParts ?? [];

    const isPurchase = params.reason.toLowerCase().includes('compra');
    await this.notifications.emitAndPersist({
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      channel: params.channel ?? ChannelType.WHATSAPP,
      type: isPurchase ? NotificationType.PURCHASE_ALERT : NotificationType.HUMAN_HANDOFF,
      title: isPurchase
        ? `🚨 Compra detectada: ${params.customerName || params.customerPhone}`
        : `👤 Derivación mostrador: ${params.customerName || params.customerPhone}`,
      body: `${vehicleLine || 'Vehículo a confirmar'} · ${params.vehicle.part || 'Ver chat'}${totalAmount > 0 ? ` · Total $${totalAmount.toLocaleString('es-AR')}` : ''}`,
      metadata: {
        customerPhone: params.customerPhone,
        customerName: params.customerName ?? null,
        reason: params.reason,
        vehicle: params.vehicle,
        ticketItems,
        totalAmount,
        missingParts,
        transcript: params.transcript ?? null,
        matchedItems: (params.matchedItems ?? []).map((m) => ({
          sku: m.sku,
          partBrand: m.partBrand,
          finalPrice: m.finalPrice,
          rawDescription: m.rawDescription,
        })),
      },
    });

    const itemsLines =
      ticketItems.length > 0
        ? [
            ...ticketItems.map(
              (it) =>
                `• ${it.qty}x ${it.sku} — ${it.rawDescription}${it.partBrand ? ` (${it.partBrand})` : ''} | Unit: $${it.unitPrice.toLocaleString('es-AR')} | Subt: $${it.subtotal.toLocaleString('es-AR')}`,
            ),
            `💰 *TOTAL: $${totalAmount.toLocaleString('es-AR')}*`,
          ].join('\n')
        : '• Sin match automático en lista (revisar en mostrador)';

    const missingBlock =
      missingParts.length > 0
        ? `\n❌ *Faltantes a cotizar:*\n${missingParts.map((p) => `• ${p}`).join('\n')}`
        : null;

    const transcriptBlock = params.transcript
      ? `\n💬 *CONVERSACIÓN COMPLETA:*\n${params.transcript.slice(-1500)}`
      : null;

    const summary = [
      `🔧 *TICKET MOSTRADOR* (${params.reason})`,
      `👤 Cliente: ${params.customerName || params.customerPhone}`,
      `🚗 Vehículo: ${vehicleLine || 'A confirmar'}`,
      `🔩 Pieza(s): ${params.vehicle.part || 'Ver chat'}`,
      params.vehicle.vinOrPlate ? `🪪 Chasis/Patente: ${params.vehicle.vinOrPlate}` : null,
      `\n🧾 *Detalle de Productos:*\n${itemsLines}`,
      missingBlock,
      transcriptBlock,
      `\n👉 Responder directo: https://wa.me/${params.customerPhone.replace(/\D/g, '')}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await this.evolution.sendText(params.evolutionInstance, params.sellerNotifyPhone, summary);
    } catch (err) {
      this.logger.error(`No se pudo notificar al vendedor ${params.sellerNotifyPhone}: ${(err as Error).message}`);
    }
  }
}
