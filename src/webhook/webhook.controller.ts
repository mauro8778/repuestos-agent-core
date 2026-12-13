import { InjectQueue } from '@nestjs/bullmq';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Logger,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelType } from '@prisma/client';
import { Queue } from 'bullmq';
import { Request } from 'express';
import { ExcelIngestJob } from '../catalog/excel-ingest.worker';
import { ExcelColumnMapping } from '../catalog/excel-ingestor.service';
import { EvolutionClient } from '../evolution/evolution.client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { TenantCacheService } from '../redis/tenant-cache.service';
import { CryptoService } from '../security/crypto.service';
import { DebounceProducer } from './debounce.producer';

interface EvolutionWebhookBody {
  event?: string;
  instance?: string;
  data?: {
    state?: string;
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
      imageMessage?: { mimetype?: string; caption?: string };
      documentMessage?: { fileName?: string; mimetype?: string; caption?: string };
    };
  };
}

interface MetaWebhookBody {
  object?: 'instagram' | 'page';
  entry?: Array<{
    id?: string;
    messaging?: Array<{
      sender?: { id?: string };
      recipient?: { id?: string };
      message?: {
        mid?: string;
        text?: string;
        is_echo?: boolean;
        attachments?: Array<{
          type?: string;
          payload?: { url?: string };
        }>;
      };
    }>;
  }>;
}

