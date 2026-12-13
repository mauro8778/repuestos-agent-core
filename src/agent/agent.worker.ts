import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ChannelType, ConversationState, NotificationType, SenderRole } from '@prisma/client';
import { Job, Queue } from 'bullmq';
import { OutboundDispatchJob } from '../channels/outbound.worker';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { TenantCacheService } from '../redis/tenant-cache.service';
import { AgentTurnService } from './agent-turn.service';
import { ImageAttachment } from './slot-extractor.service';

export interface DebouncedTurnJob {
  tenantId: string;
  channel: ChannelType;
  customerPhone: string;
  evolutionInstance: string;
  bufferKey: string;
}

@Processor('agent-debounce', {
  concurrency: Number(process.env.BULL_AGENT_CONCURRENCY ?? 25),
  limiter: {
    max: 120,
    duration: 1000,
  },
})
export class AgentWorker extends WorkerHost {
  private readonly logger = new Logger(AgentWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly tenantCache: TenantCacheService,
    private readonly agentTurn: AgentTurnService,
    private readonly notifications: NotificationsService,
    @InjectQueue('outbound-dispatch') private readonly outboundQueue: Queue<OutboundDispatchJob>,
  ) {
    super();
  }

  async process(job: Job<DebouncedTurnJob>): Promise<void> {
    const { tenantId, channel, customerPhone, evolutionInstance, bufferKey } = job.data;

    const buffered = await this.redis.drainTurnMessages(bufferKey);
    if (buffered.length === 0) return;

    const tenant = await this.tenantCache.findById(tenantId);
    if (!tenant || !tenant.active) return;

    const latestName = [...buffered].reverse().find((m) => m.customerName)?.customerName ?? null;

    const conversation = await this.prisma.conversation.upsert({
      where: {
        tenantId_channel_customerPhone: {
          tenantId,
          channel,
          customerPhone,
        },
      },
      update: {
        customerName: latestName || undefined,
      },
      create: {
        tenantId,
        channel,
        customerPhone,
        customerName: latestName,
      },
    });

    const previousMessages = await this.prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { senderRole: true, content: true, mediaType: true },
    });

    await this.prisma.message.createMany({
      data: buffered.map((m) => {
        if (m.mediaType === 'image') {
          let cap = '';
          try {
            const p = JSON.parse(m.content) as { caption?: string };
            cap = p.caption ? `: ${p.caption}` : '';
          } catch {}
          return {
            conversationId: conversation.id,
            senderRole: SenderRole.CUSTOMER,
            mediaType: 'image',
            content: `📷 Imagen enviada${cap}`,
          };
        }
        if (m.mediaType === 'audio') {
          return {
            conversationId: conversation.id,
            senderRole: SenderRole.CUSTOMER,
            mediaType: 'audio',
            content: '🎤 Audio de voz',
          };
        }
        return {
          conversationId: conversation.id,
          senderRole: SenderRole.CUSTOMER,
          mediaType: m.mediaType,
          content: m.content,
        };
      }),
    });

    const previewText = buffered
      .map((m) => {
        if (m.mediaType === 'audio') return '🎤 Audio de voz';
        if (m.mediaType === 'image') return '📷 Imagen enviada';
        return m.content;
      })
      .join(' · ')
      .slice(0, 140);

    await this.notifications.emitAndPersist({
      tenantId,
      conversationId: conversation.id,
      channel,
      type: NotificationType.NEW_MESSAGE,
      title: `💬 Nuevo mensaje (${channel}): ${latestName || customerPhone}`,
      body: previewText,
      metadata: {
        customerPhone,
        customerName: latestName,
      },
    });

    if (
      conversation.state === ConversationState.HUMAN_TAKEOVER &&
      conversation.pausedUntil &&
      conversation.pausedUntil > new Date()
    ) {
      this.logger.debug(`Conversación ${conversation.id} en HUMAN_TAKEOVER, omitiendo respuesta bot.`);
      return;
    }

    const textMessages: string[] = [];
    const audioAttachments: Array<{ base64: string; mimetype: string }> = [];
    const imageAttachments: ImageAttachment[] = [];

    for (const msg of buffered) {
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
          textMessages.push(msg.content);
        }
      } else if (msg.mediaType === 'image') {
        try {
          const parsed = JSON.parse(msg.content) as {
            base64?: string;
            mimetype?: string;
            caption?: string;
          };
          if (parsed.base64) {
            imageAttachments.push({
              base64: parsed.base64,
              mimetype: parsed.mimetype ?? 'image/jpeg',
              caption: parsed.caption,
            });
          }
        } catch {}
      } else {
        textMessages.push(msg.content);
      }
    }

    const recentHistory = previousMessages
      .reverse()
      .filter((m) => m.mediaType === 'text')
      .map((m) => ({ role: m.senderRole, content: m.content }));

    const turn = await this.agentTurn.executeTurn({
      tenant,
      conversation,
      textMessages,
      audioAttachments,
      imageAttachments,
      recentHistory,
      dryRunHandoff: false,
    });

    this.logger.debug(
      `Turno ${channel} resuelto vía ${turn.resolvedBy} (${turn.intent}) en ${turn.latencyMs}ms para ${customerPhone}`,
    );

    if (turn.replyText) {
      await this.outboundQueue.add(
        'send-bot-reply',
        {
          tenantId,
          channel,
          recipient: customerPhone,
          text: turn.replyText,
          evolutionInstance,
        },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: true,
        },
      );

      await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderRole: SenderRole.BOT,
          mediaType: 'text',
          content: turn.replyText,
        },
      });
    }
  }
}
