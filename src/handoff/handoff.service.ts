import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConversationState } from '@prisma/client';
import { CatalogMatch } from '../catalog/catalog-search.service';
import { EvolutionClient } from '../evolution/evolution.client';
import { PrismaService } from '../prisma/prisma.service';

export interface VehicleContext {
  brand?: string | null;
  model?: string | null;
  year?: string | null;
  engine?: string | null;
  part?: string | null;
  vinOrPlate?: string | null;
}

@Injectable()
export class HandoffService {
  private readonly logger = new Logger(HandoffService.name);
  private readonly takeoverHours: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly evolution: EvolutionClient,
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
    conversationId: string;
    evolutionInstance: string;
    sellerNotifyPhone: string;
    customerPhone: string;
    customerName?: string | null;
    vehicle: VehicleContext;
    reason: string;
    matchedItems?: CatalogMatch[];
  }): Promise<void> {
    await this.pauseConversation(params.conversationId);

    const vehicleLine = [params.vehicle.brand, params.vehicle.model, params.vehicle.year, params.vehicle.engine]
      .filter(Boolean)
      .join(' ');

    const itemsLines =
      params.matchedItems && params.matchedItems.length > 0
        ? params.matchedItems
            .map((m) => `• ${m.sku} (${m.partBrand ?? 'Genérico'}): $${m.finalPrice.toLocaleString('es-AR')}`)
            .join('\n')
        : '• Sin match automático en lista (revisar en mostrador)';

    const summary = [
      `🔧 *DERIVACIÓN MOSTRADOR* (${params.reason})`,
      `👤 Cliente: ${params.customerName || params.customerPhone}`,
      `🚗 Vehículo: ${vehicleLine || 'A confirmar'}`,
      `🔩 Pieza: ${params.vehicle.part || 'Ver chat'}`,
      params.vehicle.vinOrPlate ? `🪪 Chasis/Patente: ${params.vehicle.vinOrPlate}` : null,
      `\n📦 *Referencia catálogo:*\n${itemsLines}`,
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
