import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { HandoffModule } from '../handoff/handoff.module';
import { IntentRouterModule } from '../intent-router/intent-router.module';
import { AgentTurnService } from './agent-turn.service';
import { AgentWorker } from './agent.worker';
import { ResponseBuilderService } from './response-builder.service';
import { SlotExtractorService } from './slot-extractor.service';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'agent-debounce' },
      { name: 'outbound-dispatch' },
    ),
    CatalogModule,
    HandoffModule,
    IntentRouterModule,
  ],
  providers: [SlotExtractorService, ResponseBuilderService, AgentTurnService, AgentWorker],
  exports: [SlotExtractorService, ResponseBuilderService, AgentTurnService],
})
export class AgentModule {}
