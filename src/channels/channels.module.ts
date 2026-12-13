import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { ChannelsController } from './channels.controller';
import { MetaMessagingClient } from './meta-messaging.client';
import { OutboundWorker } from './outbound.worker';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'outbound-dispatch' }),
    CatalogModule,
  ],
  controllers: [ChannelsController],
  providers: [MetaMessagingClient, OutboundWorker],
  exports: [MetaMessagingClient, BullModule],
})
export class ChannelsModule {}
