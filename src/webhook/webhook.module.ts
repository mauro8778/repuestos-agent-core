import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { DebounceProducer } from './debounce.producer';
import { WebhookController } from './webhook.controller';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'agent-debounce' }),
    CatalogModule,
  ],
  controllers: [WebhookController],
  providers: [DebounceProducer],
})
export class WebhookModule {}
