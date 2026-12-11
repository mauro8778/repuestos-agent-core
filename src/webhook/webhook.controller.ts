import { Body, Controller, Get, Headers, Logger, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SenderRole } from '@prisma/client';
import { ExcelColumnMapping, ExcelIngestorService } from '../catalog/excel-ingestor.service';
import { EvolutionClient } from '../evolution/evolution.client';
import { HandoffService } from '../handoff/handoff.service';
import { PrismaService } from '../prisma/prisma.service';
import { DebounceProducer } from './debounce.producer';

interface EvolutionWebhookBody {
  event?: string;
  instance?: string;
  data?: {
    key?: {
      remoteJid?: string;
      fromMe?: boolean;
      id?: string;
    };
    pushName?: string;
    message?: {
      conversation?: string;
      extendedTextMessage?: { text?: string };
      audioMessage?: { mimetype?: string };
      documentMessage?: { fileName?: string; mimetype?: string };
    };
  };
}

@Controller()
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private readonly webhookSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly evolution: EvolutionClient,
    private readonly excelIngestor: ExcelIngestorService,
    private readonly handoff: HandoffService,
    private readonly debounce: DebounceProducer,
    config: ConfigService,
  ) {
    this.webhookSecret = config.get<string>('WEBHOOK_SECRET') ?? '';
  }

  @Get('health')
  health(): { ok: boolean; service: string } {
    return { ok: true, service: 'repuestos-agent-core' };
  }

  @Post('webhook/evolution')
  async handleEvolutionWebhook(
    @Body() body: EvolutionWebhookBody,
    @Headers('x-webhook-secret') secret?: string,
  ): Promise<{ ignored?: boolean; processed?: boolean; reason?: string }> {
    if (this.webhookSecret && secret && secret !== this.webhookSecret) {
      throw new UnauthorizedException('Webhook secret inválido');
    }

    if (body.event !== 'messages.upsert' || !body.instance || !body.data?.key?.remoteJid) {
      return { ignored: true, reason: 'event_not_relevant' };
    }

    const remoteJid = body.data.key.remoteJid;
    if (remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
      return { ignored: true, reason: 'group_or_status' };
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { evolutionInstance: body.instance },
    });
    if (!tenant || !tenant.active) {
      return { ignored: true, reason: 'tenant_not_found_or_inactive' };
    }

    const customerPhone = remoteJid.replace(/@s\.whatsapp\.net$/, '');
    const fromMe = Boolean(body.data.key.fromMe);

    const conversation = await this.prisma.conversation.upsert({
      where: {
        tenantId_customerPhone: {
          tenantId: tenant.id,
          customerPhone,
        },
      },
      update: {
        customerName: body.data.pushName || undefined,
      },
      create: {
        tenantId: tenant.id,
        customerPhone,
        customerName: body.data.pushName || null,
      },
    });

    // Si el vendedor respondió manualmente desde el teléfono del local, pausamos el bot 12h
    if (fromMe) {
      await this.handoff.pauseConversation(conversation.id);
      return { processed: true, reason: 'seller_manual_reply_paused' };
    }

    const msg = body.data.message;
    if (!msg) return { ignored: true, reason: 'empty_message' };

    // Si el dueño manda un Excel por WhatsApp, actualizamos el catálogo del local
    const isOwner = customerPhone.replace(/\D/g, '') === tenant.ownerPhone.replace(/\D/g, '');
    if (isOwner && msg.documentMessage?.fileName?.toLowerCase().endsWith('.xlsx')) {
      const media = await this.evolution.downloadMediaBase64(tenant.evolutionInstance, body.data);
      if (!media) {
        await this.evolution.sendText(
          tenant.evolutionInstance,
          customerPhone,
          'No pude descargar el archivo Excel. ¿Podés reenviarlo?',
        );
        return { processed: true, reason: 'excel_download_failed' };
      }

      const buffer = Buffer.from(media.base64, 'base64');
      const result = await this.excelIngestor.ingestFromBuffer(
        tenant.id,
        buffer,
        tenant.excelMapping as unknown as ExcelColumnMapping,
      );

      await this.evolution.sendText(
        tenant.evolutionInstance,
        customerPhone,
        `✅ Lista actualizada: ${result.processed} repuestos sincronizados (${result.skipped} filas omitidas).`,
      );
      return { processed: true, reason: 'excel_updated' };
    }

    // Audio del cliente
    if (msg.audioMessage) {
      const media = await this.evolution.downloadMediaBase64(tenant.evolutionInstance, body.data);
      if (!media) {
        return { ignored: true, reason: 'audio_download_failed' };
      }

      await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderRole: SenderRole.CUSTOMER,
          mediaType: 'audio',
          content: JSON.stringify({
            base64: media.base64,
            mimetype: media.mimetype ?? msg.audioMessage.mimetype ?? 'audio/ogg',
          }),
        },
      });
    } else {
      const text = msg.conversation || msg.extendedTextMessage?.text;
      if (!text?.trim()) {
        return { ignored: true, reason: 'unsupported_media' };
      }

      await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderRole: SenderRole.CUSTOMER,
          mediaType: 'text',
          content: text.trim(),
        },
      });
    }

    await this.debounce.scheduleTurn({
      tenantId: tenant.id,
      conversationId: conversation.id,
      customerPhone,
      evolutionInstance: tenant.evolutionInstance,
    });

    this.logger.debug(`Turno encolado con debounce para ${customerPhone} (${tenant.evolutionInstance})`);
    return { processed: true };
  }
}
