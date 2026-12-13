import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../redis/redis.service';

export interface EvolutionConnectionStatus {
  state: 'open' | 'connecting' | 'close' | 'not_created';
  ownerPhone: string | null;
  qrBase64: string | null;
  pairingCode: string | null;
}

@Injectable()
export class EvolutionClient {
  private readonly logger = new Logger(EvolutionClient.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {
    this.baseUrl = (this.config.get<string>('EVOLUTION_URL') ?? 'http://127.0.0.1:8080').replace(/\/$/, '');
    this.apiKey = this.config.get<string>('EVOLUTION_API_KEY') ?? '';
  }

  async sendText(
    instance: string,
    phone: string,
    text: string,
    options?: { humanDelay?: boolean },
  ): Promise<string | null> {
    const cleanPhone = phone.replace(/\D/g, '');
    await this.redis.markBotOutbound(instance, cleanPhone, text);

    const delay = options?.humanDelay
      ? Math.min(3500, Math.max(900, text.length * 22))
      : undefined;

    const url = `${this.baseUrl}/message/sendText/${encodeURIComponent(instance)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: this.apiKey,
      },
      body: JSON.stringify({
        number: cleanPhone,
        text,
        ...(delay ? { delay, presence: 'composing' } : {}),
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      this.logger.error(`Error enviando WhatsApp (${res.status}) en ${instance}: ${body}`);
      throw new Error(`Evolution sendText failed: ${res.status}`);
    }

    try {
      const data = (await res.json()) as { key?: { id?: string } };
      const msgId = data?.key?.id ?? null;
      if (msgId) {
        await this.redis.markBotOutbound(instance, cleanPhone, text, msgId);
      }
      return msgId;
    } catch {
      return null;
    }
  }

  async downloadMediaBase64(
    instance: string,
    messagePayload: unknown,
  ): Promise<{ base64: string; mimetype?: string } | null> {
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

  async getConnectionState(instance: string): Promise<EvolutionConnectionStatus> {
    try {
      const res = await fetch(
        `${this.baseUrl}/instance/connectionState/${encodeURIComponent(instance)}`,
        { headers: { apikey: this.apiKey } },
      );

      if (res.status === 404) {
        return { state: 'not_created', ownerPhone: null, qrBase64: null, pairingCode: null };
      }

      if (!res.ok) {
        return { state: 'close', ownerPhone: null, qrBase64: null, pairingCode: null };
      }

      const data = (await res.json()) as { instance?: { state?: string } };
      const rawState = data?.instance?.state;
      const state: EvolutionConnectionStatus['state'] =
        rawState === 'open' || rawState === 'connecting' ? rawState : 'close';

      let ownerPhone: string | null = null;
      if (state === 'open') {
        const listRes = await fetch(
          `${this.baseUrl}/instance/fetchInstances?instanceName=${encodeURIComponent(instance)}`,
          { headers: { apikey: this.apiKey } },
        );
        if (listRes.ok) {
          const listData = (await listRes.json()) as Array<{
            ownerJid?: string;
            instance?: { owner?: string };
          }>;
          const jid = listData?.[0]?.ownerJid ?? listData?.[0]?.instance?.owner ?? '';
          ownerPhone = jid ? jid.replace(/@.*/, '').replace(/\D/g, '') : null;
        }
      }

      return { state, ownerPhone, qrBase64: null, pairingCode: null };
    } catch {
      return { state: 'close', ownerPhone: null, qrBase64: null, pairingCode: null };
    }
  }

  async ensureInstanceAndConnect(
    instance: string,
    webhookUrl: string,
  ): Promise<EvolutionConnectionStatus> {
    const current = await this.getConnectionState(instance);
    if (current.state === 'open') {
      return current;
    }

    if (current.state === 'not_created') {
      const createRes = await fetch(`${this.baseUrl}/instance/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: this.apiKey,
        },
        body: JSON.stringify({
          instanceName: instance,
          integration: 'WHATSAPP-BAILEYS',
          qrcode: true,
          webhook: {
            url: webhookUrl,
            byEvents: false,
            base64: false,
            events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
          },
        }),
      });

      if (createRes.ok) {
        const created = (await createRes.json()) as {
          qrcode?: { base64?: string; pairingCode?: string };
        };
        if (created?.qrcode?.base64) {
          return {
            state: 'connecting',
            ownerPhone: null,
            qrBase64: created.qrcode.base64,
            pairingCode: created.qrcode.pairingCode ?? null,
          };
        }
      }
    }

    const connectRes = await fetch(
      `${this.baseUrl}/instance/connect/${encodeURIComponent(instance)}`,
      { headers: { apikey: this.apiKey } },
    );

    if (!connectRes.ok) {
      return { state: 'close', ownerPhone: null, qrBase64: null, pairingCode: null };
    }

    const connectData = (await connectRes.json()) as {
      base64?: string;
      pairingCode?: string;
      code?: string;
    };

    return {
      state: 'connecting',
      ownerPhone: null,
      qrBase64: connectData.base64 ?? null,
      pairingCode: connectData.pairingCode ?? null,
    };
  }

  async logoutInstance(instance: string): Promise<void> {
    await fetch(`${this.baseUrl}/instance/logout/${encodeURIComponent(instance)}`, {
      method: 'DELETE',
      headers: { apikey: this.apiKey },
    });
  }
}
