import { GoogleGenAI } from '@google/genai';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { VehicleContext } from '../handoff/handoff.service';

const SlotExtractionSchema = z.object({
  intent: z.enum(['QUOTE_PART', 'CONFIRM_PURCHASE', 'SHIPPING_OR_HOURS', 'GREETING', 'OTHER']),
  brand: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  year: z.string().nullable().optional(),
  engine: z.string().nullable().optional(),
  part: z.string().nullable().optional(),
  vinOrPlate: z.string().nullable().optional(),
  transcribedText: z.string().nullable().optional(),
});

export type SlotExtractionResult = z.infer<typeof SlotExtractionSchema>;

@Injectable()
export class SlotExtractorService {
  private readonly logger = new Logger(SlotExtractorService.name);
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('GEMINI_API_KEY') ?? '';
    this.ai = new GoogleGenAI({ apiKey });
    this.model = config.get<string>('GEMINI_MODEL') ?? 'gemini-2.5-flash';
  }

  async extract(params: {
    textMessages: string[];
    audioAttachments: Array<{ base64: string; mimetype: string }>;
    previousContext: VehicleContext;
  }): Promise<SlotExtractionResult> {
    const prompt = `Sos un asistente experto de mostrador de una casa de repuestos automotrices en Argentina.
Analizá el mensaje (texto y/o audio) del cliente y actualizá la ficha del vehículo combinándola con el contexto previo.

Contexto previo: ${JSON.stringify(params.previousContext)}
Mensajes nuevos de texto: ${params.textMessages.join('\n') || '(solo audio)'}

Devolvé ÚNICAMENTE un JSON válido con esta estructura exacta:
{
  "intent": "QUOTE_PART" | "CONFIRM_PURCHASE" | "SHIPPING_OR_HOURS" | "GREETING" | "OTHER",
  "brand": string | null,
  "model": string | null,
  "year": string | null,
  "engine": string | null,
  "part": string | null,
  "vinOrPlate": string | null,
  "transcribedText": string | null
}

Reglas:
- Si el cliente confirma que quiere comprar, separar, pagar o pide envío/retiro tras ver opciones, usá intent "CONFIRM_PURCHASE".
- Si pregunta por un repuesto, usá "QUOTE_PART".
- Conservá datos del contexto previo si el cliente no los contradice.
- Si vino un audio, poné la transcripción limpia en "transcribedText".`;

    const contents: Array<Record<string, unknown>> = [{ text: prompt }];
    for (const audio of params.audioAttachments) {
      contents.push({
        inlineData: {
          mimeType: audio.mimetype || 'audio/ogg',
          data: audio.base64,
        },
      });
    }

    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: contents as never,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });

      const raw = response.text?.trim() ?? '{}';
      const parsed = JSON.parse(raw);
      return SlotExtractionSchema.parse(parsed);
    } catch (err) {
      this.logger.error(`Error extrayendo slots con Gemini: ${(err as Error).message}`);
      return {
        intent: 'OTHER',
        ...params.previousContext,
      };
    }
  }
}
