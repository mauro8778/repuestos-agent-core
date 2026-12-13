import { Injectable } from '@nestjs/common';
import { QuickIntentType } from './intent-router.types';
import { asksNewPartQuestion, hasPartOrVehicleSignal } from './vehicle-signal.guard';

interface RegexRule {
  intent: QuickIntentType;
  label: string;
  patterns: RegExp[];
}

const SHIPPING_OR_POLICY_QUESTION_RE =
  /^(puedo|se puede|hacen|realizan|cuanto (sale|cuesta|demora|tarda)|tienen envio|trabajan con)\b/;
const WAIT_OR_DECLINE_RE =
  /\b(no|aguantame|bancame|esperame|dejame|despues|mas tarde|consulto|pregunto|aviso|averiguo)\b/;
const SPECIFIC_ITEM_OR_QTY_RE =
  /\b([1-9]\d*|dos|tres|cuatro|cinco|par|pares|juego|juegos|solo|sola|solamente|unicamente|sin|sumame|agregame|tambien|cazoleta|tope|fuelle|amortiguador|kit|disco|pastilla|filtro|bomba|liquido|refrigerante)\b/;

const HUMAN_AGENT_PATTERNS = [
  /\b(hablar|comunicarme|chatear) con (un |una )?(vendedor|persona|humano|asesor|alguien)\b/,
  /\bpasame con (mostrador|ventas|un vendedor|una persona|alguien)\b/,
  /\b(atencion humana|quiero un vendedor|un vendedor por favor)\b/,
];

const CONFIRM_PURCHASE_PATTERNS = [
  /\b(separa|separalo|separala|separalos|separalas|separamel[oa]s?|separame|reserva|reservalo|reservala|reservalos|reservalas|reservamel[oa]s?|reservame|guardalo|guardala|guardalos|guardalas|guardamel[oa]s?|guardame)\b/,
  /^(dale |si |sisi |joya |bueno )?(lo|la|los|las) quiero\b/,
  /\bme (lo|la|los|las) llevo\b/,
  /\b(dame|quiero|me llevo|mandame|enviame|separa|separame) (todo|todos|todas|ambos|ambas|los dos|las dos|los tres|las tres|el combo|completo)\b/,
  /\b(lo|la|los|las) compro\b/,
  /\b(armame|confirmame|cerrame) el pedido\b/,
  /\b(para retirar(lo|la|los|las)?( hoy)?|paso (hoy )?a (retirar|buscar)(lo|la|los|las)?|retiro (hoy|por mostrador|por el local)|coordinamos (el )?envio|coordinemos (el )?envio|mandamelo|enviamelo)\b/,
  /\bpasame (el )?(alias|cbu|cvu|link de pago) para (pagar|transferir|senar|comprar)\b/,
];

const QUOTED_AFFIRMATIVE_PURCHASE_PATTERNS = [
  /^(si|sisi|dale|de una|joya|perfecto|bueno|listo)( (si|sisi|dale|todo|todos|todas|ambos|ambas|los dos|las dos|los tres|las tres|el combo|completo|por favor|porfa|gracias|retiro hoy|para retirar|para retirar hoy|paso hoy|paso a la tarde|coordinamos envio|coordinemos envio|con envio|mandamelo|separalo|separame))*$/,
  /^(todo|todos|el combo|completo|ambos|los dos|los tres|con envio|envio a domicilio)$/,
];

