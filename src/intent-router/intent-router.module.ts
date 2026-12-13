import { Module } from '@nestjs/common';
import { IntentRouterService } from './intent-router.service';
import { QuickReplyBuilderService } from './quick-reply-builder.service';
import { RegexIntentService } from './regex-intent.service';
import { VectorIntentService } from './vector-intent.service';

@Module({
  providers: [
    RegexIntentService,
    VectorIntentService,
    QuickReplyBuilderService,
    IntentRouterService,
  ],
  exports: [
    IntentRouterService,
    QuickReplyBuilderService,
    VectorIntentService,
  ],
})
export class IntentRouterModule {}
