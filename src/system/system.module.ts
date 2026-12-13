import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MetricsController } from './metrics.controller';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'agent-debounce' },
      { name: 'outbound-dispatch' },
      { name: 'excel-ingest' },
    ),
  ],
  controllers: [MetricsController],
})
export class SystemModule {}
