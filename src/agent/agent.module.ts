import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { HandoffModule } from '../handoff/handoff.module';
import { AgentWorker } from './agent.worker';
import { ResponseBuilderService } from './response-builder.service';
import { SlotExtractorService } from './slot-extractor.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'agent-debounce' }),
    CatalogModule,
    HandoffModule,
  ],
  providers: [SlotExtractorService, ResponseBuilderService, AgentWorker],
})
export class AgentModule {}
