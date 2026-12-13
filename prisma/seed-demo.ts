import 'dotenv/config';
import { randomBytes, scryptSync } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { PrismaClient, UserRole } from '@prisma/client';
import { QUICK_INTENT_SEED_PHRASES } from '../src/intent-router/quick-intent-phrases.seed';
import { DEMO_CATALOG_ITEMS } from '../src/catalog/demo-catalog.data';
import { normalizeWorkshopTerms } from '../src/catalog/synonyms';

const prisma = new PrismaClient();

function hashDemoPassword(plain: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:16384:8:1:${salt}:${derived.toString('hex')}`;
}

function l2Normalize(values: number[]): number[] {
  let normSq = 0;
  for (const v of values) normSq += v * v;
  const norm = Math.sqrt(normSq) || 1;
  return values.map((v) => v / norm);
}

async function seedQuickIntentVectors(): Promise<number> {
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  if (!apiKey) {
    console.warn('GEMINI_API_KEY no definida: omitiendo seed de vectores en quick_intent_examples.');
    return 0;
  }

  const ai = new GoogleGenAI({ apiKey });
  const embeddingModel = process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001';

  const validKeys = new Set(QUICK_INTENT_SEED_PHRASES.map((p) => `${p.intent}::${p.phrase}`));
  const existingRows = await prisma.$queryRawUnsafe<
    Array<{ id: string; intent: string; phrase: string }>
  >(`SELECT id, intent, phrase FROM quick_intent_examples WHERE tenant_id IS NULL`);
  const staleIds = existingRows
    .filter((r) => !validKeys.has(`${r.intent}::${r.phrase}`))
    .map((r) => r.id);
  if (staleIds.length > 0) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM quick_intent_examples WHERE id = ANY($1::text[])`,
      staleIds,
    );
  }

  const BATCH_SIZE = 35;
  let count = 0;

  for (let i = 0; i < QUICK_INTENT_SEED_PHRASES.length; i += BATCH_SIZE) {
    const batch = QUICK_INTENT_SEED_PHRASES.slice(i, i + BATCH_SIZE);
    const response = await ai.models.embedContent({
      model: embeddingModel,
      contents: batch.map((b) => b.phrase),
      config: {
        outputDimensionality: 768,
        taskType: 'SEMANTIC_SIMILARITY',
      },
    });

    const embeddings = response.embeddings ?? [];
    for (let j = 0; j < batch.length; j++) {
      const item = batch[j];
      const vec = l2Normalize(embeddings[j]?.values ?? []);
      const vecLiteral = `[${vec.join(',')}]`;

      await prisma.$executeRawUnsafe(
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
      count++;
    }
  }

  return count;
}

async function main() {
  const tenant = await prisma.tenant.upsert({
    where: { evolutionInstance: 'repuestos-demo' },
    update: {},
    create: {
      businessName: 'Repuestos Demo GBA',
      evolutionInstance: 'repuestos-demo',
      ownerPhone: '5491133231465',
      sellerNotifyPhone: '5491133231465',
      markupMultiplier: 1.0,
      showPrices: true,
      address: 'Av. Mitre 1450, GBA (Mostrador y Retiros)',
      paymentMethods:
        'Efectivo, transferencia bancaria (alias), Mercado Pago, débito y crédito (3 y 6 cuotas).',
      shippingInfo:
        'Retiro inmediato por mostrador, envíos en el día por moto en CABA/GBA y despachos a todo el país por Via Cargo, Andreani o Correo Argentino.',
      excelMapping: {
        headerRow: 1,
        sku: 'A',
        description: 'B',
        brand: 'C',
        price: 'D',
        stock: 'E',
      },
    },
  });

  for (const item of DEMO_CATALOG_ITEMS) {
    const searchText = normalizeWorkshopTerms(`${item.rawDescription} ${item.partBrand} ${item.sku}`);
    await prisma.catalogItem.upsert({
      where: {
        tenantId_sku: {
          tenantId: tenant.id,
          sku: item.sku,
        },
      },
      update: {
        rawDescription: item.rawDescription,
        searchText,
        partBrand: item.partBrand,
        basePrice: item.basePrice,
        stockQty: item.stockQty,
      },
      create: {
        tenantId: tenant.id,
        sku: item.sku,
        rawDescription: item.rawDescription,
        searchText,
        partBrand: item.partBrand,
        basePrice: item.basePrice,
        stockQty: item.stockQty,
      },
    });
  }

  const adminHash = hashDemoPassword('AdminRepuestos2026!');
  const sellerHash = hashDemoPassword('VendedorRepuestos2026!');

  await prisma.user.upsert({
    where: { email: 'admin@repuestosdemo.com' },
    update: { tenantId: tenant.id, role: UserRole.ADMIN, active: true },
    create: {
      tenantId: tenant.id,
      email: 'admin@repuestosdemo.com',
      passwordHash: adminHash,
      fullName: 'Mauro Admin (Demo)',
      role: UserRole.ADMIN,
      whatsappPhone: '5491133231465',
    },
  });

  await prisma.user.upsert({
    where: { email: 'vendedor@repuestosdemo.com' },
    update: { tenantId: tenant.id, role: UserRole.SELLER, active: true },
    create: {
      tenantId: tenant.id,
      email: 'vendedor@repuestosdemo.com',
      passwordHash: sellerHash,
      fullName: 'Carlos Vendedor (Demo)',
      role: UserRole.SELLER,
      whatsappPhone: '5491133231465',
    },
  });

  const vectorCount = await seedQuickIntentVectors();

  console.log(
    `Seed completado para tenant "${tenant.businessName}": ${DEMO_CATALOG_ITEMS.length} artículos, 2 usuarios (Admin + Vendedor) y ${vectorCount} frases vectoriales.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
