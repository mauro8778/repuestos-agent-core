import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConversationState, SenderRole } from '@prisma/client';
import { Queue } from 'bullmq';
import { Response } from 'express';
import { z } from 'zod';
import { OutboundDispatchJob } from '../channels/outbound.worker';
import { VehicleContext } from '../handoff/handoff.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, CurrentUser } from '../security/guards/auth.decorators';
import { JwtAuthGuard } from '../security/guards/jwt-auth.guard';

const ReplySchema = z.object({
  text: z.string().trim().min(1).max(3000),
});

const UpdateStateSchema = z.object({
  state: z.enum(['COLLECTING_VEHICLE', 'QUOTED', 'HUMAN_TAKEOVER']),
  assignedSellerId: z.string().uuid().nullable().optional(),
});

@Controller('api/conversations')
@UseGuards(JwtAuthGuard)
export class ConversationsController {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('outbound-dispatch') private readonly outboundQueue: Queue<OutboundDispatchJob>,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('state') state?: string,
  ) {
    const whereState =
      state && ['COLLECTING_VEHICLE', 'QUOTED', 'HUMAN_TAKEOVER'].includes(state)
        ? (state as ConversationState)
        : undefined;

    return this.prisma.conversation.findMany({
      where: {
        tenantId: user.tenantId,
        state: whereState,
      },
      orderBy: { updatedAt: 'desc' },
      take: 60,
      include: {
        assignedSeller: {
          select: { id: true, fullName: true, email: true },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true, senderRole: true, createdAt: true },
        },
      },
    });
  }

  @Get(':id/messages')
  async getMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const conv = await this.prisma.conversation.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const messages = await this.prisma.message.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
      take: 80,
    });

    return { conversation: conv, messages };
  }

  @Get(':id/ticket')
  async downloadTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const conv = await this.prisma.conversation.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { tenant: { select: { businessName: true, address: true } } },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const messages = await this.prisma.message.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
      take: 150,
    });

    const vehicle = (conv.vehicleContext as VehicleContext | null) ?? {};
    const quoted = vehicle.quotedItems ?? [];
    const missing = vehicle.missingParts ?? [];
    const clientLabel = conv.customerName?.trim() || conv.customerPhone;
    const vehicleLine =
      [vehicle.brand, vehicle.model, vehicle.year, vehicle.engine, vehicle.vinOrPlate]
        .filter(Boolean)
        .join(' · ') || 'A confirmar';
    const total = quoted.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);

    const lines: string[] = [
      '========================================',
      `TICKET DE COMPRA — ${conv.tenant.businessName.toUpperCase()}`,
      '========================================',
      `Ticket N°: ${conv.id.slice(0, 8).toUpperCase()}`,
      `Fecha: ${new Date().toLocaleString('es-AR')}`,
      `Cliente: ${clientLabel}`,
      `Contacto: ${conv.customerPhone} (${conv.channel})`,
      `Vehículo: ${vehicleLine}`,
      '----------------------------------------',
      'PRODUCTOS COTIZADOS / ACEPTADOS:',
    ];

    if (quoted.length > 0) {
      for (const it of quoted) {
        const tag = it.isSuggested ? ' [Sugerencia aceptada]' : ' [Pedido]';
        lines.push(
          `• ${it.qty}x ${it.sku} — ${it.rawDescription}${it.partBrand ? ` (${it.partBrand})` : ''}${tag}`,
        );
        lines.push(
          `  Unit: $${Number(it.unitPrice).toLocaleString('es-AR')} | Subtotal: $${Number(it.subtotal).toLocaleString('es-AR')}`,
        );
      }
      lines.push('----------------------------------------');
      lines.push(`TOTAL: $${total.toLocaleString('es-AR')}`);
    } else {
      lines.push('• Sin productos cotizados en este ticket.');
    }

    if (missing.length > 0) {
      lines.push('----------------------------------------');
      lines.push('FALTANTES A COTIZAR EN MOSTRADOR:');
      for (const m of missing) {
        lines.push(`• ${m}`);
      }
    }

    lines.push('========================================');

    const safeName = clientLabel.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'cliente';
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ticket_${safeName}.txt"`);
    res.send(lines.join('\n'));
  }

  @Post(':id/reply')
  async replyAsSeller(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = ReplySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Mensaje inválido');
    }

    const conv = await this.prisma.conversation.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { tenant: true },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const pausedUntil = new Date(Date.now() + 12 * 60 * 60 * 1000);

    await this.prisma.conversation.update({
      where: { id: conv.id },
      data: {
        state: ConversationState.HUMAN_TAKEOVER,
        pausedUntil,
        assignedSellerId: user.userId,
      },
    });

    const msg = await this.prisma.message.create({
      data: {
        conversationId: conv.id,
        senderRole: SenderRole.SELLER,
        mediaType: 'text',
        content: parsed.data.text,
      },
    });

    if (conv.channel !== 'SIMULATOR') {
      await this.outboundQueue.add(
        'send-seller-reply',
        {
          tenantId: conv.tenantId,
          channel: conv.channel,
          recipient: conv.customerPhone,
          text: parsed.data.text,
          evolutionInstance: conv.tenant.evolutionInstance,
        },
        { attempts: 3, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: true },
      );
    }

    return { ok: true, message: msg, state: ConversationState.HUMAN_TAKEOVER };
  }

  @Patch(':id/state')
  async updateState(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdateStateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const conv = await this.prisma.conversation.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const pausedUntil =
      parsed.data.state === 'HUMAN_TAKEOVER'
        ? new Date(Date.now() + 12 * 60 * 60 * 1000)
        : null;

    return this.prisma.conversation.update({
      where: { id: conv.id },
      data: {
        state: parsed.data.state as ConversationState,
        pausedUntil,
        assignedSellerId: parsed.data.assignedSellerId,
      },
    });
  }
}
