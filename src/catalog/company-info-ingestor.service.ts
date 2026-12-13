import { Injectable, Logger } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';

export interface CompanyExtraEntry {
  topic: string;
  detail: string;
}

export interface TenantCompanyInfo {
  invoiceInfo?: string;
  warrantyInfo?: string;
  buyHowToInfo?: string;
  extras?: CompanyExtraEntry[];
  updatedFromExcelAt?: string;
}

type CanonicalField =
  | 'businessName'
  | 'businessHours'
  | 'address'
  | 'paymentMethods'
  | 'shippingInfo'
  | 'invoiceInfo'
  | 'warrantyInfo'
  | 'buyHowToInfo';

@Injectable()
export class CompanyInfoIngestorService {
  private readonly logger = new Logger(CompanyInfoIngestorService.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingestFromBuffer(tenantId: string, buffer: Buffer): Promise<{
    updatedFields: string[];
    extrasCount: number;
    info: {
      businessName: string;
      businessHours: string;
      address: string;
      paymentMethods: string;
      shippingInfo: string;
      companyInfo: TenantCompanyInfo;
    };
  }> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error('El archivo Excel de empresa no contiene hojas válidas');
    }

    const rows: string[][] = [];
    sheet.eachRow((row) => {
      const cells: string[] = [];
      const colCount = Math.max(row.cellCount, 2);
      for (let c = 1; c <= colCount; c++) {
        cells.push(this.readCellString(row.getCell(c).value));
      }
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells);
      }
    });

    if (rows.length === 0) {
      throw new Error('El archivo Excel de empresa está vacío');
    }

    const pairs: Array<{ key: string; value: string }> = [];

    // Detectar formato tabla horizontal (fila 1 con >=3 encabezados conocidos y fila 2 con valores)
    const firstRowKnownCount = rows[0].filter((cell) => this.mapKeyToField(cell) !== null).length;
    if (rows.length >= 2 && firstRowKnownCount >= 3) {
      for (let c = 0; c < rows[0].length; c++) {
        const key = rows[0][c]?.trim();
        const value = rows[1][c]?.trim();
        if (key && value) {
          pairs.push({ key, value });
        }
      }
    } else {
      // Formato estándar vertical: Columna A = Tema / Campo, Columna B = Detalle / Respuesta
      for (let i = 0; i < rows.length; i++) {
        const key = rows[i][0]?.trim() ?? '';
        const value = rows[i][1]?.trim() ?? '';
        if (!key || !value) continue;
        if (i === 0 && this.isHeaderRow(key, value)) continue;
        pairs.push({ key, value });
      }
    }

    if (pairs.length === 0) {
      throw new Error(
        'No se encontraron filas válidas (usá Columna A: Campo/Tema y Columna B: Detalle/Valor).',
      );
    }

    const existingTenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
    });
    const prevCompanyInfo =
      (existingTenant.companyInfo as TenantCompanyInfo | null | undefined) ?? {};

    const tenantUpdate: {
      businessName?: string;
      businessHours?: string;
      address?: string;
      paymentMethods?: string;
      shippingInfo?: string;
    } = {};

    const nextCompanyInfo: TenantCompanyInfo = {
      invoiceInfo: prevCompanyInfo.invoiceInfo,
      warrantyInfo: prevCompanyInfo.warrantyInfo,
      buyHowToInfo: prevCompanyInfo.buyHowToInfo,
      extras: [],
      updatedFromExcelAt: new Date().toISOString(),
    };

    const updatedFields: string[] = [];
    const extras: CompanyExtraEntry[] = [];

    for (const { key, value } of pairs) {
      const canonical = this.mapKeyToField(key);
      if (canonical === 'businessName') {
        tenantUpdate.businessName = value;
        updatedFields.push('Nombre del local');
      } else if (canonical === 'businessHours') {
        tenantUpdate.businessHours = value;
        updatedFields.push('Horarios');
      } else if (canonical === 'address') {
        tenantUpdate.address = value;
        updatedFields.push('Dirección');
      } else if (canonical === 'paymentMethods') {
        tenantUpdate.paymentMethods = value;
        updatedFields.push('Formas de pago');
      } else if (canonical === 'shippingInfo') {
        tenantUpdate.shippingInfo = value;
        updatedFields.push('Envíos y retiros');
      } else if (canonical === 'invoiceInfo') {
        nextCompanyInfo.invoiceInfo = value;
        updatedFields.push('Facturación');
      } else if (canonical === 'warrantyInfo') {
        nextCompanyInfo.warrantyInfo = value;
        updatedFields.push('Garantía y cambios');
      } else if (canonical === 'buyHowToInfo') {
        nextCompanyInfo.buyHowToInfo = value;
        updatedFields.push('Cómo comprar');
      } else {
        extras.push({ topic: key, detail: value });
      }
    }

    nextCompanyInfo.extras = extras;

    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...tenantUpdate,
        companyInfo: nextCompanyInfo as object,
      },
    });

    this.logger.log(
      `Tenant ${tenantId}: Excel empresa procesado (${updatedFields.length} campos principales, ${extras.length} extras)`,
    );

    return {
      updatedFields,
      extrasCount: extras.length,
      info: {
        businessName: updated.businessName,
        businessHours: updated.businessHours,
        address: updated.address,
        paymentMethods: updated.paymentMethods,
        shippingInfo: updated.shippingInfo,
        companyInfo: nextCompanyInfo,
      },
    };
  }

  async buildTemplateBuffer(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Info Empresa');
    sheet.columns = [
      { header: 'Tema / Campo', key: 'topic', width: 28 },
      { header: 'Detalle / Respuesta del Local', key: 'detail', width: 78 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.addRows([
      { topic: 'Nombre del local', detail: 'Repuestos El Guri' },
      { topic: 'Horarios', detail: 'Lun a Vie 8:30 a 18:30 | Sáb 8:30 a 13:00 (corrido)' },
      { topic: 'Dirección', detail: 'Av. Mitre 1450, Avellaneda (Mostrador y Retiros)' },
      {
        topic: 'Formas de pago',
        detail: 'Efectivo (10% off), transferencia bancaria, Mercado Pago, débito y crédito 3 y 6 cuotas.',
      },
      {
        topic: 'Envíos y retiros',
        detail: 'Retiro inmediato por mostrador, moto en el día en CABA/GBA y despachos al interior por Via Cargo o Andreani.',
      },
      {
        topic: 'Facturación',
        detail: 'Emitimos Factura A y B (consumidor final, monotributo o responsable inscripto).',
      },
      {
        topic: 'Garantía y cambios',
        detail: '6 meses por fallas de fábrica. Cambios dentro de los 15 días con caja original sin uso.',
      },
      {
        topic: 'Cómo comprar',
        detail: 'Pasanos repuesto + marca, modelo, año y motor (o foto de cédula), confirmamos stock y coordinamos pago o retiro.',
      },
      {
        topic: 'Descuento a talleres',
        detail: '15% de descuento a mecánicos y talleres registrados presentando CUIT.',
      },
    ]);

    const arrBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrBuffer);
  }

  private normalizeKey(raw: string): string {
    return raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isHeaderRow(colA: string, colB: string): boolean {
    const a = this.normalizeKey(colA);
    const b = this.normalizeKey(colB);
    const headerKeys = ['campo', 'tema', 'dato', 'concepto', 'clave', 'atributo', 'item'];
    const headerVals = ['valor', 'detalle', 'respuesta', 'informacion', 'info', 'descripcion', 'respuesta del local'];
    return headerKeys.some((k) => a.includes(k)) && headerVals.some((v) => b.includes(v));
  }

  private mapKeyToField(rawKey: string): CanonicalField | null {
    const k = this.normalizeKey(rawKey);
    if (!k) return null;
    if (/(nombre|empresa|local|razon social|negocio)/.test(k)) return 'businessName';
    if (/(horario|horarios|apertura|cierran|abren|atencion)/.test(k)) return 'businessHours';
    if (/(direccion|ubicacion|domicilio|calle|donde quedan|zona|sucursal)/.test(k)) return 'address';
    if (/(pago|pagos|cobro|tarjeta|cuota|transferencia|alias|mercado pago|efectivo)/.test(k)) {
      return 'paymentMethods';
    }
    if (/(envio|envios|despacho|retiro|retiros|delivery|moto|encomienda|via cargo|andreani)/.test(k)) {
      return 'shippingInfo';
    }
    if (/(factura|facturacion|iva|cuit)/.test(k)) return 'invoiceInfo';
    if (/(garantia|cambio|cambios|devolucion|devoluciones)/.test(k)) return 'warrantyInfo';
    if (/(como comprar|metodologia|venta al publico|mayorista|minorista)/.test(k)) {
      return 'buyHowToInfo';
    }
    return null;
  }

  private readCellString(val: ExcelJS.CellValue): string {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object' && 'text' in val) return String(val.text).trim();
    if (typeof val === 'object' && 'result' in val) return String(val.result ?? '').trim();
    return String(val).trim();
  }
}
