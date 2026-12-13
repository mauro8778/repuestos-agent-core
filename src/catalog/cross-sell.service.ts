import { Injectable } from '@nestjs/common';
import { VehicleContext } from '../handoff/handoff.service';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogMatch } from './catalog-search.service';
import { normalizeWorkshopTerms } from './synonyms';

interface CrossSellTarget {
  term: string;
  universal?: boolean;
}

const CROSS_SELL_RULES: Array<{ trigger: string; targets: CrossSellTarget[] }> = [
  {
    trigger: 'amortiguador',
    targets: [
      { term: 'tope fuelle' },
      { term: 'cazoleta' },
      { term: 'espiral' },
    ],
  },
  {
    trigger: 'pastilla',
    targets: [
      { term: 'disco freno' },
      { term: 'liquido freno', universal: true },
    ],
  },
  {
    trigger: 'disco freno',
    targets: [
      { term: 'pastilla freno' },
      { term: 'liquido freno', universal: true },
    ],
  },
  {
    trigger: 'distribucion',
    targets: [
      { term: 'bomba agua' },
      { term: 'correa multicanal' },
      { term: 'refrigerante', universal: true },
    ],
  },
  {
    trigger: 'bomba agua',
    targets: [
      { term: 'termostato' },
      { term: 'manguera' },
      { term: 'refrigerante', universal: true },
    ],
  },
  {
    trigger: 'radiador',
    targets: [
      { term: 'termostato' },
      { term: 'manguera' },
      { term: 'refrigerante', universal: true },
    ],
  },
  {
    trigger: 'embrague',
    targets: [
      { term: 'ruleman empuje' },
      { term: 'crapodina' },
      { term: 'bombin' },
      { term: 'reten' },
    ],
  },
  {
    trigger: 'homocinetica',
    targets: [
      { term: 'fuelle' },
      { term: 'grasa', universal: true },
    ],
  },
  {
    trigger: 'semieje',
    targets: [
      { term: 'fuelle' },
      { term: 'grasa', universal: true },
    ],
  },
  {
    trigger: 'filtro aceite',
    targets: [
      { term: 'filtro aire' },
      { term: 'filtro combustible' },
      { term: 'filtro habitaculo' },
      { term: 'aceite motor', universal: true },
    ],
  },
  {
    trigger: 'bujia',
    targets: [
      { term: 'cable bujia' },
      { term: 'bobina' },
    ],
  },
  {
    trigger: 'bobina',
    targets: [
      { term: 'bujia' },
      { term: 'cable bujia' },
    ],
  },
  {
    trigger: 'junta tapa',
    targets: [
      { term: 'bulones' },
      { term: 'termostato' },
      { term: 'refrigerante', universal: true },
    ],
  },
  {
    trigger: 'parrilla',
    targets: [
      { term: 'rotula' },
      { term: 'bieleta' },
      { term: 'buje' },
    ],
  },
  {
    trigger: 'optica',
    targets: [{ term: 'lampara', universal: true }],
  },
  {
    trigger: 'faro',
    targets: [{ term: 'lampara', universal: true }],
  },
];

const KNOWN_VEHICLE_MODELS = [
  'hilux', 'sw4', 'corolla', 'etios', 'yaris',
  'gol', 'voyage', 'saveiro', 'suran', 'amarok', 'vento', 'bora', 'polo',
  'corsa', 'classic', 'celta', 'agile', 'onix', 'prisma', 'spin', 'cruze', 's10',
  'ranger', 'ecosport', 'focus', 'fiesta', 'ka', 'falcon',
  'cronos', 'argo', 'palio', 'siena', 'uno', 'mobi', 'toro', 'strada', 'fiorino',
  'kangoo', 'clio', 'sandero', 'logan', 'duster', 'oroch', 'kwid', 'fluence',
  '206', '207', '208', '307', '308', 'partner', 'berlingo', 'c3', 'c4',
  'frontier', 'march', 'versa', 'sentra', 'kicks', 'civic', 'fit', 'hrv', 'sprinter',
];

const UNIVERSAL_FLUID_HINTS = [
  'liquido freno',
  'liquido de freno',
  'refrigerante',
  'aceite motor',
  'grasa',
  'agua destilada',
  'lampara',
];

@Injectable()
export class CrossSellService {
  constructor(private readonly prisma: PrismaService) {}