@Controller()
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private readonly webhookSecret: string;
  private readonly metaVerifyToken: string;
  private readonly metaAppSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly evolution: EvolutionClient,
    private readonly redis: RedisService,
    private readonly tenantCache: TenantCacheService,
    private readonly crypto: CryptoService,
    private readonly debounce: DebounceProducer,
    @InjectQueue('excel-ingest') private readonly excelQueue: Queue<ExcelIngestJob>,
    config: ConfigService,
  ) {
    this.webhookSecret = config.get<string>('WEBHOOK_SECRET') ?? '';
    this.metaVerifyToken = config.get<string>('META_WEBHOOK_VERIFY_TOKEN') ?? 'repuestos-meta-verify';
    this.metaAppSecret = config.get<string>('META_APP_SECRET') ?? '';
  }

  @Get('health')
  health(): { ok: boolean; service: string } {
    return { ok: true, service: 'repuestos-agent-core' };
  }

  @Post('webhook/evolution')
  async handleEvolutionWebhook(
    @Body() body: EvolutionWebhookBody,
    @Headers('x-webhook-secret') headerSecret?: string,
    @Query('token') queryToken?: string,
  ): Promise<{ ignored?: boolean; processed?: boolean; reason?: string }> {
    const providedSecret = headerSecret || queryToken;
    if (
      this.webhookSecret &&
      !this.crypto.verifyTimingSafeString(providedSecret, this.webhookSecret)
    ) {
      throw new UnauthorizedException('Webhook secret inválido');
    }

    if (!body.instance) {
      return { ignored: true, reason: 'missing_instance' };
    }

    if (body.event === 'connection.update' && body.data?.state === 'open') {
      const tenant = await this.tenantCache.findByEvolutionInstance(body.instance);
      if (tenant) {
        const evo = await this.evolution.getConnectionState(body.instance);
        if (evo.ownerPhone) {
          await this.prisma.tenant.update({
            where: { id: tenant.id },
            data: { connectedWaPhone: evo.ownerPhone },
          });
          await this.tenantCache.invalidateTenant(tenant.id, body.instance);
        }
      }
      return { processed: true, reason: 'connection_updated' };
    }

    if (body.event !== 'messages.upsert' || !body.data?.key?.remoteJid) {
      return { ignored: true, reason: 'event_not_relevant' };
    }

    const remoteJid = body.data.key.remoteJid;
    if (remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
      return { ignored: true, reason: 'group_or_status' };
    }

    const msgId = body.data.key.id;
    if (msgId) {
      const claimed = await this.redis.claimWebhookMessageOnce('evo', msgId);
      if (!claimed) {
        return { ignored: true, reason: 'duplicate_message' };
      }
    }

    const tenant = await this.tenantCache.findByEvolutionInstance(body.instance);
    if (!tenant || !tenant.active) {
      return { ignored: true, reason: 'tenant_not_found_or_inactive' };
    }

    const customerPhone = remoteJid.replace(/@.*/, '');
    const fromMe = Boolean(body.data.key.fromMe);
    const msg = body.data.message;
    const rawText =
      msg?.conversation ||
      msg?.extendedTextMessage?.text ||
      msg?.imageMessage?.caption ||
      msg?.documentMessage?.caption ||
      '';
    const isImageDoc = Boolean(msg?.documentMessage?.mimetype?.startsWith('image/'));
    const hasImage = Boolean(msg?.imageMessage || isImageDoc);

    if (fromMe) {
      const isEcho = await this.redis.isBotOutboundEcho(
        body.instance,
        customerPhone,
        rawText,
        msgId,
      );
      if (isEcho) {
        return { ignored: true, reason: 'bot_outbound_echo' };
      }

      const digits = customerPhone.replace(/\D/g, '');
      const isSelfChatNumber =
        (tenant.connectedWaPhone && digits === tenant.connectedWaPhone.replace(/\D/g, '')) ||
        (tenant.ownerPhone && digits === tenant.ownerPhone.replace(/\D/g, ''));
      const hasTestPrefix = /^#(bot|test)\b/i.test(rawText.trim());

      if (tenant.selfTestMode && (isSelfChatNumber || hasTestPrefix)) {
        const cleanedText = rawText.replace(/^#(bot|test)\s*/i, '').trim();
        if (!cleanedText && !msg?.audioMessage && !hasImage) {
          return { ignored: true, reason: 'empty_self_test' };
        }
        const bufferKey = `turn:buf:${tenant.id}:${ChannelType.WHATSAPP}:${customerPhone}`;
        if (hasImage) {
          const media = await this.evolution.downloadMediaBase64(tenant.evolutionInstance, body.data);
          if (!media) {
            return { ignored: true, reason: 'image_download_failed' };
          }
          await this.redis.appendTurnMessage(bufferKey, {
            senderRole: 'CUSTOMER',
            mediaType: 'image',
            content: JSON.stringify({
              base64: media.base64,
              mimetype:
                media.mimetype ??
                msg?.imageMessage?.mimetype ??
                msg?.documentMessage?.mimetype ??
                'image/jpeg',
              caption: cleanedText,
            }),
            customerName: body.data.pushName || 'Prueba WhatsApp Propio',
            receivedAt: Date.now(),
          });
        } else {
          await this.redis.appendTurnMessage(bufferKey, {
            senderRole: 'CUSTOMER',
            mediaType: 'text',
            content: cleanedText,
            customerName: body.data.pushName || 'Prueba WhatsApp Propio',
            receivedAt: Date.now(),
          });
        }
        await this.debounce.scheduleTurn({
          tenantId: tenant.id,
          channel: ChannelType.WHATSAPP,
          customerPhone,
          evolutionInstance: tenant.evolutionInstance,
          bufferKey,
        });
        return { processed: true, reason: 'self_test_queued' };
      }

      // Respuesta manual del vendedor desde el celular del local -> pausa bot 12h
      await this.prisma.conversation.updateMany({
        where: {
          tenantId: tenant.id,
          channel: ChannelType.WHATSAPP,
          customerPhone,
        },
        data: {
          state: 'HUMAN_TAKEOVER',
          pausedUntil: new Date(Date.now() + 12 * 60 * 60 * 1000),
        },
      });
      return { processed: true, reason: 'seller_manual_reply_paused' };
    }

    if (!msg) return { ignored: true, reason: 'empty_message' };

    // Excel del dueño por WhatsApp -> cola bulk asíncrona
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

      await this.excelQueue.add(
        'ingest-wa',
        {
          tenantId: tenant.id,
          base64: media.base64,
          mapping: tenant.excelMapping as unknown as ExcelColumnMapping,
          notifyWhatsApp: { instance: tenant.evolutionInstance, phone: customerPhone },
        },
        { removeOnComplete: true, removeOnFail: 20 },
      );
      return { processed: true, reason: 'excel_queued' };
    }

    const bufferKey = `turn:buf:${tenant.id}:${ChannelType.WHATSAPP}:${customerPhone}`;

    if (hasImage) {
      const media = await this.evolution.downloadMediaBase64(tenant.evolutionInstance, body.data);
      if (!media) {
        return { ignored: true, reason: 'image_download_failed' };
      }
      await this.redis.appendTurnMessage(bufferKey, {
        senderRole: 'CUSTOMER',
        mediaType: 'image',
        content: JSON.stringify({
          base64: media.base64,
          mimetype:
            media.mimetype ??
            msg.imageMessage?.mimetype ??
            msg.documentMessage?.mimetype ??
            'image/jpeg',
          caption: rawText.trim(),
        }),
        customerName: body.data.pushName || null,
        receivedAt: Date.now(),
      });
    } else if (msg.audioMessage) {
      const media = await this.evolution.downloadMediaBase64(tenant.evolutionInstance, body.data);
      if (!media) {
        return { ignored: true, reason: 'audio_download_failed' };
      }
      await this.redis.appendTurnMessage(bufferKey, {
        senderRole: 'CUSTOMER',
        mediaType: 'audio',
        content: JSON.stringify({
          base64: media.base64,
          mimetype: media.mimetype ?? msg.audioMessage.mimetype ?? 'audio/ogg',
        }),
        customerName: body.data.pushName || null,
        receivedAt: Date.now(),
      });
    } else {
      if (!rawText.trim()) {
        return { ignored: true, reason: 'unsupported_media' };
      }
      await this.redis.appendTurnMessage(bufferKey, {
        senderRole: 'CUSTOMER',
        mediaType: 'text',
        content: rawText.trim(),
        customerName: body.data.pushName || null,
        receivedAt: Date.now(),
      });
    }

    await this.debounce.scheduleTurn({
      tenantId: tenant.id,
      channel: ChannelType.WHATSAPP,
      customerPhone,
      evolutionInstance: tenant.evolutionInstance,
      bufferKey,
    });

    this.logger.debug(`Buffered turn in Redis for ${customerPhone} (${tenant.evolutionInstance})`);
    return { processed: true };
  }

  @Get('webhook/meta')
  verifyMetaWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    if (
      mode === 'subscribe' &&
      this.crypto.verifyTimingSafeString(token, this.metaVerifyToken)
    ) {
      return challenge || 'OK';
    }
    throw new ForbiddenException('Meta webhook verify token inválido');
  }

  @Post('webhook/meta')
  async handleMetaWebhook(
    @Body() body: MetaWebhookBody,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Req() req: Request & { rawBody?: Buffer },
  ): Promise<{ processed: number }> {
    if (
      this.metaAppSecret &&
      !this.crypto.verifyMetaSignature(req.rawBody, signature, this.metaAppSecret)
    ) {
      throw new UnauthorizedException('Firma X-Hub-Signature-256 inválida');
    }

    const platform: ChannelType =
      body.object === 'instagram' ? ChannelType.INSTAGRAM : ChannelType.FACEBOOK;
    let processed = 0;

    for (const entry of body.entry ?? []) {
      const accountId = entry.id;
      if (!accountId) continue;

      const social = await this.tenantCache.findSocialChannel(platform, accountId);
      if (!social || !social.tenant.active) continue;

      for (const ev of entry.messaging ?? []) {
        const imageAtt = ev.message?.attachments?.find(
          (a) => a.type === 'image' && a.payload?.url,
        );
        const textBody = ev.message?.text?.trim() ?? '';
        if (ev.message?.is_echo || !ev.sender?.id || (!textBody && !imageAtt)) continue;
        const mid = ev.message?.mid;
        if (mid) {
          const claimed = await this.redis.claimWebhookMessageOnce('meta', mid);
          if (!claimed) continue;
        }

        const senderId = ev.sender.id;
        const bufferKey = `turn:buf:${social.tenantId}:${platform}:${senderId}`;

        if (imageAtt?.payload?.url) {
          try {
            const imgRes = await fetch(imageAtt.payload.url);
            if (imgRes.ok) {
              const arrBuf = await imgRes.arrayBuffer();
              if (arrBuf.byteLength <= 8 * 1024 * 1024) {
                const base64 = Buffer.from(arrBuf).toString('base64');
                const mimetype = imgRes.headers.get('content-type') || 'image/jpeg';
                await this.redis.appendTurnMessage(bufferKey, {
                  senderRole: 'CUSTOMER',
                  mediaType: 'image',
                  content: JSON.stringify({ base64, mimetype, caption: textBody }),
                  customerName: `${platform} ${senderId.slice(-4)}`,
                  receivedAt: Date.now(),
                });
              }
            }
          } catch (err) {
            this.logger.warn(`No se pudo descargar imagen Meta: ${(err as Error).message}`);
          }
        } else if (textBody) {
          await this.redis.appendTurnMessage(bufferKey, {
            senderRole: 'CUSTOMER',
            mediaType: 'text',
            content: textBody,
            customerName: `${platform} ${senderId.slice(-4)}`,
            receivedAt: Date.now(),
          });
        }

        await this.debounce.scheduleTurn({
          tenantId: social.tenantId,
          channel: platform,
          customerPhone: senderId,
          evolutionInstance: social.tenant.evolutionInstance,
          bufferKey,
        });
        processed++;
      }
    }

    return { processed };
  }
}
