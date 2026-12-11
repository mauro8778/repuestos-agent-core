import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConversationState, SenderRole } from '@prisma/client';
import { Job } from 'bullmq';
import { CatalogSearchService } from '../catalog/catalog-search.service';
import { EvolutionClient } from '../evolution/evolution.client';
import { HandoffService, VehicleContext } from '../handoff/handoff.service';
import { PrismaService } from '../prisma/prisma.service';
import { ResponseBuilderService } from './response-builder.service';
import { SlotExtractorService } from './slot-extractor.service';

export interface DebouncedTurnJob {
  tenantId: string;
  conversationId: string;
  customerPhone: string;
  evolutionInstance: string;
}

@Processor('agent-debounce')
export class AgentWorker extends WorkerHost {
  private readonly logger = new Logger(AgentWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly evolution: EvolutionClient,
    private readonly slotExtractor: SlotExtractorService,
    private readonly catalogSearch: CatalogSearchService,
    private readonly responseBuilder: ResponseBuilderService,
    private readonly handoff: HandoffService,
  ) {
    super();
  }

  async process(job: Job<DebouncedTurnJob>): Promise<void> {
    const { tenantId, conversationId, customerPhone, evolutionInstance } = job.data;

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        tenant: true,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!conversation || !conversation.tenant.active) return;

    if (
      conversation.state === ConversationState.HUMAN_TAKEOVER &&
      conversation.pausedUntil &&
      conversation.pausedUntil > new Date()
    ) {
      this.logger.debug(`Conversación ${conversationId} en HUMAN_TAKEOVER, omitiendo respuesta bot.`);
      return;
    }

    const recentCustomerMsgs = conversation.messages
      .filter((m) => m.senderRole === SenderRole.CUSTOMER)
      .slice(0, 5)
      .reverse();

    if (recentCustomerMsgs.length === 0) return;

    const textMessages: string[] = [];
    const audioAttachments: Array<{ base64: string; mimetype: string }> = [];

    for (const msg of recentCustomerMsgs) {
      if (msg.mediaType === 'audio') {
        try {
          const parsed = JSON.parse(msg.content) as { base64?: string; mimetype?: string };
          if (parsed.base64) {
            audioAttachments.push({
              base64: parsed.base64,
              mimetype: parsed.mimetype ?? 'audio/ogg',
            });
          }
        } catch {
          // Si ya era texto transcrito
          textMessages.push(msg.content);
        }
      } else {
        textMessages.push(msg.content);
      }
    }

    const prevCtx = (conversation.vehicleContext as VehicleContext) ?? {};
    const extracted = await this.slotExtractor.extract({
      textMessages,
      audioAttachments,
      previousContext: prevCtx,
    });

    const nextVehicle: VehicleContext = {
      brand: extracted.brand ?? prevCtx.brand ?? null,
      model: extracted.model ?? prevCtx.model ?? null,
      year: extracted.year ?? prevCtx.year ?? null,
      engine: extracted.engine ?? prevCtx.engine ?? null,
      part: extracted.part ?? prevCtx.part ?? null,
      vinOrPlate: extracted.vinOrPlate ?? prevCtx.vinOrPlate ?? null,
    };

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { vehicleContext: nextVehicle as object },
    });

    let replyText = '';

    if (extracted.intent === 'CONFIRM_PURCHASE') {
      const searchQuery = [nextVehicle.part, nextVehicle.brand, nextVehicle.model, nextVehicle.engine]
        .filter(Boolean)
        .join(' ');
      const matches = searchQuery
        ? await this.catalogSearch.searchParts(
            tenantId,
            searchQuery,
            Number(conversation.tenant.markupMultiplier),
          )
        : [];

      replyText = '¡Listo! Ya le pasé tu pedido al vendedor de mostrador para coordinar el pago y la entrega.';
      await this.handoff.notifySellerAndPause({
        conversationId,
        evolutionInstance,
        sellerNotifyPhone: conversation.tenant.sellerNotifyPhone,
        customerPhone,
        customerName: conversation.customerName,
        vehicle: nextVehicle,
        reason: 'Cliente listo para cerrar compra',
        matchedItems: matches,
      });
    } else if (extracted.intent === 'SHIPPING_OR_HOURS') {
      replyText = `Nuestro horario es ${conversation.tenant.businessHours}. Hacemos envíos en zona y retiros por mostrador. ¿Buscás algún repuesto puntual?`;
    } else {
      const missingPrompt = this.responseBuilder.buildMissingFieldsPrompt(nextVehicle);
      if (missingPrompt) {
        replyText = missingPrompt;
      } else {
        const searchQuery = [nextVehicle.part, nextVehicle.brand, nextVehicle.model, nextVehicle.engine]
          .filter(Boolean)
          .join(' ');
        const matches = await this.catalogSearch.searchParts(
          tenantId,
          searchQuery,
          Number(conversation.tenant.markupMultiplier),
        );

        if (!conversation.tenant.showPrices || matches.length === 0) {
          replyText = conversation.tenant.showPrices
            ? this.responseBuilder.buildNoMatchReply(nextVehicle)
            : this.responseBuilder.buildCatalogReply({
                vehicle: nextVehicle,
                matches: [],
                showPrices: false,
              });

          await this.handoff.notifySellerAndPause({
            conversationId,
            evolutionInstance,
            sellerNotifyPhone: conversation.tenant.sellerNotifyPhone,
            customerPhone,
            customerName: conversation.customerName,
            vehicle: nextVehicle,
            reason: matches.length === 0 ? 'Sin match directo en Excel' : 'Cotización en mostrador',
          });
        } else {
          replyText = this.responseBuilder.buildCatalogReply({
            vehicle: nextVehicle,
            matches,
            showPrices: true,
          });
          await this.prisma.conversation.update({
            where: { id: conversationId },
            data: { state: ConversationState.QUOTED },
          });
        }
      }
    }

    if (replyText) {
      await this.evolution.sendText(evolutionInstance, customerPhone, replyText);
      await this.prisma.message.create({
        data: {
          conversationId,
          senderRole: SenderRole.BOT,
          mediaType: 'text',
          content: replyText,
        },
      });
    }
  }
}