  async findRelatedParts(params: {
    tenantId: string;
    vehicle: VehicleContext;
    primaryPart?: string | null;
    primaryMatches: CatalogMatch[];
    llmSuggestedTerms?: string[];
    markupMultiplier: number;
    maxSuggestions?: number;
  }): Promise<CatalogMatch[]> {
    const maxSuggestions = params.maxSuggestions ?? 3;
    const contextBlob = normalizeWorkshopTerms(
      [params.primaryPart, ...params.primaryMatches.map((m) => m.rawDescription)]
        .filter(Boolean)
        .join(' '),
    );

    const targets: CrossSellTarget[] = [];
    const seenTerms = new Set<string>();

    for (const rule of CROSS_SELL_RULES) {
      if (contextBlob.includes(rule.trigger)) {
        for (const t of rule.targets) {
          if (!seenTerms.has(t.term)) {
            seenTerms.add(t.term);
            targets.push(t);
          }
        }
      }
    }

    for (const rawTerm of params.llmSuggestedTerms ?? []) {
      const clean = normalizeWorkshopTerms(rawTerm);
      if (!clean || seenTerms.has(clean)) continue;
      seenTerms.add(clean);
      const isUniversal = UNIVERSAL_FLUID_HINTS.some((u) => clean.includes(u));
      targets.push({ term: clean, universal: isUniversal });
    }

    if (targets.length === 0) return [];

    const modelToken = this.extractModelToken(
      params.vehicle.model,
      params.primaryMatches.map((m) => m.rawDescription),
    );

    const excludeIds = new Set(params.primaryMatches.map((m) => m.id));
    const suggestions: CatalogMatch[] = [];

    for (const target of targets) {
      if (suggestions.length >= maxSuggestions) break;
      if (!target.universal && !modelToken) continue;

      const tokens = target.term
        .split(/\s+/)
        .filter((w) => w.length >= 3)
        .slice(0, 4);
      if (tokens.length === 0) continue;

      const sqlParams: unknown[] = [params.tenantId];
      const whereParts: string[] = [
        'tenant_id = $1',
        '(stock_qty IS NULL OR stock_qty > 0)',
      ];

      for (const tok of tokens) {
        sqlParams.push(`%${tok}%`);
        whereParts.push(`unaccent(search_text) ILIKE unaccent($${sqlParams.length})`);
      }

      if (!target.universal && modelToken) {
        sqlParams.push(`%${modelToken}%`);
        whereParts.push(`unaccent(search_text) ILIKE unaccent($${sqlParams.length})`);
      }

      if (excludeIds.size > 0) {
        sqlParams.push(Array.from(excludeIds));
        whereParts.push(`NOT (id = ANY($${sqlParams.length}::text[]))`);
      }

      const rows = await this.prisma.$queryRawUnsafe<
        Array<{
          id: string;
          sku: string;
          raw_description: string;
          part_brand: string | null;
          base_price: string;
          stock_qty: number | null;
        }>
      >(
        `
        SELECT id, sku, raw_description, part_brand, base_price::text, stock_qty
        FROM catalog_items
        WHERE ${whereParts.join(' AND ')}
        ORDER BY updated_at DESC
        LIMIT 1
        `,
        ...sqlParams,
      );

      for (const row of rows) {
        if (!excludeIds.has(row.id) && suggestions.length < maxSuggestions) {
          excludeIds.add(row.id);
          suggestions.push({
            id: row.id,
            sku: row.sku,
            rawDescription: row.raw_description,
            partBrand: row.part_brand,
            finalPrice: Math.round(Number(row.base_price) * params.markupMultiplier),
            stockQty: row.stock_qty,
            score: 0.9,
          });
        }
      }
    }

    return suggestions;
  }

  private extractModelToken(
    model?: string | null,
    fallbackDescriptions: string[] = [],
  ): string | null {
    if (model) {
      const normalized = model
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .trim();
      const first = normalized.split(/\s+/).find((w) => w.length >= 2);
      if (first) return first;
    }

    const joined = fallbackDescriptions
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    for (const known of KNOWN_VEHICLE_MODELS) {
      const re = new RegExp(`\\b${known}\\b`, 'i');
      if (re.test(joined)) return known;
    }
    return null;
  }
}
