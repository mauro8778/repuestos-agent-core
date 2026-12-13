import { randomBytes } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelType } from '@prisma/client';
import { Queue } from 'bullmq';
import { Request, Response } from 'express';
import { z } from 'zod';
import { CompanyInfoIngestorService } from '../catalog/company-info-ingestor.service';
import { ExcelIngestJob } from '../catalog/excel-ingest.worker';
import { DEMO_CATALOG_ITEMS } from '../catalog/demo-catalog.data';
import { ExcelColumnMapping, ExcelIngestorService } from '../catalog/excel-ingestor.service';
import { normalizeWorkshopTerms } from '../catalog/synonyms';
import { EvolutionClient } from '../evolution/evolution.client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { TenantCacheService } from '../redis/tenant-cache.service';
import { CryptoService } from '../security/crypto.service';
import { AuthenticatedUser, CurrentUser, Roles } from '../security/guards/auth.decorators';
import { JwtAuthGuard } from '../security/guards/jwt-auth.guard';
import { RolesGuard } from '../security/guards/roles.guard';
import { MetaMessagingClient } from './meta-messaging.client';

const ConnectSocialSchema = z.object({
  platform: z.enum(['INSTAGRAM', 'FACEBOOK']),
  accountIdentifier: z.string().trim().min(2).max(160),
  displayName: z.string().trim().min(2).max(160).optional(),
  email: z.string().trim().email().max(180).optional(),
  password: z.string().min(1).max(200).optional(),
  accessToken: z.string().min(6).max(1000).optional(),
});

const WaSettingsSchema = z.object({
  selfTestMode: z.boolean().optional(),
  ownerPhone: z.string().trim().min(6).max(30).optional(),
  sellerNotifyPhone: z.string().trim().min(6).max(30).optional(),
  businessName: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().min(3).max(200).optional(),
  paymentMethods: z.string().trim().min(3).max(400).optional(),
  shippingInfo: z.string().trim().min(3).max(400).optional(),
  businessHours: z.string().trim().min(3).max(200).optional(),
});

const SendTestWaSchema = z.object({
  toPhone: z.string().trim().min(6).max(30),
  text: z.string().trim().min(1).max(2000),
});

const CreateCatalogItemSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  rawDescription: z.string().trim().min(2).max(300),
  partBrand: z.string().trim().max(100).nullable().optional(),
  basePrice: z.coerce.number().positive(),
  stockQty: z.coerce.number().int().min(0).nullable().optional(),
});

const UpdateCatalogItemSchema = z.object({
  rawDescription: z.string().trim().min(2).max(300).optional(),
  partBrand: z.string().trim().max(100).nullable().optional(),
  basePrice: z.coerce.number().positive().optional(),
  stockQty: z.coerce.number().int().min(0).nullable().optional(),
});

