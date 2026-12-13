import { Injectable } from '@nestjs/common';
import { Tenant } from '@prisma/client';
import { TenantCompanyInfo } from '../catalog/company-info-ingestor.service';
import { VehicleContext } from '../handoff/handoff.service';
import { QuickIntentType } from './intent-router.types';

export interface QuickReplyResult {
  replyText: string;
  triggerHandoff?: {
    reason: string;
  };
}

@Injectable()
export class QuickReplyBuilderService {
  build(params: {
    intent: QuickIntentType;
    tenant: Pick<
      Tenant,
      'businessName' | 'businessHours' | 'address' | 'paymentMethods' | 'shippingInfo' | 'companyInfo'
    >;
    vehicleContext: VehicleContext;
    hasActiveQuoteOrPart: boolean;
    hasPriorMessages: boolean;
  }): QuickReplyResult {
    const { intent, tenant, hasActiveQuoteOrPart, hasPriorMessages } = params;
    const extraInfo = (tenant.companyInfo as TenantCompanyInfo | null | undefined) ?? {};

    switch (intent) {
      case 'GREETING':
        return {
          replyText: hasPriorMessages
            ? '¡Buenas! Acá estoy, decime nomás.'
            : `¡Hola! ¿Cómo andás? Acá estamos en *${tenant.businessName}*, contame en qué te puedo ayudar.`,
        };

      case 'SMALL_TALK_STATUS':
        return {
          replyText: '¡Todo tranquilo por suerte, acá firme! ¿Vos cómo andás?',
        };

      case 'SMALL_TALK_WAIT':
        return {
          replyText: '¡Dale, tranqui! Fijate sin apuro y cuando quieras me escribís por acá.',
        };

      case 'BOT_IDENTITY':
        return {
          replyText: `Soy el asistente virtual de *${tenant.businessName}*. Estoy para charlar o sacarte dudas rápidas, y cuando necesites hablar con uno de los chicos del mostrador te paso directo con ellos.`,
        };

      case 'WRONG_NUMBER':
        return {
          replyText: '¡No pasa nada, quedate tranqui! Que tengas muy buen día.',
        };

      case 'CONFIRM_PURCHASE':
        if (!hasActiveQuoteOrPart) {
          return {
            replyText:
              '¡Genial! Para armarte el pedido, decime primero qué repuesto necesitás y para qué auto (marca, modelo, año y motor).',
          };
        }
        return {
          replyText:
            '¡Listo! Ya le pasé tu pedido al vendedor de mostrador para separarlo y coordinar el pago y la entrega.',
          triggerHandoff: {
            reason: 'Cliente listo para cerrar compra',
          },
        };

      case 'HUMAN_AGENT':
        return {
          replyText:
            '¡Dale! Ahí le aviso a un vendedor del mostrador para que te atienda directo por acá en un ratito.',
          triggerHandoff: {
            reason: 'Cliente solicitó atención humana',
          },
        };

      case 'PAYMENT_METHODS':
        return {
          replyText: `💳 *Formas de pago:* ${tenant.paymentMethods}`,
        };

      case 'SHIPPING_DELIVERY':
        return {
          replyText: `🚚 *Envíos y retiros:* ${tenant.shippingInfo}`,
        };

      case 'BUSINESS_HOURS':
        return {
          replyText: `🕒 *Horarios de atención:* ${tenant.businessHours}.`,
        };

      case 'LOCATION_ADDRESS':
        return {
          replyText: `📍 *Dónde estamos:* ${tenant.address}. Horario: ${tenant.businessHours}.`,
        };

      case 'BUY_HOW_TO':
        return {
          replyText:
            extraInfo.buyHowToInfo?.trim() ||
            'Vendemos al público y a talleres. Pasame el repuesto + marca, modelo, año y motor del auto (o foto de la cédula verde), te confirmamos stock y precio y coordinamos retiro por mostrador o envío.',
        };

      case 'INVOICE_FACTURA':
        return {
          replyText: extraInfo.invoiceInfo?.trim()
            ? `🧾 *Facturación:* ${extraInfo.invoiceInfo.trim()}`
            : '🧾 Emitimos *Factura A y B* (consumidor final, monotributo o responsable inscripto). Si necesitás Factura A, pasanos tu CUIT al confirmar el pedido.',
        };

      case 'WARRANTY_RETURNS':
        return {
          replyText: extraInfo.warrantyInfo?.trim()
            ? `🔄 *Garantía y cambios:* ${extraInfo.warrantyInfo.trim()}`
            : '🔄 Todos los repuestos tienen *garantía por fallas de fabricación*. Si el repuesto no le va al vehículo y está sin uso en su caja original, lo cambiamos o revisamos por mostrador.',
        };

      case 'THANKS_GOODBYE':
        return {
          replyText: '¡De nada! Que andes muy bien, cualquier cosa acá estamos. ¡Saludos!',
        };
    }
  }
}
