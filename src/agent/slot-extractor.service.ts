import { GoogleGenAI } from '@google/genai';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { TenantCompanyInfo } from '../catalog/company-info-ingestor.service';
import { VehicleContext } from '../handoff/handoff.service';

const SlotExtractionSchema = z.object({
  intent: z.enum(['QUOTE_PART', 'CONFIRM_PURCHASE', 'CONVERSATION', 'FAQ_STORE']),
  isNewVehicle: z.boolean().optional(),
  brand: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  year: z.string().nullable().optional(),
  engine: z.string().nullable().optional(),
  part: z.string().nullable().optional(),
  requestedParts: z
    .array(
      z.object({
        name: z.string(),
        qty: z.number().int().min(1).max(99).optional(),
      }),
    )
    .nullable()
    .optional(),
  vinOrPlate: z.string().nullable().optional(),
  detectedSkuOrOem: z.string().nullable().optional(),
  detectedPartBrand: z.string().nullable().optional(),
  imageAnalysisType: z
    .enum(['BROKEN_PART', 'PART_BOX_OR_CODE', 'VIN_OR_CEDULA', 'OTHER_IMAGE'])
    .nullable()
    .optional(),
  imageObservation: z.string().nullable().optional(),
  suggestedRelatedParts: z.array(z.string()).nullable().optional(),
  confirmedItems: z
    .array(
      z.object({
        skuOrName: z.string(),
        qty: z.number().int().min(1).max(99).optional(),
      }),
    )
    .nullable()
    .optional(),
  conversationalReply: z.string().nullable().optional(),
  transcribedText: z.string().nullable().optional(),
});

export type SlotExtractionResult = z.infer<typeof SlotExtractionSchema>;

export interface ConversationTurnMessage {
  role: 'CUSTOMER' | 'BOT' | 'SELLER' | 'OWNER';
  content: string;
}

export interface ImageAttachment {
  base64: string;
  mimetype: string;
  caption?: string;
}

