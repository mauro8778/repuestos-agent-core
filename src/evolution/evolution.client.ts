import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EvolutionClient {
  private readonly logger = new Logger(EvolutionClient.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = (this.config.get<string>('EVOLUTION_URL') ?? 'http://127.0.0.1:8080').replace(/\/$/, '');
    this.apiKey = this.config.get<string>('EVOLUTION_API_KEY') ?? '';
  }

  async sendText(instance: string, phone: string, text: string): Promise<void> {
    const url = `${this.baseUrl}/message/sendText/${encodeURIComponent(instance)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: this.apiKey,
      },
      body: JSON.stringify({
        number: phone,
        text,
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      this.logger.error(`Error enviando WhatsApp (${res.status}) en ${instance}: ${body}`);
      throw new Error(`Evolution sendText failed: ${res.status}`);
    }
  }

  async downloadMediaBase64(instance: string, messagePayload: unknown): Promise<{ base64: string; mimetype?: string } | null> {
    const url = `${this.baseUrl}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: this.apiKey,
      },
      body: JSON.stringify({ message: messagePayload, convertToMp4: false }),
    });

    if (!res.ok) {
      this.logger.warn(`No se pudo descargar media (${res.status}) en ${instance}`);
      return null;
    }

    const data = (await res.json()) as { base64?: string; mimetype?: string };
    if (!data?.base64) return null;
    return { base64: data.base64, mimetype: data.mimetype };
  }
}
