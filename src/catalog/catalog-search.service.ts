import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeWorkshopTerms } from './synonyms';

export interface CatalogMatch {
  id: string;
  sku: string;
  rawDescription: string;
  partBrand: string | null;
  finalPrice: number;
  stockQty: number | null;
  score: number;
}

@Injectable()
export class CatalogSearchService implements OnModuleInit {
  private readonly logger = new Logger(CatalogSearchService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
      await this.prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS unaccent;`);
      await this.prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_catalog_items_search_trgm ON catalog_items USING gin (search_text gin_trgm_ops);`,
      );
    } catch (err) {
      this.logger.warn(`No se pudo inicializar índice pg_trgm (¿DB offline?): ${(err as Error).message}`);
    }
  }

  async searchBySkuOrCode(
    tenantId: string,
    rawCode: string,
    markupMultiplier: number,
    limit = 3,
  ): Promise<CatalogMatch[]> {
    const clean = rawCode.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean.length < 3) return [];

    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: string;
        sku: string;
        raw_description: string;
        part_brand: string | null;
        base_price: string;
        stock_qty: number | null;
        score: number;
      }>
    >(
      `
      SELECT
        id,
        sku,
        raw_description,
        part_brand,
        base_price::text,
        stock_qty,
        CASE
          WHEN regexp_replace(lower(sku), '[^a-z0-9]', '', 'g') = $2 THEN 1.0
          WHEN regexp_replace(lower(sku), '[^a-z0-9]', '', 'g') LIKE '%' || $2 || '%' THEN 0.9
          ELSE 0.75
        END::float8 AS score
      FROM catalog_items
      WHERE tenant_id = $1
        AND (
          regexp_replace(lower(sku), '[^a-z0-9]', '', 'g') LIKE '%' || $2 || '%'
          OR regexp_replace(lower(search_text), '[^a-z0-9]', '', 'g') LIKE '%' || $2 || '%'
        )
      ORDER BY score DESC, updated_at DESC
      LIMIT $3
      `,
      tenantId,
      clean,
      limit,
    );

    return rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      rawDescription: row.raw_description,
      partBrand: row.part_brand,
      finalPrice: Math.round(Number(row.base_price) * markupMultiplier),
      stockQty: row.stock_qty,
      score: Number(row.score),
    }));
  }

  async searchParts(
    tenantId: string,
    queryText: string,
    markupMultiplier: number,
    limit = 4,
    modelHint?: string | null,
    partHint?: string | null,
  ): Promise<CatalogMatch[]> {
    const cleanQuery = normalizeWorkshopTerms(queryText);
    if (!cleanQuery) return [];
    const cleanPart = partHint ? normalizeWorkshopTerms(partHint) : '';

    const modelToken = this.extractModelToken(modelHint);
    const fetchLimit = modelToken ? Math.max(limit * 3, 12) : limit;

    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: string;
        sku: string;
        raw_description: string;
        part_brand: string | null;
        base_price: string;
        stock_qty: number | null;
        score: number;
        part_score: number;
        search_text: string;
      }>
    >(
      `
      SELECT
        id,
        sku,
        raw_description,
        part_brand,
        base_price::text,
        stock_qty,
        search_text,
        similarity(unaccent(search_text), unaccent($2))::float8 AS score,
        CASE WHEN $5 = '' THEN 1.0 ELSE word_similarity(unaccent($5), unaccent(search_text)) END::float8 AS part_score
      FROM catalog_items
      WHERE tenant_id = $1
        AND (
          unaccent(search_text) % unaccent($2)
          OR unaccent(search_text) ILIKE '%' || unaccent($3) || '%'
        )
      ORDER BY score DESC
      LIMIT $4
      `,
      tenantId,
      cleanQuery,
      cleanQuery.split(' ').slice(0, 3).join('%'),
      fetchLimit,
      cleanPart,
    );

    const partMatchedRows = cleanPart
      ? rows.filter((row) => Number(row.part_score) >= 0.42)
      : rows;

    const ACCESSORY_WORDS = ['tope', 'fuelle', 'cazoleta', 'liquido', 'refrigerante', 'bulon'];
    const queryAsksAccessory = ACCESSORY_WORDS.some((w) => cleanQuery.includes(w));

    const mapped = partMatchedRows.map((row) => {
      const normalizedDesc = row.search_text.toLowerCase();
      const hasModel = modelToken ? normalizedDesc.includes(modelToken) : false;
      const isAccessoryForOtherQuery =
        !queryAsksAccessory &&
        ACCESSORY_WORDS.some((w) => normalizedDesc.includes(w));
      return {
        id: row.id,
        sku: row.sku,
        rawDescription: row.raw_description,
        partBrand: row.part_brand,
        finalPrice: Math.round(Number(row.base_price) * markupMultiplier),
        stockQty: row.stock_qty,
        score: Number(row.score) + (hasModel ? 0.35 : 0) - (isAccessoryForOtherQuery ? 0.4 : 0),
        hasModel,
        isAccessoryForOtherQuery,
      };
    });

    const modelFiltered =
      modelToken && mapped.some((m) => m.hasModel)
        ? mapped.filter((m) => m.hasModel)
        : mapped;

    const primaryFiltered = modelFiltered.some((m) => !m.isAccessoryForOtherQuery)
      ? modelFiltered.filter((m) => !m.isAccessoryForOtherQuery)
      : modelFiltered;

    return primaryFiltered
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ hasModel: _h, isAccessoryForOtherQuery: _a, ...rest }) => rest);
  }

  private extractModelToken(modelHint?: string | null): string | null {
    if (!modelHint) return null;
    const normalized = modelHint
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim();
    const first = normalized.split(/\s+/).find((w) => w.length >= 2);
    return first ?? null;
  }
}
