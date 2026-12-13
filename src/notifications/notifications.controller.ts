import {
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
import { NotificationType } from '@prisma/client';
import { Response } from 'express';
import { QuotedTicketItem, VehicleContext } from '../handoff/handoff.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, CurrentUser } from '../security/guards/auth.decorators';
import { JwtAuthGuard } from '../security/guards/jwt-auth.guard';
import { NotificationsService } from './notifications.service';

@Controller('api/notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('type') type?: string,
  ) {
    const validType =
      type && ['NEW_MESSAGE', 'PURCHASE_ALERT', 'HUMAN_HANDOFF'].includes(type)
        ? (type as NotificationType)
        : undefined;

    return this.notifications.listForTenant(user.tenantId, {
      unreadOnly: unreadOnly === 'true',
      type: validType,
    });
  }

  @Get(':id/ticket')
  async downloadPurchaseTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const notif = await this.prisma.notification.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { tenant: { select: { businessName: true } } },
    });
    if (!notif) {
      throw new NotFoundException('Notificación / compra no encontrada');
    }

    const meta = (notif.metadata as {
      customerName?: string | null;
      customerPhone?: string;
      vehicle?: VehicleContext;
      ticketItems?: QuotedTicketItem[];
      missingParts?: string[];
      totalAmount?: number;
      reason?: string;
    } | null) ?? {};

    const clientLabel = meta.customerName?.trim() || meta.customerPhone || 'Cliente';
    const v = meta.vehicle ?? {};
    const vehicleLine =
      [v.brand, v.model, v.year, v.engine, v.vinOrPlate].filter(Boolean).join(' · ') || 'A confirmar';
    const items = meta.ticketItems ?? [];
    const missing = meta.missingParts ?? [];
    const total =
      typeof meta.totalAmount === 'number'
        ? meta.totalAmount
        : items.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);

    const lines: string[] = [
      '========================================',
      `TICKET DE COMPRA — ${notif.tenant.businessName.toUpperCase()}`,
      '========================================',
      `Ticket N°: ${notif.id.slice(0, 8).toUpperCase()}`,
      `Fecha: ${new Date(notif.createdAt).toLocaleString('es-AR')}`,
      `Cliente: ${clientLabel}`,
      meta.customerPhone ? `Contacto: ${meta.customerPhone} (${notif.channel})` : `Canal: ${notif.channel}`,
      `Vehículo: ${vehicleLine}`,
      '----------------------------------------',
      'PRODUCTOS COTIZADOS / ACEPTADOS:',
    ];

    if (items.length > 0) {
      for (const it of items) {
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

    const safeName = clientLabel.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28) || 'cliente';
    const shortId = notif.id.slice(0, 6);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ticket_${safeName}_${shortId}.txt"`);
    res.send(lines.join('\n'));
  }

  @Patch(':id/read')
  markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.notifications.markRead(user.tenantId, user.userId, id);
  }

  @Post('read-all')
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notifications.markAllRead(user.tenantId, user.userId);
  }

  @Post(':id/claim')
  claimPurchase(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.notifications.claimPurchaseAlert(user.tenantId, user.userId, id);
  }
}
