import { Injectable } from '@nestjs/common';
import { CatalogMatch } from '../catalog/catalog-search.service';
import { VehicleContext } from '../handoff/handoff.service';

export interface PartSearchGroup {
  requestedName: string;
  qty: number;
  matches: CatalogMatch[];
  relatedMatches: CatalogMatch[];
}

@Injectable()
export class ResponseBuilderService {
  buildMissingFieldsPrompt(
    vehicle: VehicleContext,
    imageObservation?: string | null,
    imageAnalysisType?: string | null,
  ): string | null {
    const obsPrefix = imageObservation ? `🔎 ${imageObservation}\n\n` : '';

    if (!vehicle.part) {
      if (imageAnalysisType === 'VIN_OR_CEDULA' || vehicle.vinOrPlate || vehicle.model || vehicle.brand) {
        const autoDetails = [
          vehicle.brand,
          vehicle.model,
          vehicle.year,
          vehicle.engine,
          vehicle.vinOrPlate ? `Chasis/Patente: ${vehicle.vinOrPlate}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return `${obsPrefix}🪪 ¡Perfecto! Tomé los datos del vehículo (*${autoDetails}*). Decime qué repuesto estás buscando y te lo cotizo al toque.`;
      }
      return `${obsPrefix}¡Buenas! Decime qué repuesto estás buscando y para qué auto (marca, modelo, año y motor) así te lo cotizo al toque.`;
    }

    // Si ya tenemos chasis/patente + modelo o marca, consideramos el vehículo suficientemente identificado
    if (vehicle.vinOrPlate && (vehicle.model || vehicle.brand)) {
      return null;
    }

    const missing: string[] = [];
    if (!vehicle.model && !vehicle.brand) missing.push('marca y modelo');
    if (!vehicle.year) missing.push('año');
    if (!vehicle.engine) missing.push('motor');

    if (missing.length === 0) return null;

    if (!vehicle.model && !vehicle.brand) {
      return `${obsPrefix}Para pasarte justo el *${vehicle.part}* que va para tu vehículo, ¿me pasás *marca, modelo, año y motor*? (Si tenés el número de chasis o foto de la cédula, también me sirve).`;
    }

    const autoLabel = [vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'el auto';
    return `${obsPrefix}Para pasarte justo el que va para *${autoLabel}* (${vehicle.part}), ¿me confirmás *${missing.join(', ')}*? (Si tenés el número de chasis o foto de la cédula, también me sirve).`;
  }

  buildCatalogReply(params: {
    vehicle: VehicleContext;
    matches: CatalogMatch[];
    relatedMatches?: CatalogMatch[];
    showPrices: boolean;
    imageObservation?: string | null;
    qty?: number;
  }): string {
    const qty = params.qty && params.qty > 1 ? params.qty : 1;
    const obsPrefix = params.imageObservation ? `🔎 ${params.imageObservation}\n\n` : '';
    const autoLabel = [params.vehicle.brand, params.vehicle.model, params.vehicle.year, params.vehicle.engine]
      .filter(Boolean)
      .join(' ');
    const targetHeader = autoLabel
      ? `Para *${autoLabel}*${qty > 1 ? ` (x${qty} u.)` : ''} tenemos en lista:`
      : `Encontramos en tu catálogo${qty > 1 ? ` (x${qty} u.)` : ''}:`;

    if (!params.showPrices) {
      return `${obsPrefix}¡Perfecto! Ya anoté tu consulta de *${qty > 1 ? `${qty}x ` : ''}${params.vehicle.part}* para *${autoLabel || 'tu vehículo'}*. Ahí se la paso al vendedor de mostrador para confirmarte stock y precio exacto.`;
    }

    const lines = params.matches.map((item) => {
      const brandLabel = item.partBrand ? ` (${item.partBrand})` : '';
      const stockNote =
        item.stockQty !== null && item.stockQty <= 0
          ? ' — a pedir'
          : item.stockQty !== null && item.stockQty < qty
            ? ` — stock en lista: ${item.stockQty} u.`
            : '';
      const priceLabel =
        qty > 1
          ? `*$${item.finalPrice.toLocaleString('es-AR')}* c/u (x${qty} = *$${(item.finalPrice * qty).toLocaleString('es-AR')}*)`
          : `*$${item.finalPrice.toLocaleString('es-AR')}*`;
      return `• *${item.rawDescription}*${brandLabel}: ${priceLabel}${stockNote}`;
    });

    const relatedLines =
      params.relatedMatches && params.relatedMatches.length > 0
        ? [
            `\n💡 *Para completar el cambio${qty > 1 ? ` (x${qty} u. c/u)` : ''}, también tenemos en stock para tu vehículo:*`,
            ...params.relatedMatches.map((rel) => {
              const relBrand = rel.partBrand ? ` (${rel.partBrand})` : '';
              const relPrice =
                qty > 1
                  ? `*$${rel.finalPrice.toLocaleString('es-AR')}* c/u (x${qty} = *$${(rel.finalPrice * qty).toLocaleString('es-AR')}*)`
                  : `*$${rel.finalPrice.toLocaleString('es-AR')}*`;
              return `• *${rel.rawDescription}*${relBrand}: ${relPrice}`;
            }),
          ]
        : [];

    return [
      `${obsPrefix}${targetHeader}`,
      ...lines,
      ...relatedLines,
      '\n¿Querés que te separe alguno para retirar hoy o coordinamos envío?',
    ].join('\n');
  }

  buildNoMatchReply(vehicle: VehicleContext, imageObservation?: string | null): string {
    const obsPrefix = imageObservation ? `🔎 ${imageObservation}\n\n` : '';
    const autoLabel = [vehicle.brand, vehicle.model, vehicle.year, vehicle.engine]
      .filter(Boolean)
      .join(' ');
    return `${obsPrefix}No me figura cargado en la lista directa *${vehicle.part}*${autoLabel ? ` para *${autoLabel}*` : ''}.\nYa le avisé a un vendedor del mostrador para que te confirme disponibilidad y precio en un ratito.\nSi necesitás consultar por otro repuesto mientras tanto, decime nomás.`;
  }

  buildMultiPartReply(params: {
    vehicle: VehicleContext;
    groups: PartSearchGroup[];
    showPrices: boolean;
    imageObservation?: string | null;
  }): string {
    const obsPrefix = params.imageObservation ? `🔎 ${params.imageObservation}\n\n` : '';
    const autoLabel = [params.vehicle.brand, params.vehicle.model, params.vehicle.year, params.vehicle.engine]
      .filter(Boolean)
      .join(' ');

    if (!params.showPrices) {
      const requestedList = params.groups
        .map((g) => `• ${g.qty > 1 ? `${g.qty}x ` : ''}${g.requestedName}`)
        .join('\n');
      return `${obsPrefix}¡Perfecto! Ya anoté tu pedido para *${autoLabel || 'tu vehículo'}*:\n${requestedList}\nAhí se lo paso al vendedor de mostrador para confirmarte stock y precios exactos.`;
    }

    const foundGroups = params.groups.filter((g) => g.matches.length > 0);
    const missingGroups = params.groups.filter((g) => g.matches.length === 0);

    if (foundGroups.length === 0) {
      const missingText = missingGroups.map((g) => g.requestedName).join(', ');
      return this.buildNoMatchReply(
        { ...params.vehicle, part: missingText || params.vehicle.part },
        params.imageObservation,
      );
    }

    const sections: string[] = [];
    sections.push(
      autoLabel
        ? `${obsPrefix}Para *${autoLabel}* te paso lo que encontré:`
        : `${obsPrefix}Esto es lo que encontré en catálogo:`,
    );

    for (const g of foundGroups) {
      sections.push(`\n🔹 *${g.requestedName.toUpperCase()}*${g.qty > 1 ? ` (x${g.qty})` : ''}:`);
      for (const item of g.matches) {
        const brandLabel = item.partBrand ? ` (${item.partBrand})` : '';
        const stockNote = item.stockQty !== null && item.stockQty <= 0 ? ' — a pedir' : '';
        const pricePart =
          g.qty > 1
            ? `*$${item.finalPrice.toLocaleString('es-AR')}* c/u (x${g.qty} = *$${(item.finalPrice * g.qty).toLocaleString('es-AR')}*)`
            : `*$${item.finalPrice.toLocaleString('es-AR')}*`;
        sections.push(`• *${item.rawDescription}*${brandLabel}: ${pricePart}${stockNote}`);
      }

      if (g.relatedMatches.length > 0) {
        sections.push('  💡 *Complementarios en stock para esta pieza:*');
        for (const rel of g.relatedMatches) {
          const relBrand = rel.partBrand ? ` (${rel.partBrand})` : '';
          const relPrice =
            g.qty > 1
              ? `*$${rel.finalPrice.toLocaleString('es-AR')}* c/u (x${g.qty} = *$${(rel.finalPrice * g.qty).toLocaleString('es-AR')}*)`
              : `*$${rel.finalPrice.toLocaleString('es-AR')}*`;
          sections.push(`  • *${rel.rawDescription}*${relBrand}: ${relPrice}`);
        }
      }
    }

    if (missingGroups.length > 0) {
      sections.push('\n❌ *No me figuran en lista directa (ya le avisé al mostrador para confirmarte):*');
      for (const m of missingGroups) {
        sections.push(`• ${m.qty > 1 ? `${m.qty}x ` : ''}${m.requestedName}`);
      }
    }

    sections.push('\n¿Querés que te separe alguno (o todo lo disponible) para retirar hoy o coordinamos envío?');
    return sections.join('\n');
  }
}
