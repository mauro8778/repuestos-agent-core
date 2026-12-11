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

    const items: Array<{
      sku: string;
      rawDescription: string;
      searchText: string;
      partBrand: string | null;
      basePrice: number;
      stockQty: number | null;
    }> = [];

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

      items.push({
        sku,
        rawDescription: description,
        searchText: normalizeWorkshopTerms(`${description} ${brand ?? ''} ${sku}`),
        partBrand: brand || null,
        basePrice: price,
        stockQty: stock !== null ? Math.trunc(stock) : null,
      });
    });

    const BATCH_SIZE = 250;
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE);
      await this.prisma.$transaction(
        batch.map((item) =>
          this.prisma.catalogItem.upsert({
            where: { tenantId_sku: { tenantId, sku: item.sku } },
            update: {
              rawDescription: item.rawDescription,
              searchText: item.searchText,
              partBrand: item.partBrand,
              basePrice: item.basePrice,
              stockQty: item.stockQty,
            },
            create: {
              tenantId,
              sku: item.sku,
              rawDescription: item.rawDescription,
              searchText: item.searchText,
              partBrand: item.partBrand,
              basePrice: item.basePrice,
              stockQty: item.stockQty,
            },
          }),
        ),
      );
    }

    this.logger.log(`Tenant ${tenantId}: ${items.length} artículos sincronizados (${skipped} omitidos)`);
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
