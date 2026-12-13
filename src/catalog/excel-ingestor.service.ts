import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeWorkshopTerms } from './synonyms';

export interface ExcelColumnMapping {
  headerRow: number;
  sku: string;
  description: string;
  brand?: string;
  price: string;
  stock?: string;
}

interface ParsedCatalogItem {
  sku: string;
  rawDescription: string;
  searchText: string;
  partBrand: string | null;
  basePrice: number;
  stockQty: number | null;
}

@Injectable()
export class ExcelIngestorService {
  private readonly logger = new Logger(ExcelIngestorService.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingestFromBuffer(
    tenantId: string,
    buffer: Buffer,
    mapping: ExcelColumnMapping,
  ): Promise<{ processed: number; skipped: number }> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error('El archivo Excel no contiene hojas válidas');
    }

    const dedupBySku = new Map<string, ParsedCatalogItem>();
    let skipped = 0;

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber <= (mapping.headerRow ?? 1)) return;

      const sku = this.readCellString(row.getCell(mapping.sku).value);
      const description = this.readCellString(row.getCell(mapping.description).value);
      const price = this.readCellNumber(row.getCell(mapping.price).value);

      if (!sku || !description || price === null || price <= 0) {
        skipped++;
        return;
      }

      const brand = mapping.brand ? this.readCellString(row.getCell(mapping.brand).value) : null;
      const stock = mapping.stock ? this.readCellNumber(row.getCell(mapping.stock).value) : null;

      dedupBySku.set(sku, {
        sku,
        rawDescription: description,
        searchText: normalizeWorkshopTerms(`${description} ${brand ?? ''} ${sku}`),
        partBrand: brand || null,
        basePrice: price,
        stockQty: stock !== null ? Math.trunc(stock) : null,
      });
    });

    const items = Array.from(dedupBySku.values());
    const BULK_CHUNK_SIZE = 1000;

    for (let i = 0; i < items.length; i += BULK_CHUNK_SIZE) {
      const chunk = items.slice(i, i + BULK_CHUNK_SIZE);
      const params: unknown[] = [];
      const tuples: string[] = [];

      for (const item of chunk) {
        const base = params.length;
        params.push(
          randomUUID(),
          tenantId,
          item.sku,
          item.rawDescription,
          item.searchText,
          item.partBrand,
          item.basePrice,
          item.stockQty,
        );
        tuples.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}::numeric, $${base + 8}::integer, NOW())`,
        );
      }

      const sql = `
        INSERT INTO catalog_items (id, tenant_id, sku, raw_description, search_text, part_brand, base_price, stock_qty, updated_at)
        VALUES ${tuples.join(', ')}
        ON CONFLICT (tenant_id, sku) DO UPDATE SET
          raw_description = EXCLUDED.raw_description,
          search_text = EXCLUDED.search_text,
          part_brand = EXCLUDED.part_brand,
          base_price = EXCLUDED.base_price,
          stock_qty = EXCLUDED.stock_qty,
          updated_at = NOW()
      `;
      await this.prisma.$executeRawUnsafe(sql, ...params);
    }

    this.logger.log(`Tenant ${tenantId}: ${items.length} artículos sincronizados en bulk (${skipped} omitidos)`);
    return { processed: items.length, skipped };
  }

  private readCellString(val: ExcelJS.CellValue): string {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object' && 'text' in val) return String(val.text).trim();
    if (typeof val === 'object' && 'result' in val) return String(val.result ?? '').trim();
    return String(val).trim();
  }

  private readCellNumber(val: ExcelJS.CellValue): number | null {
    const raw = this.readCellString(val).replace(/\$/g, '').replace(/\./g, '').replace(',', '.');
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
}