const FAQ_AND_CONVERSATION_RULES: RegexRule[] = [
  {
    intent: 'PAYMENT_METHODS',
    label: 'payment_methods',
    patterns: [
      /\b(formas|medios|metodos) de pago\b/,
      /\bcomo (se )?(paga|abona|pago|puede pagar)\b/,
      /\b(aceptan|reciben|toman|trabajan con) (mercado ?pago|mp|tarjeta|debito|credito|transferencia|qr|modo|cuenta dni|naranja|efectivo)\b/,
      /\b(cuotas|sin interes|plan z|ahora 3|ahora 6|descuento (en )?efectivo|alias|cbu|cvu)\b/,
    ],
  },
  {
    intent: 'INVOICE_FACTURA',
    label: 'invoice_factura',
    patterns: [
      /\b(hacen|emiten|dan|tienen) factura(s)?\b/,
      /\bfactura\s*[ab]\b/,
      /\b(consumidor final|responsable inscripto|monotributista|cuit)\b/,
    ],
  },
  {
    intent: 'WARRANTY_RETURNS',
    label: 'warranty_returns',
    patterns: [
      /\b(tienen|tiene|dan) garantia\b/,
      /\b(cambio|cambios|devolucion|devoluciones)\b/,
      /\bsi no (le )?(va|sirve|coincide|anda)\b/,
    ],
  },
  {
    intent: 'LOCATION_ADDRESS',
    label: 'location_address',
    patterns: [
      /\b(donde|en que (calle|zona|barrio|localidad)) (quedan|estan|queda|esta)\b/,
      /\b(cual es la |pasame la )?(direccion|ubicacion)\b/,
      /\bcomo llego\b/,
    ],
  },
  {
    intent: 'BUSINESS_HOURS',
    label: 'business_hours',
    patterns: [
      /\b(horarios|que horario|en que horario)\b/,
      /\ba que hora (abren|cierran|atienden|estan)\b/,
      /\bhasta que hora (estan|abren|atienden)\b/,
      /\b(abren|atienden|trabajan) (los )?(sabados?|domingos?|feriados?|hoy)\b/,
      /\bestan abiertos\b/,
    ],
  },
  {
    intent: 'SHIPPING_DELIVERY',
    label: 'shipping_delivery',
    patterns: [
      /\b(hacen|realizan) envios\b/,
      /\b(envian|mandan|despachan) (a domicilio|por moto|en el dia|al interior|por micro|por encomienda|via cargo|andreani|correo)\b/,
      /\bcuanto (sale|cuesta) el envio\b/,
      /\b(puedo|se puede) retirar (por|en) (el )?(local|mostrador|tienda)\b/,
    ],
  },
  {
    intent: 'BUY_HOW_TO',
    label: 'buy_how_to',
    patterns: [
      /\bcomo (hago|es|funciona) para comprar\b/,
      /\bcomo (les )?compro\b/,
      /\b(venden|atienden) al publico\b/,
      /\b(venta|venden) (a )?(particular|particulares|por menor|por mayor|mayorista)\b/,
      /^(quiero|necesito) comprar( un repuesto)?$/,
    ],
  },
  {
    intent: 'BOT_IDENTITY',
    label: 'bot_identity',
    patterns: [
      /\b(sos (un )?(bot|robot|ia|inteligencia artificial|maquina|automatico)|con quien (hablo|estoy hablando)|quien me (habla|atiende))\b/,
    ],
  },
  {
    intent: 'WRONG_NUMBER',
    label: 'wrong_number',
    patterns: [
      /\b(me equivoque de (numero|chat|contacto)|disculpa me equivoque|perdon era para otro|ya lo consegui gracias|no nada deja)\b/,
    ],
  },
  {
    intent: 'SMALL_TALK_STATUS',
    label: 'small_talk_status',
    patterns: [
      /^(hola |buenas |buen dia |buenas tardes |che )?(como (estas|andas|andan|va|venis|viene eso|te va|andamos)|todo (bien|tranqui|tranquilo|en orden)|que onda como (estas|andas|va))( vos| che| maestro| capo| jefe| amigo| hoy| por ahi)?$/,
    ],
  },
  {
    intent: 'SMALL_TALK_WAIT',
    label: 'small_talk_wait',
    patterns: [
      /^(dale |ok |bueno |joya )?(aguantame|bancame|esperame|dejame (ver|fijarme|preguntar|consultar)|despues (te )?(aviso|confirmo|escribo|digo)|ahi (me fijo|le pregunto|averiguo))( un (toque|cachito|minuto|ratito)| que (me fijo|le pregunto|consulto).*)?$/,
      /^(ok|dale|bueno|joya|listo|perfecto|genial|de una|entendido)( dale| joya| maestro| capo)?$/,
    ],
  },
  {
    intent: 'GREETING',
    label: 'pure_greeting',
    patterns: [
      /^(h+o+l+a+|b+u+e+n+a+s+|buen dia|buenos dias|buenas tardes|buenas noches|que tal)( (buen dia|buenos dias|buenas tardes|buenas noches|que tal))?( (maestro|jefe|capo|amigo|chicos|gente))?$/,
      /^(h+o+l+a+|b+u+e+n+a+s+) hay alguien$/,
    ],
  },
  {
    intent: 'THANKS_GOODBYE',
    label: 'thanks_goodbye',
    patterns: [
      /^(muchas |mil )?(gracias|grs)( (capo|maestro|genio|crack|amigo))?$/,
      /^(joya|dale|perfecto|barbaro|genial|buenisimo|ok)( muchas)? gracias$/,
      /^(cualquier cosa (te )?aviso|hasta luego|chau|nos vemos|saludos)$/,
    ],
  },
];

@Injectable()
export class RegexIntentService {
  match(
    normalizedText: string,
    hasActiveQuoteOrPart: boolean,
    isQuotedState = false,
  ): { intent: QuickIntentType; matchedPattern: string } | null {
    if (!normalizedText) return null;

    for (const pattern of HUMAN_AGENT_PATTERNS) {
      if (pattern.test(normalizedText)) {
        return { intent: 'HUMAN_AGENT', matchedPattern: `human:${pattern.source}` };
      }
    }

    const canConfirmPurchase =
      hasActiveQuoteOrPart &&
      !asksNewPartQuestion(normalizedText) &&
      !SHIPPING_OR_POLICY_QUESTION_RE.test(normalizedText) &&
      !SPECIFIC_ITEM_OR_QTY_RE.test(normalizedText);

    if (canConfirmPurchase) {
      for (const pattern of CONFIRM_PURCHASE_PATTERNS) {
        if (pattern.test(normalizedText)) {
          return {
            intent: 'CONFIRM_PURCHASE',
            matchedPattern: `purchase:${pattern.source}`,
          };
        }
      }

      if (isQuotedState && !WAIT_OR_DECLINE_RE.test(normalizedText)) {
        for (const pattern of QUOTED_AFFIRMATIVE_PURCHASE_PATTERNS) {
          if (pattern.test(normalizedText)) {
            return {
              intent: 'CONFIRM_PURCHASE',
              matchedPattern: `quoted_confirm:${pattern.source}`,
            };
          }
        }
      }
    }

    // Si menciona vehículo o repuesto o es una frase larga compleja, dejamos pasar a Capa 3 LLM
    const wordCount = normalizedText.split(' ').length;
    if (hasPartOrVehicleSignal(normalizedText) || wordCount > 16) {
      return null;
    }

    for (const rule of FAQ_AND_CONVERSATION_RULES) {
      for (const pattern of rule.patterns) {
        if (pattern.test(normalizedText)) {
          return { intent: rule.intent, matchedPattern: `${rule.label}:${pattern.source}` };
        }
      }
    }

    return null;
  }
}