@Controller('api/channels')
export class ChannelsController {
  private readonly webhookSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly evolution: EvolutionClient,
    private readonly meta: MetaMessagingClient,
    private readonly crypto: CryptoService,
    private readonly redis: RedisService,
    private readonly tenantCache: TenantCacheService,
    private readonly excelIngestor: ExcelIngestorService,
    private readonly companyInfoIngestor: CompanyInfoIngestorService,
    @InjectQueue('excel-ingest') private readonly excelQueue: Queue<ExcelIngestJob>,
    config: ConfigService,
  ) {
    this.webhookSecret = config.get<string>('WEBHOOK_SECRET') ?? 'repuestos-webhook-secret';
  }

  @Get('whatsapp/status')
  @UseGuards(JwtAuthGuard)
  async getWhatsAppStatus(@CurrentUser() user: AuthenticatedUser) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
    });
    const evo = await this.evolution.getConnectionState(tenant.evolutionInstance);

    if (evo.ownerPhone && evo.ownerPhone !== tenant.connectedWaPhone) {
      await this.prisma.tenant.update({
        where: { id: tenant.id },
        data: { connectedWaPhone: evo.ownerPhone },
      });
      await this.tenantCache.invalidateTenant(tenant.id, tenant.evolutionInstance);
    }

    return {
      instanceName: tenant.evolutionInstance,
      state: evo.state,
      connectedWaPhone: evo.ownerPhone ?? tenant.connectedWaPhone,
      selfTestMode: tenant.selfTestMode,
      ownerPhone: tenant.ownerPhone,
      sellerNotifyPhone: tenant.sellerNotifyPhone,
      businessName: tenant.businessName,
      businessHours: tenant.businessHours,
      address: tenant.address,
      paymentMethods: tenant.paymentMethods,
      shippingInfo: tenant.shippingInfo,
    };
  }

  @Post('whatsapp/connect')
  @UseGuards(JwtAuthGuard)
  async connectWhatsApp(@CurrentUser() user: AuthenticatedUser) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
    });
    const webhookUrl = `http://host.docker.internal:4400/webhook/evolution?token=${encodeURIComponent(this.webhookSecret)}`;
    const status = await this.evolution.ensureInstanceAndConnect(
      tenant.evolutionInstance,
      webhookUrl,
    );

    if (status.ownerPhone && status.ownerPhone !== tenant.connectedWaPhone) {
      await this.prisma.tenant.update({
        where: { id: tenant.id },
        data: { connectedWaPhone: status.ownerPhone },
      });
      await this.tenantCache.invalidateTenant(tenant.id, tenant.evolutionInstance);
    }

    return {
      instanceName: tenant.evolutionInstance,
      ...status,
    };
  }

  @Post('whatsapp/logout')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async logoutWhatsApp(@CurrentUser() user: AuthenticatedUser) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
    });
    await this.evolution.logoutInstance(tenant.evolutionInstance);
    await this.prisma.tenant.update({
      where: { id: tenant.id },
      data: { connectedWaPhone: null },
    });
    await this.tenantCache.invalidateTenant(tenant.id, tenant.evolutionInstance);
    return { ok: true };
  }

  @Patch('whatsapp/settings')
  @UseGuards(JwtAuthGuard)
  async updateWhatsAppSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ) {
    const parsed = WaSettingsSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const updated = await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: {
        selfTestMode: parsed.data.selfTestMode,
        ownerPhone: parsed.data.ownerPhone?.replace(/\D/g, ''),
        sellerNotifyPhone: parsed.data.sellerNotifyPhone?.replace(/\D/g, ''),
        businessName: parsed.data.businessName,
        address: parsed.data.address,
        paymentMethods: parsed.data.paymentMethods,
        shippingInfo: parsed.data.shippingInfo,
        businessHours: parsed.data.businessHours,
      },
    });
    await this.tenantCache.invalidateTenant(updated.id, updated.evolutionInstance);

    return {
      ok: true,
      selfTestMode: updated.selfTestMode,
      ownerPhone: updated.ownerPhone,
      sellerNotifyPhone: updated.sellerNotifyPhone,
    };
  }

  @Post('whatsapp/send-test')
  @UseGuards(JwtAuthGuard)
  async sendWhatsAppTest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ) {
    const parsed = SendTestWaSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
    });
    const evo = await this.evolution.getConnectionState(tenant.evolutionInstance);
    if (evo.state !== 'open') {
      throw new BadRequestException(
        `Primero vinculá tu WhatsApp escaneando el QR (estado actual: ${evo.state}).`,
      );
    }
    const msgId = await this.evolution.sendText(
      tenant.evolutionInstance,
      parsed.data.toPhone,
      parsed.data.text,
    );
    return { ok: true, msgId, toPhone: parsed.data.toPhone.replace(/\D/g, '') };
  }

  @Get('social')
  @UseGuards(JwtAuthGuard)
  async listSocialChannels(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.prisma.socialChannel.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
      include: {
        connectedByUser: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });

    return rows.map((row) => {
      let maskedEmail: string | null = null;
      let hasAccessToken = false;
      try {
        const dec = JSON.parse(this.crypto.decryptSecret(row.encryptedCredentials)) as {
          email?: string;
          accessToken?: string;
        };
        if (dec.email) maskedEmail = dec.email;
        hasAccessToken = Boolean(dec.accessToken);
      } catch {
        // ignore
      }
      return {
        id: row.id,
        platform: row.platform,
        accountIdentifier: row.accountIdentifier,
        displayName: row.displayName,
        authMethod: row.authMethod,
        status: row.status,
        maskedEmail,
        hasAccessToken,
        connectedBy: row.connectedByUser,
        createdAt: row.createdAt,
      };
    });
  }

  @Post('social/connect')
  @UseGuards(JwtAuthGuard)
  async connectSocialChannel(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ) {
    const parsed = ConnectSocialSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    if (!parsed.data.accessToken && !(parsed.data.email && parsed.data.password)) {
      throw new BadRequestException(
        'Ingresá mail + contraseña de la cuenta o un Page Access Token de Meta',
      );
    }

    const secretPayload = JSON.stringify({
      email: parsed.data.email ?? null,
      password: parsed.data.password ?? null,
      accessToken: parsed.data.accessToken ?? null,
      savedAt: new Date().toISOString(),
    });
    const encryptedCredentials = this.crypto.encryptSecret(secretPayload);

    const saved = await this.prisma.socialChannel.upsert({
      where: {
        tenantId_platform_accountIdentifier: {
          tenantId: user.tenantId,
          platform: parsed.data.platform as ChannelType,
          accountIdentifier: parsed.data.accountIdentifier,
        },
      },
      update: {
        displayName: parsed.data.displayName || parsed.data.accountIdentifier,
        connectedByUserId: user.userId,
        authMethod: parsed.data.accessToken ? 'META_TOKEN_VAULT' : 'CREDENTIAL_VAULT',
        encryptedCredentials,
        status: 'CONNECTED',
      },
      create: {
        tenantId: user.tenantId,
        connectedByUserId: user.userId,
        platform: parsed.data.platform as ChannelType,
        accountIdentifier: parsed.data.accountIdentifier,
        displayName: parsed.data.displayName || parsed.data.accountIdentifier,
        authMethod: parsed.data.accessToken ? 'META_TOKEN_VAULT' : 'CREDENTIAL_VAULT',
        encryptedCredentials,
        status: 'CONNECTED',
      },
    });

    await this.tenantCache.invalidateSocialChannel(
      parsed.data.platform as ChannelType,
      parsed.data.accountIdentifier,
    );

    return {
      id: saved.id,
      platform: saved.platform,
      accountIdentifier: saved.accountIdentifier,
      displayName: saved.displayName,
      authMethod: saved.authMethod,
      status: saved.status,
    };
  }

  @Delete('social/:id')
  @UseGuards(JwtAuthGuard)
  async removeSocialChannel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const channel = await this.prisma.socialChannel.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!channel) {
      throw new NotFoundException('Canal social no encontrado');
    }

    await this.prisma.socialChannel.delete({ where: { id: channel.id } });
    await this.tenantCache.invalidateSocialChannel(channel.platform, channel.accountIdentifier);
    return { ok: true };
  }

  @Get('meta/oauth-url')
  @UseGuards(JwtAuthGuard)
  async getMetaOAuthUrl(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    if (!this.meta.isOAuthConfigured()) {
      return {
        configured: false,
        message:
          'Cargá META_APP_ID y META_APP_SECRET en .env para habilitar el login oficial OAuth de Instagram/Facebook.',
      };
    }

    const stateToken = randomBytes(24).toString('hex');
    await this.redis.setJson(
      `meta:oauth:${stateToken}`,
      { tenantId: user.tenantId, userId: user.userId },
      600,
    );
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const url = this.meta.buildOAuthUrl(stateToken, `${baseUrl}/api/channels/meta/callback`);
    return { configured: true, url };
  }

  @Get('meta/callback')
  async handleMetaOAuthCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const session = await this.redis.getJson<{ tenantId: string; userId: string }>(
      `meta:oauth:${state}`,
    );
    if (!session || !code) {
      res.status(400).send('OAuth inválido o expirado.');
      return;
    }
    await this.redis.del(`meta:oauth:${state}`);

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const pages = await this.meta.exchangeCodeForPages(
      code,
      `${baseUrl}/api/channels/meta/callback`,
    );

    for (const page of pages) {
      const fbEnc = this.crypto.encryptSecret(
        JSON.stringify({ accessToken: page.pageAccessToken }),
      );
      await this.prisma.socialChannel.upsert({
        where: {
          tenantId_platform_accountIdentifier: {
            tenantId: session.tenantId,
            platform: ChannelType.FACEBOOK,
            accountIdentifier: page.pageId,
          },
        },
        update: {
          displayName: page.pageName,
          connectedByUserId: session.userId,
          authMethod: 'OAUTH_META',
          encryptedCredentials: fbEnc,
          status: 'CONNECTED',
        },
        create: {
          tenantId: session.tenantId,
          connectedByUserId: session.userId,
          platform: ChannelType.FACEBOOK,
          accountIdentifier: page.pageId,
          displayName: page.pageName,
          authMethod: 'OAUTH_META',
          encryptedCredentials: fbEnc,
        },
      });

      if (page.igAccountId) {
        const igEnc = this.crypto.encryptSecret(
          JSON.stringify({ accessToken: page.pageAccessToken }),
        );
        await this.prisma.socialChannel.upsert({
          where: {
            tenantId_platform_accountIdentifier: {
              tenantId: session.tenantId,
              platform: ChannelType.INSTAGRAM,
              accountIdentifier: page.igAccountId,
            },
          },
          update: {
            displayName: page.igUsername ? `@${page.igUsername}` : page.pageName,
            connectedByUserId: session.userId,
            authMethod: 'OAUTH_META',
            encryptedCredentials: igEnc,
            status: 'CONNECTED',
          },
          create: {
            tenantId: session.tenantId,
            connectedByUserId: session.userId,
            platform: ChannelType.INSTAGRAM,
            accountIdentifier: page.igAccountId,
            displayName: page.igUsername ? `@${page.igUsername}` : page.pageName,
            authMethod: 'OAUTH_META',
            encryptedCredentials: igEnc,
          },
        });
      }
    }

    res.redirect('/app?meta=connected');
  }

  @Post('catalog/upload-excel')
  @UseGuards(JwtAuthGuard)
  async uploadCatalogExcel(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { base64?: string; asyncQueue?: boolean },
  ) {
    if (!body?.base64) {
      throw new BadRequestException('Archivo base64 requerido');
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
    });
    const mapping = tenant.excelMapping as unknown as ExcelColumnMapping;

    if (body.asyncQueue) {
      const job = await this.excelQueue.add(
        'ingest',
        { tenantId: tenant.id, base64: body.base64, mapping },
        { removeOnComplete: true, removeOnFail: 20 },
      );
      return { queued: true, jobId: job.id };
    }

    const buffer = Buffer.from(body.base64, 'base64');
    return this.excelIngestor.ingestFromBuffer(tenant.id, buffer, mapping);
  }

  @Get('company-info')
  @UseGuards(JwtAuthGuard)
  async getCompanyInfo(@CurrentUser() user: AuthenticatedUser) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      select: {
        businessName: true,
        businessHours: true,
        address: true,
        paymentMethods: true,
        shippingInfo: true,
        companyInfo: true,
      },
    });
    return tenant;
  }

  @Get('company-info/template')
  @UseGuards(JwtAuthGuard)
  async downloadCompanyInfoTemplate(@Res() res: Response) {
    const buffer = await this.companyInfoIngestor.buildTemplateBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="plantilla_info_empresa.xlsx"',
    );
    res.send(buffer);
  }

  @Post('company-info/upload-excel')
  @UseGuards(JwtAuthGuard)
  async uploadCompanyInfoExcel(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { base64?: string },
  ) {
    if (!body?.base64) {
      throw new BadRequestException('Archivo base64 requerido');
    }
    const buffer = Buffer.from(body.base64, 'base64');
    let result;
    try {
      result = await this.companyInfoIngestor.ingestFromBuffer(user.tenantId, buffer);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      select: { id: true, evolutionInstance: true },
    });
    await this.tenantCache.invalidateTenant(tenant.id, tenant.evolutionInstance);
    return { ok: true, ...result };
  }

  @Post('catalog/seed-sample')
  @UseGuards(JwtAuthGuard)
  async seedSampleCatalog(@CurrentUser() user: AuthenticatedUser) {
    for (const item of DEMO_CATALOG_ITEMS) {
      const searchText = normalizeWorkshopTerms(
        `${item.rawDescription} ${item.partBrand} ${item.sku}`,
      );
      await this.prisma.catalogItem.upsert({
        where: {
          tenantId_sku: {
            tenantId: user.tenantId,
            sku: item.sku,
          },
        },
        update: {
          rawDescription: item.rawDescription,
          searchText,
          partBrand: item.partBrand,
          basePrice: item.basePrice,
          stockQty: item.stockQty,
        },
        create: {
          tenantId: user.tenantId,
          sku: item.sku,
          rawDescription: item.rawDescription,
          searchText,
          partBrand: item.partBrand,
          basePrice: item.basePrice,
          stockQty: item.stockQty,
        },
      });
    }
    return { ok: true, count: DEMO_CATALOG_ITEMS.length };
  }

  @Get('catalog/items')
  @UseGuards(JwtAuthGuard)
  async listCatalogItems(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const page = Math.max(1, Number(pageRaw) || 1);
    const limit = Math.min(50, Math.max(1, Number(limitRaw) || 15));
    const q = search?.trim();

    const where = {
      tenantId: user.tenantId,
      ...(q
        ? {
            OR: [
              { sku: { contains: q, mode: 'insensitive' as const } },
              { rawDescription: { contains: q, mode: 'insensitive' as const } },
              { partBrand: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.catalogItem.count({ where }),
      this.prisma.catalogItem.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          sku: true,
          rawDescription: true,
          partBrand: true,
          basePrice: true,
          stockQty: true,
          updatedAt: true,
        },
      }),
    ]);

    return {
      total,
      page,
      limit,
      items: items.map((it) => ({
        ...it,
        basePrice: Number(it.basePrice),
      })),
    };
  }

  @Post('catalog/items')
  @UseGuards(JwtAuthGuard)
  async createCatalogItem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ) {
    const parsed = CreateCatalogItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }
    const { sku, rawDescription, partBrand, basePrice, stockQty } = parsed.data;
    const cleanBrand = partBrand?.trim() || null;
    const searchText = normalizeWorkshopTerms(`${rawDescription} ${cleanBrand ?? ''} ${sku}`);

    const item = await this.prisma.catalogItem.upsert({
      where: {
        tenantId_sku: {
          tenantId: user.tenantId,
          sku,
        },
      },
      update: {
        rawDescription,
        searchText,
        partBrand: cleanBrand,
        basePrice,
        stockQty: stockQty ?? null,
      },
      create: {
        tenantId: user.tenantId,
        sku,
        rawDescription,
        searchText,
        partBrand: cleanBrand,
        basePrice,
        stockQty: stockQty ?? null,
      },
    });

    return { ok: true, item: { ...item, basePrice: Number(item.basePrice) } };
  }

  @Patch('catalog/items/:id')
  @UseGuards(JwtAuthGuard)
  async updateCatalogItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdateCatalogItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const existing = await this.prisma.catalogItem.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Producto no encontrado');
    }

    const nextDesc = parsed.data.rawDescription ?? existing.rawDescription;
    const nextBrand =
      parsed.data.partBrand !== undefined
        ? parsed.data.partBrand?.trim() || null
        : existing.partBrand;
    const searchText = normalizeWorkshopTerms(`${nextDesc} ${nextBrand ?? ''} ${existing.sku}`);

    const updated = await this.prisma.catalogItem.update({
      where: { id: existing.id },
      data: {
        rawDescription: nextDesc,
        partBrand: nextBrand,
        searchText,
        basePrice: parsed.data.basePrice ?? undefined,
        stockQty: parsed.data.stockQty !== undefined ? parsed.data.stockQty : undefined,
      },
    });

    return { ok: true, item: { ...updated, basePrice: Number(updated.basePrice) } };
  }

  @Delete('catalog/items/:id')
  @UseGuards(JwtAuthGuard)
  async deleteCatalogItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const existing = await this.prisma.catalogItem.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Producto no encontrado');
    }
    await this.prisma.catalogItem.delete({ where: { id: existing.id } });
    return { ok: true };
  }
}
