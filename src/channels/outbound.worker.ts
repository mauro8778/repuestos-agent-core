import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ChannelType } from '@prisma/client';
import { Job } from 'bullmq';
import { EvolutionClient } from '../evolution/evolution.client';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../security/crypto.service';
import { MetaMessagingClient } from './meta-messaging.client';

export interface OutboundDispatchJob {
  tenantId: string;
  channel: ChannelType;
  recipient: string;
  text: string;
  evolutionInstance?: string;
  socialChannelId?: string;
}

@Processor('outbound-dispatch', {
  concurrency: Number(process.env.BULL_OUTBOUND_CONCURRENCY ?? 40),
  limiter: {
    max: 150,
    duration: 1000,
  },
})
export class OutboundWorker extends WorkerHost {
  private readonly logger = new Logger(OutboundWorker.name);

  constructor(
    private readonly evolution: EvolutionClient,
    private readonly meta: MetaMessagingClient,
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {
    super();
  }

  async process(job: Job<OutboundDispatchJob>): Promise<void> {
    const { channel, recipient, text, evolutionInstance, tenantId } = job.data;

    if (channel === ChannelType.WHATSAPP) {
      if (!evolutionInstance) {
        throw new Error('evolutionInstance faltante para envío WhatsApp');
      }
      await this.evolution.sendText(evolutionInstance, recipient, text, { humanDelay: true });
      return;
    }

    if (channel === ChannelType.INSTAGRAM || channel === ChannelType.FACEBOOK) {
      const social = await this.prisma.socialChannel.findFirst({
        where: { tenantId, platform: channel, status: 'CONNECTED' },
      });
      if (!social) {
        this.logger.warn(`Sin canal ${channel} conectado para tenant ${tenantId}`);
        return;
      }

      const rawCreds = this.crypto.decryptSecret(social.encryptedCredentials);
      const parsed = JSON.parse(rawCreds) as { accessToken?: string };
      if (!parsed.accessToken) {
        this.logger.warn(
          `Canal ${channel} (${social.displayName}) guardado en bóveda sin Page Access Token oficial; omitiendo envío Graph API.`,
        );
        return;
      }

      await this.meta.sendDirectMessage(channel, recipient, text, parsed.accessToken);
    }
  }
}
