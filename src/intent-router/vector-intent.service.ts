import { GoogleGenAI } from '@google/genai';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { QuickIntentType } from './intent-router.types';
import { QUICK_INTENT_SEED_PHRASES } from './quick-intent-phrases.seed';

export interface VectorIntentHit {
  intent: QuickIntentType;
  confidence: number;
  matchedPhrase: string;
}

@Injectable()
export class VectorIntentService implements OnModuleInit {
  private readonly logger = new Logger(VectorIntentService.name);
  private readonly ai: GoogleGenAI;
  private readonly embeddingModel: string;
  private readonly threshold: number;
  private readonly cache = new Map<string, number[]>();
  private readonly maxCacheEntries = 500;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const apiKey = config.get<string>('GEMINI_API_KEY') ?? '';
    this.ai = new GoogleGenAI({ apiKey });
    this.embeddingModel = config.get<string>('GEMINI_EMBEDDING_MODEL') ?? 'gemini-embedding-001';
    this.threshold = Number(config.get<string>('VECTOR_SIMILARITY_THRESHOLD') ?? 0.84);
  }

  onModuleInit(): void {
    void this.syncGlobalSeedPhrases().catch((err) => {
      this.logger.warn(`No se pudo sincronizar embeddings de quick_intent_examples al iniciar: ${(err as Error).message}`);
    });
  }

  async syncGlobalSeedPhrases(): Promise<{ inserted: number; total: number }> {
    const validKeys = new Set(QUICK_INTENT_SEED_PHRASES.map((p) => `${p.intent}::${p.phrase}`));
    const existingRows = await this.prisma.$queryRawUnsafe<
      Array<{ id: string; intent: string; phrase: string }>
    >(`SELECT id, intent, phrase FROM quick_intent_examples WHERE tenant_id IS NULL`);

    const staleIds = existingRows
      .filter((r) => !validKeys.has(`${r.intent}::${r.phrase}`))
      .map((r) => r.id);

    if (staleIds.length > 0) {
      await this.prisma.$executeRawUnsafe(
        `DELETE FROM quick_intent_examples WHERE id = ANY($1::text[])`,
        staleIds,
      );
    }

    const existingWithEmbedding = await this.prisma.$queryRawUnsafe<Array<{ phrase: string }>>(
      `SELECT phrase FROM quick_intent_examples WHERE tenant_id IS NULL AND embedding IS NOT NULL`,
    );
    const existingSet = new Set(existingWithEmbedding.map((r) => r.phrase));
    const missing = QUICK_INTENT_SEED_PHRASES.filter((item) => !existingSet.has(item.phrase));

    if (missing.length === 0) {
      return { inserted: 0, total: existingSet.size };
    }

    const BATCH_SIZE = 35;
    let inserted = 0;

    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      const batch = missing.slice(i, i + BATCH_SIZE);
      const vectors = await this.embedBatch(batch.map((b) => b.phrase));

      for (let j = 0; j < batch.length; j++) {
        const item = batch[j];
        const vecLiteral = this.toPgVectorLiteral(vectors[j]);
        await this.prisma.$executeRawUnsafe(
          `
          INSERT INTO quick_intent_examples (id, tenant_id, intent, phrase, embedding, created_at)
          VALUES (gen_random_uuid()::text, NULL, $1, $2, $3::vector, NOW())
          ON CONFLICT (intent, phrase)
          DO UPDATE SET embedding = EXCLUDED.embedding
          `,
          item.intent,
          item.phrase,
          vecLiteral,
        );
        inserted++;
      }
    }

    this.logger.log(`Sincronizadas ${inserted} frases vectoriales en quick_intent_examples.`);
    return { inserted, total: existingSet.size + inserted };
  }

  async matchByVector(normalizedText: string, tenantId: string): Promise<VectorIntentHit | null> {
    if (!normalizedText) return null;

    let queryVec = this.cache.get(normalizedText);
    if (!queryVec) {
      try {
        const [embedded] = await this.embedBatch([normalizedText]);
        queryVec = embedded;
        if (this.cache.size >= this.maxCacheEntries) {
          const oldestKey = this.cache.keys().next().value;
          if (oldestKey) this.cache.delete(oldestKey);
        }
        this.cache.set(normalizedText, queryVec);
      } catch (err) {
        this.logger.warn(`Error generando embedding en Capa 2: ${(err as Error).message}`);
        return null;
      }
    }

    const vecLiteral = this.toPgVectorLiteral(queryVec);
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{ intent: string; phrase: string; similarity: number }>
    >(
      `
      SELECT
        intent,
        phrase,
        (1 - (embedding <=> $1::vector))::float8 AS similarity
      FROM quick_intent_examples
      WHERE embedding IS NOT NULL
        AND (tenant_id IS NULL OR tenant_id = $2)
      ORDER BY embedding <=> $1::vector ASC
      LIMIT 3
      `,
      vecLiteral,
      tenantId,
    );

    if (rows.length === 0) return null;

    const top = rows[0];
    if (
      top.intent === 'QUOTE_PART' ||
      top.intent === 'OPEN_CONVERSATION' ||
      top.similarity < this.threshold
    ) {
      return null;
    }

    return {
      intent: top.intent as QuickIntentType,
      confidence: Number(top.similarity.toFixed(4)),
      matchedPhrase: top.phrase,
    };
  }

  private async embedBatch(texts: string[]): Promise<number[][]> {
    const response = await this.ai.models.embedContent({
      model: this.embeddingModel,
      contents: texts,
      config: {
        outputDimensionality: 768,
        taskType: 'SEMANTIC_SIMILARITY',
      },
    });

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== texts.length) {
      throw new Error(`Cantidad de embeddings inesperada: ${embeddings.length} vs ${texts.length}`);
    }

    return embeddings.map((entry) => this.l2Normalize(entry.values ?? []));
  }

  private l2Normalize(values: number[]): number[] {
    let normSq = 0;
    for (const v of values) normSq += v * v;
    const norm = Math.sqrt(normSq) || 1;
    return values.map((v) => v / norm);
  }

  private toPgVectorLiteral(values: number[]): string {
    return `[${values.join(',')}]`;
  }
}
