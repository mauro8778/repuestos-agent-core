import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelType } from '@prisma/client';
import { Queue } from 'bullmq';
import { DebouncedTurnJob } from '../agent/agent.worker';

@Injectable()
export class DebounceProducer {
  private readonly debounceMs: number;

  constructor(
    @InjectQueue('agent-debounce') private readonly queue: Queue<DebouncedTurnJob>,
    config: ConfigService,
  ) {
    this.debounceMs = Number(config.get<string>('DEBOUNCE_MS') ?? 4500);
  }

  async scheduleTurn(payload: {
    tenantId: string;
    channel: ChannelType;
    customerPhone: string;
    evolutionInstance: string;
    bufferKey: string;
  }): Promise<void> {
    const jobId = `turn-${payload.tenantId}-${payload.channel}-${payload.customerPhone}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      await existing.remove();
    }

    await this.queue.add('process-turn', payload, {
      jobId,
      delay: this.debounceMs,
      removeOnComplete: true,
      removeOnFail: 50,
    });
  }
}
