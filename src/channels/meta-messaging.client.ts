import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class MetaMessagingClient {
  private readonly logger = new Logger(MetaMessagingClient.name);
  private readonly appId: string;
  private readonly appSecret: string;

  constructor(config: ConfigService) {
    this.appId = config.get<string>('META_APP_ID') ?? '';
    this.appSecret = config.get<string>('META_APP_SECRET') ?? '';
  }

  isOAuthConfigured(): boolean {
    return Boolean(this.appId && this.appSecret);
  }

  buildOAuthUrl(stateToken: string, redirectUri: string): string {
    const scope = [
      'pages_show_list',
      'pages_messaging',
      'instagram_basic',
      'instagram_manage_messages',
    ].join(',');
    const params = new URLSearchParams({
      client_id: this.appId,
      redirect_uri: redirectUri,
      state: stateToken,
      scope,
      response_type: 'code',
    });
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  async exchangeCodeForPages(
    code: string,
    redirectUri: string,
  ): Promise<
    Array<{
      pageId: string;
      pageName: string;
      pageAccessToken: string;
      igAccountId?: string;
      igUsername?: string;
    }>
  > {
    const tokenParams = new URLSearchParams({
      client_id: this.appId,
      client_secret: this.appSecret,
      redirect_uri: redirectUri,
      code,
    });
    const tokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`,
    );
    if (!tokenRes.ok) {
      throw new Error(`Meta OAuth token exchange failed: ${tokenRes.status}`);
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new Error('Meta no devolvió access_token');
    }

    const pagesRes = await fetch(
      `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(tokenData.access_token)}`,
    );
    if (!pagesRes.ok) {
      throw new Error(`Meta /me/accounts failed: ${pagesRes.status}`);
    }
    const pagesData = (await pagesRes.json()) as {
      data?: Array<{
        id: string;
        name: string;
        access_token: string;
        instagram_business_account?: { id: string; username?: string };
      }>;
    };

    return (pagesData.data ?? []).map((p) => ({
      pageId: p.id,
      pageName: p.name,
      pageAccessToken: p.access_token,
      igAccountId: p.instagram_business_account?.id,
      igUsername: p.instagram_business_account?.username,
    }));
  }

  async sendDirectMessage(
    platform: 'INSTAGRAM' | 'FACEBOOK',
    recipientId: string,
    text: string,
    pageAccessToken: string,
  ): Promise<void> {
    const url = `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageAccessToken)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_type: 'RESPONSE',
        recipient: { id: recipientId },
        message: { text },
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      this.logger.error(`Error enviando mensaje Meta (${platform}) ${res.status}: ${body}`);
      throw new Error(`Meta sendDirectMessage failed: ${res.status}`);
    }
  }
}
