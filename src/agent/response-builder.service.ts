import { Injectable } from '@nestjs/common';
import { CatalogMatch } from '../catalog/catalog-search.service';
import { VehicleContext } from '../handoff/handoff.service';

@Injectable()
export class ResponseBuilderService {
  buildMissingFieldsPrompt(vehicle: VehicleContext): string | null {
    if (!vehicle.part) {
      return '¡Buenas! Decime qué repuesto estás buscando y para qué auto (marca, modelo, año y motor) así te lo cotizo al toque.';
    }

    const missing: string[] = [];
    if (!vehicle.model && !vehicle.brand) missing.push('marca y modelo');
    if (!vehicle.year) missing.push('año');
    if (!vehicle.engine) missing.push('motor');

    if (missing.length === 0) return null;

    const autoLabel = [vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'el auto';
    return `¡Buenas! Para pasarte justo la que va para ${autoLabel}, ¿me confirmás ${missing.join(', ')}? (Si tenés el número de chasis o patente a mano, mejor).`;
  }

  buildCatalogReply(params: {
    vehicle: VehicleContext;
    matches: CatalogMatch[];
    showPrices: boolean;
  }): string {
    const autoLabel = [params.vehicle.brand, params.vehicle.model, params.vehicle.year, params.vehicle.engine]
      .filter(Boolean)
      .join(' ');

    if (!params.showPrices) {
      return `¡Perfecto! Ya anoté tu consulta de *${params.vehicle.part}* para *${autoLabel}*. Ahí se la paso al vendedor de mostrador para confirmarte stock y precio exacto.`;
    }

    const lines = params.matches.map((item) => {
      const brandLabel = item.partBrand ? ` (${item.partBrand})` : '';
      const stockNote =
        item.stockQty !== null && item.stockQty <= 0 ? ' — a pedir' : '';
      return `• *${item.rawDescription}*${brandLabel}: *$${item.finalPrice.toLocaleString('es-AR')}*${stockNote}`;
    });

    return [
      `Para *${autoLabel}* tenemos en lista:`,
      ...lines,
      '\n¿Querés que te separe alguna para retirar hoy o coordinamos envío?',
    ].join('\n');
  }

  buildNoMatchReply(vehicle: VehicleContext): string {
    const autoLabel = [vehicle.brand, vehicle.model, vehicle.year, vehicle.engine]
      .filter(Boolean)
      .join(' ');
    return `Recibido lo de *${vehicle.part}* para *${autoLabel}*. Ese código puntual lo tiene que confirmar el mostrador con catálogo/chasis; ya le pasé tu ficha al vendedor y te responde en un ratito.`;
  }
}
