import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEMO_ITEMS = [
  {
    sku: 'FR-PD72',
    rawDescription: 'PASTILLA FRENO DELANTERA VW GOL TREND / VOYAGE 1.6 8V 08/18',
    partBrand: 'Fras-le',
    basePrice: 34800,
    stockQty: 8,
  },
  {
    sku: 'CB-N254',
    rawDescription: 'PASTILLA FRENO DELANTERA VW GOL TREND 1.6 8V / SAVEIRO',
    partBrand: 'Cobreq',
    basePrice: 28500,
    stockQty: 5,
  },
  {
    sku: 'SKF-VKMA01259',
    rawDescription: 'KIT DISTRIBUCION + BOMBA AGUA VW GOL TREND 1.6 8V',
    partBrand: 'SKF',
    basePrice: 129000,
    stockQty: 3,
  },
  {
    sku: 'GT-K015649XS',
    rawDescription: 'KIT DISTRIBUCION VW AMAROK 2.0 TDI 2010/2022',
    partBrand: 'Gates',
    basePrice: 215000,
    stockQty: 4,
  },
  {
    sku: 'MH-OC90',
    rawDescription: 'FILTRO ACEITE CHEVROLET CORSA CLASSIC 1.4 / 1.6 8V',
    partBrand: 'Mahle',
    basePrice: 9200,
    stockQty: 20,
  },
  {
    sku: 'IND-B1218',
    rawDescription: 'MOTOR ARRANQUE BURRO CHEVROLET CORSA 1.4 1.6 8V 9 DIENTES',
    partBrand: 'Indiel',
    basePrice: 148000,
    stockQty: 2,
  },
  {
    sku: 'VAL-44021',
    rawDescription: 'FARO DELANTERO OPTICA IZQUIERDA FIAT CRONOS 1.3 2018/2024',
    partBrand: 'Valeo',
    basePrice: 164000,
    stockQty: 2,
  },
  {
    sku: 'MON-334890',
    rawDescription: 'AMORTIGUADOR DELANTERO TOYOTA HILUX 2.8 4X4 2016/2024',
    partBrand: 'Monroe',
    basePrice: 112000,
    stockQty: 6,
  },
];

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

  for (const item of DEMO_ITEMS) {
    await prisma.catalogItem.upsert({
      where: {
        tenantId_sku: {
          tenantId: tenant.id,
          sku: item.sku,
        },
      },
      update: {
        rawDescription: item.rawDescription,
        searchText: item.rawDescription.toLowerCase(),
        partBrand: item.partBrand,
        basePrice: item.basePrice,
        stockQty: item.stockQty,
      },
      create: {
        tenantId: tenant.id,
        sku: item.sku,
        rawDescription: item.rawDescription,
        searchText: item.rawDescription.toLowerCase(),
        partBrand: item.partBrand,
        basePrice: item.basePrice,
        stockQty: item.stockQty,
      },
    });
  }

  console.log(`Seed completado para tenant "${tenant.businessName}" (${DEMO_ITEMS.length} artículos).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
