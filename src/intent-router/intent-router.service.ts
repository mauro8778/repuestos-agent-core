import { Injectable } from '@nestjs/common';
import { QuickRouteMatch } from './intent-router.types';
import { RegexIntentService } from './regex-intent.service';
import { normalizeIntentText } from './text-normalizer';
import { VectorIntentService } from './vector-intent.service';
import { asksNewPartQuestion, hasPartOrVehicleSignal } from './vehicle-signal.guard';

@Injectable()
export class IntentRouterService {
  constructor(
    private readonly regexIntent: RegexIntentService,
    private readonly vectorIntent: VectorIntentService,
  ) {}

  async routeQuickIntent(params: {
    textMessages: string[];
    hasAudio: boolean;
    hasImage?: boolean;
    tenantId: string;
    hasActiveQuoteOrPart: boolean;
    isQuotedState?: boolean;
  }): Promise<QuickRouteMatch> {
    const start = Date.now();

    if (params.hasAudio || params.hasImage || params.textMessages.length === 0) {
      return { matched: false, latencyMs: Date.now() - start, skippedReason: 'multimodal_or_empty' };
    }

    const joined = params.textMessages.join(' ').trim();
    const normalized = normalizeIntentText(joined);
    if (!normalized) {
      return { matched: false, latencyMs: Date.now() - start, skippedReason: 'empty_normalized' };
    }

    // Capa 1: Regex determinista (< 2 ms)
    const regexHit = this.regexIntent.match(
      normalized,
      params.hasActiveQuoteOrPart,
      Boolean(params.isQuotedState),
    );
    if (regexHit) {
      return {
        matched: true,
        layer: 'REGEX',
        intent: regexHit.intent,
        confidence: 1,
        matchedPattern: regexHit.matchedPattern,
        latencyMs: Date.now() - start,
      };
    }

    // Guardia de mensajes compuestos o consultas técnicas largas -> directo a Capa 3 LLM
    const wordCount = normalized.split(' ').length;
    if (hasPartOrVehicleSignal(normalized) || asksNewPartQuestion(normalized) || wordCount > 18) {
      return {
        matched: false,
        latencyMs: Date.now() - start,
        skippedReason: 'vehicle_or_part_signal',
      };
    }

    // Capa 2: Búsqueda vectorial semántica en pgvector
    const vectorHit = await this.vectorIntent.matchByVector(normalized, params.tenantId);
    if (vectorHit) {
      const intent =
        vectorHit.intent === 'CONFIRM_PURCHASE' && !params.hasActiveQuoteOrPart
          ? 'BUY_HOW_TO'
          : vectorHit.intent;

      return {
        matched: true,
        layer: 'VECTOR',
        intent,
        confidence: vectorHit.confidence,
        matchedPattern: vectorHit.matchedPhrase,
        latencyMs: Date.now() - start,
      };
    }

    return {
      matched: false,
      latencyMs: Date.now() - start,
      skippedReason: 'no_quick_match',
    };
  }
}
