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

  async searchParts(
    tenantId: string,
    queryText: string,
    markupMultiplier: number,
    limit = 4,
  ): Promise<CatalogMatch[]> {
    const cleanQuery = normalizeWorkshopTerms(queryText);
    if (!cleanQuery) return [];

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
        similarity(unaccent(search_text), unaccent($2)) AS score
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
}
