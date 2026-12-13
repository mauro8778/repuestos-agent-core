import { BadRequestException, Body, Controller, Get, Header, Post, Res } from '@nestjs/common';
import { ChannelType, SenderRole } from '@prisma/client';
import { Response } from 'express';
import { AgentTurnService } from '../agent/agent-turn.service';
import { CompanyInfoIngestorService } from '../catalog/company-info-ingestor.service';
import { ExcelColumnMapping, ExcelIngestorService } from '../catalog/excel-ingestor.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantCacheService } from '../redis/tenant-cache.service';
import { SIMULATOR_HTML } from './simulator.html';

const SIM_INSTANCE = 'repuestos-demo';
const SIM_PHONE = 'simulador-web-01';

@Controller()
export class SimulatorController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agentTurn: AgentTurnService,
    private readonly excelIngestor: ExcelIngestorService,
    private readonly companyInfoIngestor: CompanyInfoIngestorService,
    private readonly tenantCache: TenantCacheService,
  ) {}

  @Get('simulador')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  getSimulatorPage(): string {
    return SIMULATOR_HTML;
  }

  @Get('api/simulador/catalog')
  async getCatalog() {
    const tenant = await this.prisma.tenant.findUnique({
      where: { evolutionInstance: SIM_INSTANCE },
    });
    if (!tenant) return { total: 0, items: [] };

    const [total, items] = await Promise.all([
      this.prisma.catalogItem.count({ where: { tenantId: tenant.id } }),
      this.prisma.catalogItem.findMany({
        where: { tenantId: tenant.id },
        take: 15,
        orderBy: { updatedAt: 'desc' },
        select: { sku: true, rawDescription: true, partBrand: true, basePrice: true },
      }),
    ]);

    return { total, items };
  }

  @Post('api/simulador/reset')
  async resetConversation() {
    const tenant = await this.prisma.tenant.findUnique({
      where: { evolutionInstance: SIM_INSTANCE },
    });
    if (!tenant) return { ok: true };

    await this.prisma.conversation.deleteMany({
      where: {
        tenantId: tenant.id,
        channel: ChannelType.SIMULATOR,
        customerPhone: SIM_PHONE,
      },
    });

    return { ok: true };
  }

  @Post('api/simulador/upload-excel')
  async uploadExcel(@Body() body: { fileName?: string; base64: string }) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { evolutionInstance: SIM_INSTANCE },
    });
    const buffer = Buffer.from(body.base64, 'base64');
    return this.excelIngestor.ingestFromBuffer(
      tenant.id,
      buffer,
      tenant.excelMapping as unknown as ExcelColumnMapping,
    );
  }

  @Get('api/simulador/company-info')
  async getCompanyInfo() {
    const tenant = await this.prisma.tenant.findUnique({
      where: { evolutionInstance: SIM_INSTANCE },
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

  @Get('api/simulador/company-info/template')
  async downloadCompanyTemplate(@Res() res: Response) {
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

  @Post('api/simulador/upload-company-excel')
  async uploadCompanyExcel(@Body() body: { fileName?: string; base64?: string }) {
    if (!body?.base64) {
      throw new BadRequestException('Archivo base64 requerido');
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { evolutionInstance: SIM_INSTANCE },
    });
    const buffer = Buffer.from(body.base64, 'base64');
    try {
      const result = await this.companyInfoIngestor.ingestFromBuffer(tenant.id, buffer);
      await this.tenantCache.invalidateTenant(tenant.id, tenant.evolutionInstance);
      return { ok: true, ...result };
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }

  @Post('api/simulador/message')
  async simulateMessage(
    @Body() body: { text?: string; imageBase64?: string; imageMimeType?: string },
  ) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { evolutionInstance: SIM_INSTANCE },
    });

    const conversation = await this.prisma.conversation.upsert({
      where: {
        tenantId_channel_customerPhone: {
          tenantId: tenant.id,
          channel: ChannelType.SIMULATOR,
          customerPhone: SIM_PHONE,
        },
      },
      update: {},
      create: {
        tenantId: tenant.id,
        channel: ChannelType.SIMULATOR,
        customerPhone: SIM_PHONE,
        customerName: 'Cliente Simulador',
      },
    });

    const previousMessages = await this.prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { senderRole: true, content: true, mediaType: true },
    });

    const recentHistory = previousMessages
      .reverse()
      .filter((m) => m.mediaType === 'text')
      .map((m) => ({ role: m.senderRole, content: m.content }));

    const cleanText = (body.text ?? '').trim();
    const hasImage = Boolean(body.imageBase64);
    const storedContent = hasImage
      ? `📷 Imagen enviada${cleanText ? `: ${cleanText}` : ''}`
      : cleanText;

    await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderRole: SenderRole.CUSTOMER,
        mediaType: hasImage ? 'image' : 'text',
        content: storedContent || '(vacío)',
      },
    });

    const turn = await this.agentTurn.executeTurn({
      tenant,
      conversation,
      textMessages: cleanText ? [cleanText] : [],
      audioAttachments: [],
      imageAttachments: hasImage
        ? [
            {
              base64: body.imageBase64!,
              mimetype: body.imageMimeType || 'image/jpeg',
              caption: cleanText || undefined,
            },
          ]
        : [],
      recentHistory,
      dryRunHandoff: true,
    });

    await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderRole: SenderRole.BOT,
        mediaType: 'text',
        content: turn.replyText,
      },
    });

    return {
      reply: turn.replyText,
      resolvedBy: turn.resolvedBy,
      intent: turn.intent,
      confidence: turn.confidence,
      matchedPattern: turn.matchedPattern,
      latencyMs: turn.latencyMs,
      state: turn.state,
      vehicleContext: turn.vehicleContext,
      matches: turn.matches,
      relatedMatches: turn.relatedMatches,
      visionInfo: turn.visionInfo,
      sellerNotification: turn.sellerNotification,
    };
  }
}