@Injectable()
export class SlotExtractorService {
  private readonly logger = new Logger(SlotExtractorService.name);
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('GEMINI_API_KEY') ?? '';
    this.ai = new GoogleGenAI({ apiKey });
    this.model = config.get<string>('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  }

  async extract(params: {
    textMessages: string[];
    audioAttachments: Array<{ base64: string; mimetype: string }>;
    imageAttachments?: ImageAttachment[];
    previousContext: VehicleContext;
    recentHistory?: ConversationTurnMessage[];
    businessName?: string;
    companyProfile?: {
      businessHours?: string;
      address?: string;
      paymentMethods?: string;
      shippingInfo?: string;
      companyInfo?: unknown;
    };
  }): Promise<SlotExtractionResult> {
    const historyLines = (params.recentHistory ?? [])
      .map((m) => `${m.role === 'CUSTOMER' ? 'Cliente' : 'Asistente'}: ${m.content}`)
      .join('\n');

    const storeName = params.businessName ?? 'la casa de repuestos';
    const hasImages = (params.imageAttachments?.length ?? 0) > 0;
    const extra = (params.companyProfile?.companyInfo as TenantCompanyInfo | null | undefined) ?? {};
    const companyLines = [
      params.companyProfile?.businessHours ? `- Horarios: ${params.companyProfile.businessHours}` : null,
      params.companyProfile?.address ? `- Dirección: ${params.companyProfile.address}` : null,
      params.companyProfile?.paymentMethods ? `- Formas de pago: ${params.companyProfile.paymentMethods}` : null,
      params.companyProfile?.shippingInfo ? `- Envíos y retiros: ${params.companyProfile.shippingInfo}` : null,
      extra.invoiceInfo ? `- Facturación: ${extra.invoiceInfo}` : null,
      extra.warrantyInfo ? `- Garantía y cambios: ${extra.warrantyInfo}` : null,
      extra.buyHowToInfo ? `- Cómo comprar: ${extra.buyHowToInfo}` : null,
      ...(extra.extras ?? []).map((e) => `- ${e.topic}: ${e.detail}`),
    ]
      .filter(Boolean)
      .join('\n');

    const prompt = `Sos el asistente virtual de ${storeName} (casa de repuestos automotores en Argentina).
Hablás en argentino natural (voseo), corto y amable, como alguien real del mostrador.

${companyLines ? `Información oficial del local (usala para responder dudas de la empresa):\n${companyLines}\n` : ''}Historial reciente de la charla:
${historyLines || '(inicio de conversación)'}

Contexto vehicular previo: ${JSON.stringify(params.previousContext)}
Mensaje nuevo del cliente: ${params.textMessages.join('\n') || (hasImages ? '(envió imagen)' : '(solo audio)')}

Devolvé ÚNICAMENTE un JSON válido con esta estructura exacta:
{
  "intent": "QUOTE_PART" | "CONFIRM_PURCHASE" | "CONVERSATION" | "FAQ_STORE",
  "isNewVehicle": boolean,
  "brand": string | null,
  "model": string | null,
  "year": string | null,
  "engine": string | null,
  "part": string | null,
  "requestedParts": [{ "name": string, "qty": number }] | null,
  "vinOrPlate": string | null,
  "detectedSkuOrOem": string | null,
  "detectedPartBrand": string | null,
  "imageAnalysisType": "BROKEN_PART" | "PART_BOX_OR_CODE" | "VIN_OR_CEDULA" | "OTHER_IMAGE" | null,
  "imageObservation": string | null,
  "suggestedRelatedParts": string[] | null,
  "confirmedItems": [{ "skuOrName": string, "qty": number }] | null,
  "conversationalReply": string | null,
  "transcribedText": string | null
}

Reglas CRÍTICAS:
1. "CONVERSATION": Usalo si el cliente está charlando, siguiendo un hilo de conversación, haciendo comentarios casuales, pidiendo consejos generales de mecánica/mantenimiento SIN pedir precio ni stock (ej: "cada cuánto se cambia la correa?", "qué opinás de X?"), o pidiendo cosas fuera de tema (ej: "armame un componente en React").
   - En "conversationalReply" escribí una respuesta natural de 1 a 3 oraciones siguiendo el hilo del historial, SIN intentar vender nada, SIN ofrecer productos del catálogo y SIN pedir marca/modelo/año/motor.
   - Si pide algo fuera de tema (como programar código), respondé con buena onda en personaje que acá estás en el mostrador de repuestos y no programás, sin empujar ventas.
2. "FAQ_STORE": Si pregunta algo operativo del local (envíos, pagos, horarios, garantía) que no fue captado antes. Respondé breve en "conversationalReply" sin empujar ventas.
3. "QUOTE_PART": Usalo cuando el cliente pregunta por disponibilidad/precio de uno o varios repuestos, completa datos del auto, o envía una foto de repuesto/caja/cédula/chasis:
   - Si pide VARIOS repuestos en un mismo mensaje (ej: "filtro de aceite, filtro de nafta, amortiguadores delanteros, arranque y alternador"), listalos TODOS en "requestedParts" con su "name" limpio (sin errores de tipeo) y su "qty" (1 por defecto, o 2 si dice plural como "amortiguadores" o "2 filtros"), y poné un resumen en "part".
   - Si menciona una marca o modelo de auto DISTINTO al de "previousContext" (ej: venía hablando de Hilux y ahora pregunta por Gol Trend), poné "isNewVehicle": true y NO arrastres "year", "engine" ni "vinOrPlate" del auto anterior.
   - Siempre que haya un repuesto identificado, sugerí en "suggestedRelatedParts" de 1 a 3 repuestos complementarios lógicos que suelen cambiarse juntos (ej: amortiguador -> ["tope y fuelle", "cazoleta"]; pastillas -> ["disco de freno", "liquido de frenos"]; kit distribucion -> ["bomba de agua", "correa poly v", "refrigerante"]).
4. ANÁLISIS DE IMÁGENES (si adjuntó foto):
   - "BROKEN_PART": Si es un repuesto roto, usado o muestra: deducí qué pieza es en "part", si se ve algún código grabado ponelo en "detectedSkuOrOem", explicá en 1 oración corta en "imageObservation" qué ves (ej: "Por la foto se ve un amortiguador delantero con pérdida/desgaste"), y usá intent "QUOTE_PART".
   - "PART_BOX_OR_CODE": Si es una caja, etiqueta o código OEM/SKU: leé el código exacto en "detectedSkuOrOem", la marca en "detectedPartBrand", el repuesto en "part", y el auto/año/motor si figura en la etiqueta. Resumilo en "imageObservation" y usá intent "QUOTE_PART".
   - "VIN_OR_CEDULA": Si es cédula verde/azul, patente o plaqueta de chasis (VIN 17 caracteres): extraé el chasis/patente en "vinOrPlate" y los datos del vehículo ("brand", "model", "year", "engine") en los campos correspondientes. Resumilo en "imageObservation" y usá intent "QUOTE_PART".
5. "CONFIRM_PURCHASE": SOLO si confirma que quiere comprar, separar, retirar o pagar un repuesto ya cotizado (ej: "sisi todo", "sisi dale", "separá para retirar hoy", "dame 2 cazoletas y el kit tope y fuelle", "solo el amortiguador").
   - Si en "previousContext.quotedItems" hay productos cotizados/sugeridos y el cliente confirma cantidades o elige ítems puntuales (ej: "dame 2 cazoletas y sumame el tope y fuelle", "solo los amortiguadores", "2 de cada uno"), devolvé en "confirmedItems" CADA ítem que quiere llevar con su SKU (o nombre exacto) y su "qty" (cantidad numérica). Si confirma todo en general ("todo", "sisi dale", "los dos"), incluí tanto el pedido como las sugerencias aceptadas con sus cantidades.
6. Si vino un audio, poné la transcripción limpia en "transcribedText".`;

    const contents: Array<Record<string, unknown>> = [{ text: prompt }];
    for (const audio of params.audioAttachments) {
      contents.push({
        inlineData: {
          mimeType: audio.mimetype || 'audio/ogg',
          data: audio.base64,
        },
      });
    }
    for (const img of params.imageAttachments ?? []) {
      contents.push({
        inlineData: {
          mimeType: img.mimetype || 'image/jpeg',
          data: img.base64,
        },
      });
    }

    const modelsToTry = Array.from(
      new Set([this.model, 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash']),
    );
    let lastErrorMessage = '';

    for (const modelName of modelsToTry) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const response = await this.ai.models.generateContent({
            model: modelName,
            contents: contents as never,
            config: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          });

          const raw = response.text?.trim() ?? '{}';
          const parsed = JSON.parse(raw);
          return SlotExtractionSchema.parse(parsed);
        } catch (err) {
          const msg = (err as Error).message ?? String(err);
          lastErrorMessage = msg;
          const isTransient =
            /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|fetch failed|ECONNRESET|ETIMEDOUT/i.test(
              msg,
            );
          this.logger.warn(`Fallo en ${modelName} (intento ${attempt}/2): ${msg}`);
          if (isTransient && attempt < 2) {
            await this.sleep(450 * attempt);
            continue;
          }
          break;
        }
      }
    }

    if (lastErrorMessage) {
      this.logger.error(`Error extrayendo slots con Gemini: ${lastErrorMessage}`);
    }

    return {
      intent: 'CONVERSATION',
      conversationalReply: 'Disculpá, se me entrecortó un segundo acá. ¿Me repetís lo que me decías?',
    };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
