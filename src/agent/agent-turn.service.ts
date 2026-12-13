import { Injectable } from '@nestjs/common';
import { Conversation, ConversationState, NotificationType, Tenant } from '@prisma/client';
import { CatalogMatch, CatalogSearchService } from '../catalog/catalog-search.service';
import { CrossSellService } from '../catalog/cross-sell.service';
import { HandoffService, QuotedTicketItem, VehicleContext } from '../handoff/handoff.service';
import { IntentRouterService } from '../intent-router/intent-router.service';
import { ResolutionLayer } from '../intent-router/intent-router.types';
import { QuickReplyBuilderService } from '../intent-router/quick-reply-builder.service';
import { normalizeIntentText } from '../intent-router/text-normalizer';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { PartSearchGroup, ResponseBuilderService } from './response-builder.service';
import { ConversationTurnMessage, ImageAttachment, SlotExtractorService } from './slot-extractor.service';

export interface ExecuteTurnParams {
  tenant: Tenant;
  conversation: Conversation;
  textMessages: string[];
  audioAttachments: Array<{ base64: string; mimetype: string }>;
  imageAttachments?: ImageAttachment[];
  recentHistory?: ConversationTurnMessage[];
  dryRunHandoff?: boolean;
}

export interface ExecuteTurnResult {
  replyText: string;
  resolvedBy: ResolutionLayer;
  intent: string;
  confidence: number | null;
  matchedPattern: string | null;
  latencyMs: number;
  state: ConversationState;
  vehicleContext: VehicleContext;
  matches: CatalogMatch[];
  relatedMatches: CatalogMatch[];
  visionInfo: {
    imageAnalysisType?: string | null;
    detectedSkuOrOem?: string | null;
    imageObservation?: string | null;
  } | null;
  sellerNotification: string | null;
}

@Injectable()
export class AgentTurnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intentRouter: IntentRouterService,
    private readonly quickReplyBuilder: QuickReplyBuilderService,
    private readonly slotExtractor: SlotExtractorService,
    private readonly catalogSearch: CatalogSearchService,
    private readonly crossSell: CrossSellService,
    private readonly responseBuilder: ResponseBuilderService,
    private readonly handoff: HandoffService,
    private readonly notifications: NotificationsService,
  ) {}

  async executeTurn(params: ExecuteTurnParams): Promise<ExecuteTurnResult> {
    const start = Date.now();
    const {
      tenant,
      conversation,
      textMessages,
      audioAttachments,
      imageAttachments = [],
      recentHistory = [],
      dryRunHandoff = false,
    } = params;
    const prevCtx = (conversation.vehicleContext as VehicleContext) ?? {};
    const hasActiveQuoteOrPart =
      conversation.state === ConversationState.QUOTED || Boolean(prevCtx.part);
    const fullTranscript = this.buildTranscript(
      recentHistory,
      textMessages,
      imageAttachments.length > 0,
    );

    const route = await this.intentRouter.routeQuickIntent({
      textMessages,
      hasAudio: audioAttachments.length > 0,
      hasImage: imageAttachments.length > 0,
      tenantId: tenant.id,
      hasActiveQuoteOrPart,
      isQuotedState: conversation.state === ConversationState.QUOTED,
    });

    if (route.matched) {
      const quick = this.quickReplyBuilder.build({
        intent: route.intent,
        tenant,
        vehicleContext: prevCtx,
        hasActiveQuoteOrPart,
        hasPriorMessages: recentHistory.length > 0,
      });

      let nextState = conversation.state;
      let matches: CatalogMatch[] = [];
      let relatedMatches: CatalogMatch[] = [];
      let ticketItems: QuotedTicketItem[] = [];
      let sellerNotification: string | null = null;

      if (quick.triggerHandoff) {
        let handoffItems: CatalogMatch[] = [];
        let handoffReason = quick.triggerHandoff.reason;

        if (route.intent === 'CONFIRM_PURCHASE') {
          const resolved = await this.resolvePurchaseHandoffItems(
            tenant,
            prevCtx,
            textMessages,
            quick.triggerHandoff.reason,
          );
          matches = resolved.matches;
          relatedMatches = resolved.relatedMatches;
          handoffItems = resolved.handoffItems;
          ticketItems = resolved.ticketItems;
          handoffReason = resolved.reason;
        } else {
          const searchQuery = [prevCtx.part, prevCtx.brand, prevCtx.model, prevCtx.engine]
            .filter(Boolean)
            .join(' ');
          if (searchQuery) {
            matches = await this.catalogSearch.searchParts(
              tenant.id,
              searchQuery,
              Number(tenant.markupMultiplier),
              4,
              prevCtx.model,
            );
          }
          handoffItems = matches;
          ticketItems = this.toTicketItems(matches, 1, false);
        }

        nextState = ConversationState.HUMAN_TAKEOVER;
        if (dryRunHandoff) {
          sellerNotification = this.buildSellerPreview(
            prevCtx,
            handoffReason,
            handoffItems,
            ticketItems,
            fullTranscript,
          );
          await this.emitDryRunHandoffNotification(
            tenant.id,
            conversation,
            prevCtx,
            handoffReason,
            handoffItems,
            ticketItems,
            fullTranscript,
          );
        } else {
          await this.handoff.notifySellerAndPause({
            tenantId: tenant.id,
            channel: conversation.channel,
            conversationId: conversation.id,
            evolutionInstance: tenant.evolutionInstance,
            sellerNotifyPhone: tenant.sellerNotifyPhone,
            customerPhone: conversation.customerPhone,
            customerName: conversation.customerName,
            vehicle: prevCtx,
            reason: handoffReason,
            matchedItems: handoffItems,
            ticketItems,
            transcript: fullTranscript,
          });
        }
      }

      if (dryRunHandoff || !quick.triggerHandoff) {
        await this.prisma.conversation.update({
          where: { id: conversation.id },
          data: {
            state: nextState,
            ...(route.intent === 'CONFIRM_PURCHASE'
              ? {
                  vehicleContext: {
                    ...prevCtx,
                    quotedItems: ticketItems,
                  } as object,
                }
              : {}),
          },
        });
      } else if (route.intent === 'CONFIRM_PURCHASE') {
        await this.prisma.conversation.update({
          where: { id: conversation.id },
          data: {
            vehicleContext: {
              ...prevCtx,
              quotedItems: ticketItems,
            } as object,
          },
        });
      }

      return {
        replyText: quick.replyText,
        resolvedBy: route.layer,
        intent: route.intent,
        confidence: route.confidence,
        matchedPattern: route.matchedPattern,
        latencyMs: Date.now() - start,
        state: nextState,
        vehicleContext: prevCtx,
        matches,
        relatedMatches,
        visionInfo: null,
        sellerNotification,
      };
    }

    const captions = imageAttachments
      .map((img) => img.caption?.trim())
      .filter((c): c is string => Boolean(c));
    const mergedTexts = [...textMessages, ...captions];

    // Capa 3: Fallback multimodal (Texto + Audio + Imagen Vision) con Gemini LLM + Zod
    const extracted = await this.slotExtractor.extract({
      textMessages: mergedTexts,
      audioAttachments,
      imageAttachments,
      previousContext: prevCtx,
      recentHistory,
      businessName: tenant.businessName,
      companyProfile: {
        businessHours: tenant.businessHours,
        address: tenant.address,
        paymentMethods: tenant.paymentMethods,
        shippingInfo: tenant.shippingInfo,
        companyInfo: tenant.companyInfo,
      },
    });

    const visionInfo =
      imageAttachments.length > 0
        ? {
            imageAnalysisType: extracted.imageAnalysisType ?? null,
            detectedSkuOrOem: extracted.detectedSkuOrOem ?? null,
            imageObservation: extracted.imageObservation ?? null,
          }
        : null;

    if (extracted.intent === 'CONVERSATION' || extracted.intent === 'FAQ_STORE') {
      return {
        replyText: extracted.conversationalReply?.trim() || 'Contame nomás, acá te leo.',
        resolvedBy: 'LLM',
        intent: extracted.intent,
        confidence: null,
        matchedPattern: null,
        latencyMs: Date.now() - start,
        state: conversation.state,
        vehicleContext: prevCtx,
        matches: [],
        relatedMatches: [],
        visionInfo,
        sellerNotification: null,
      };
    }

    const modelChanged =
      Boolean(extracted.model && prevCtx.model) &&
      normalizeIntentText(extracted.model!) !== normalizeIntentText(prevCtx.model!);
    const brandChanged =
      Boolean(extracted.brand && prevCtx.brand) &&
      normalizeIntentText(extracted.brand!) !== normalizeIntentText(prevCtx.brand!);
    const switchedVehicle = Boolean(extracted.isNewVehicle || modelChanged || brandChanged);

    const nextVehicle: VehicleContext = switchedVehicle
      ? {
          brand: extracted.brand ?? null,
          model: extracted.model ?? null,
          year: extracted.year ?? null,
          engine: extracted.engine ?? null,
          part: extracted.part ?? prevCtx.part ?? null,
          vinOrPlate: extracted.vinOrPlate ?? null,
        }
      : {
          brand: extracted.brand ?? prevCtx.brand ?? null,
          model: extracted.model ?? prevCtx.model ?? null,
          year: extracted.year ?? prevCtx.year ?? null,
          engine: extracted.engine ?? prevCtx.engine ?? null,
          part: extracted.part ?? prevCtx.part ?? null,
          vinOrPlate: extracted.vinOrPlate ?? prevCtx.vinOrPlate ?? null,
          quotedItems: prevCtx.quotedItems,
          missingParts: prevCtx.missingParts,
        };

    let replyText = '';
    let nextState = switchedVehicle ? ConversationState.COLLECTING_VEHICLE : conversation.state;
    let matches: CatalogMatch[] = [];
    let relatedMatches: CatalogMatch[] = [];
    let sellerNotification: string | null = null;
    const markup = Number(tenant.markupMultiplier);

    const searchQuery = [nextVehicle.part, nextVehicle.brand, nextVehicle.model, nextVehicle.engine]
      .filter(Boolean)
      .join(' ');

    if (extracted.intent === 'CONFIRM_PURCHASE') {
      const resolved = await this.resolvePurchaseHandoffItems(
        tenant,
        nextVehicle,
        mergedTexts,
        'Cliente listo para cerrar compra',
        extracted.confirmedItems ?? undefined,
      );
      nextVehicle.quotedItems = resolved.ticketItems;
      matches = resolved.matches;
      relatedMatches = resolved.relatedMatches;
      replyText =
        '¡Listo! Ya le pasé tu pedido al vendedor de mostrador para coordinar el pago y la entrega.';
      nextState = ConversationState.HUMAN_TAKEOVER;
      if (dryRunHandoff) {
        sellerNotification = this.buildSellerPreview(
          nextVehicle,
          resolved.reason,
          resolved.handoffItems,
          resolved.ticketItems,
          fullTranscript,
        );
        await this.emitDryRunHandoffNotification(
          tenant.id,
          conversation,
          nextVehicle,
          resolved.reason,
          resolved.handoffItems,
          resolved.ticketItems,
          fullTranscript,
        );
      } else {
        await this.handoff.notifySellerAndPause({
          tenantId: tenant.id,
          channel: conversation.channel,
          conversationId: conversation.id,
          evolutionInstance: tenant.evolutionInstance,
          sellerNotifyPhone: tenant.sellerNotifyPhone,
          customerPhone: conversation.customerPhone,
          customerName: conversation.customerName,
          vehicle: nextVehicle,
          reason: resolved.reason,
          matchedItems: resolved.handoffItems,
          ticketItems: resolved.ticketItems,
          transcript: fullTranscript,
        });
      }
    } else {
      // 1) Si detectó un código SKU / OEM (ej. foto de caja o repuesto), buscar primero por código exacto/parcial
      if (extracted.detectedSkuOrOem) {
        matches = await this.catalogSearch.searchBySkuOrCode(
          tenant.id,
          extracted.detectedSkuOrOem,
          markup,
        );
        if (matches.length > 0 && !nextVehicle.part) {
          nextVehicle.part = extracted.part ?? matches[0].rawDescription;
        }
      }

      if (matches.length > 0) {
        const skuQty =
          extracted.requestedParts?.[0]?.qty && extracted.requestedParts[0].qty > 0
            ? extracted.requestedParts[0].qty
            : this.extractExplicitQtyFromText(mergedTexts.join(' '));

        if (tenant.showPrices) {
          relatedMatches = await this.crossSell.findRelatedParts({
            tenantId: tenant.id,
            vehicle: nextVehicle,
            primaryPart: nextVehicle.part,
            primaryMatches: matches,
            llmSuggestedTerms: extracted.suggestedRelatedParts ?? [],
            markupMultiplier: markup,
            maxSuggestions: 3,
          });
        }
        nextVehicle.quotedItems = [
          ...this.toTicketItems(matches, skuQty, false),
          ...this.toTicketItems(relatedMatches, skuQty, true),
        ];
        nextVehicle.missingParts = [];
        replyText = this.responseBuilder.buildCatalogReply({
          vehicle: nextVehicle,
          matches,
          relatedMatches,
          showPrices: tenant.showPrices,
          imageObservation: extracted.imageObservation,
          qty: skuQty,
        });
        nextState = ConversationState.QUOTED;
      } else {
        const missingPrompt = this.responseBuilder.buildMissingFieldsPrompt(
          nextVehicle,
          extracted.imageObservation,
          extracted.imageAnalysisType,
        );
        if (missingPrompt) {
          replyText = missingPrompt;
        } else {
          const requestedParts =
            extracted.requestedParts && extracted.requestedParts.length > 0
              ? extracted.requestedParts.map((p) => ({
                  name: p.name.trim(),
                  qty: p.qty && p.qty > 0 ? p.qty : 1,
                }))
              : nextVehicle.part
                ? [{ name: nextVehicle.part, qty: 1 }]
                : [];

          if (requestedParts.length > 1) {
            nextVehicle.part = requestedParts.map((p) => p.name).join(', ');
          }

          const groups: PartSearchGroup[] = [];
          const seenMatchSku = new Set<string>();
          const seenRelSku = new Set<string>();
          const ticketAccumulator: QuotedTicketItem[] = [];
          const missingParts: string[] = [];

          for (const reqPart of requestedParts) {
            const q = [reqPart.name, nextVehicle.brand, nextVehicle.model, nextVehicle.engine]
              .filter(Boolean)
              .join(' ');
            const partMatches = q
              ? await this.catalogSearch.searchParts(
                  tenant.id,
                  q,
                  markup,
                  requestedParts.length > 1 ? 2 : 4,
                  nextVehicle.model,
                  reqPart.name,
                )
              : [];

            const partRelated =
              tenant.showPrices && partMatches.length > 0
                ? await this.crossSell.findRelatedParts({
                    tenantId: tenant.id,
                    vehicle: nextVehicle,
                    primaryPart: reqPart.name,
                    primaryMatches: partMatches,
                    llmSuggestedTerms: extracted.suggestedRelatedParts ?? [],
                    markupMultiplier: markup,
                    maxSuggestions: 3,
                  })
                : [];

            groups.push({
              requestedName: reqPart.name,
              qty: reqPart.qty,
              matches: partMatches,
              relatedMatches: partRelated,
            });

            if (partMatches.length === 0) {
              missingParts.push(`${reqPart.qty > 1 ? `${reqPart.qty}x ` : ''}${reqPart.name}`);
            } else {
              for (const m of partMatches) {
                if (!seenMatchSku.has(m.sku)) {
                  seenMatchSku.add(m.sku);
                  matches.push(m);
                  ticketAccumulator.push({
                    sku: m.sku,
                    rawDescription: m.rawDescription,
                    partBrand: m.partBrand,
                    unitPrice: m.finalPrice,
                    qty: reqPart.qty,
                    subtotal: m.finalPrice * reqPart.qty,
                    isSuggested: false,
                  });
                }
              }
              for (const rel of partRelated) {
                if (!seenRelSku.has(rel.sku)) {
                  seenRelSku.add(rel.sku);
                  relatedMatches.push(rel);
                }
                if (!seenMatchSku.has(rel.sku) && !ticketAccumulator.some((t) => t.sku === rel.sku)) {
                  ticketAccumulator.push({
                    sku: rel.sku,
                    rawDescription: rel.rawDescription,
                    partBrand: rel.partBrand,
                    unitPrice: rel.finalPrice,
                    qty: reqPart.qty,
                    subtotal: rel.finalPrice * reqPart.qty,
                    isSuggested: true,
                  });
                }
              }
            }
          }

          nextVehicle.quotedItems = ticketAccumulator;
          nextVehicle.missingParts = missingParts;

          if (!tenant.showPrices || matches.length === 0) {
            const shouldPauseBot = !tenant.showPrices;
            replyText = tenant.showPrices
              ? this.responseBuilder.buildNoMatchReply(nextVehicle, extracted.imageObservation)
              : this.responseBuilder.buildMultiPartReply({
                  vehicle: nextVehicle,
                  groups,
                  showPrices: false,
                  imageObservation: extracted.imageObservation,
                });
            nextState = shouldPauseBot
              ? ConversationState.HUMAN_TAKEOVER
              : ConversationState.COLLECTING_VEHICLE;
            const reason =
              matches.length === 0
                ? 'Sin match directo en lista (consultar proveedor/mostrador)'
                : 'Cotización en mostrador';
            if (dryRunHandoff) {
              sellerNotification = this.buildSellerPreview(
                nextVehicle,
                reason,
                matches,
                [],
                fullTranscript,
              );
              await this.emitDryRunHandoffNotification(
                tenant.id,
                conversation,
                nextVehicle,
                reason,
                matches,
                [],
                fullTranscript,
              );
            } else {
              await this.handoff.notifySellerAndPause({
                tenantId: tenant.id,
                channel: conversation.channel,
                conversationId: conversation.id,
                evolutionInstance: tenant.evolutionInstance,
                sellerNotifyPhone: tenant.sellerNotifyPhone,
                customerPhone: conversation.customerPhone,
                customerName: conversation.customerName,
                vehicle: nextVehicle,
                reason,
                matchedItems: matches,
                ticketItems: [],
                transcript: fullTranscript,
                pauseBot: shouldPauseBot,
              });
            }
          } else {
            replyText =
              groups.length > 1
                ? this.responseBuilder.buildMultiPartReply({
                    vehicle: nextVehicle,
                    groups,
                    showPrices: true,
                    imageObservation: extracted.imageObservation,
                  })
                : this.responseBuilder.buildCatalogReply({
                    vehicle: nextVehicle,
                    matches,
                    relatedMatches,
                    showPrices: true,
                    imageObservation: extracted.imageObservation,
                    qty: groups[0]?.qty ?? 1,
                  });
            nextState = ConversationState.QUOTED;

            if (missingParts.length > 0) {
              const partialTicket = ticketAccumulator.filter((t) => !t.isSuggested);
              const partialReason = `Cotización parcial (${missingParts.length} faltante(s) para mostrador)`;
              if (dryRunHandoff) {
                sellerNotification = this.buildSellerPreview(
                  nextVehicle,
                  partialReason,
                  matches,
                  partialTicket,
                  fullTranscript,
                );
                await this.emitDryRunHandoffNotification(
                  tenant.id,
                  conversation,
                  nextVehicle,
                  partialReason,
                  matches,
                  partialTicket,
                  fullTranscript,
                );
              } else {
                await this.handoff.notifySellerAndPause({
                  tenantId: tenant.id,
                  channel: conversation.channel,
                  conversationId: conversation.id,
                  evolutionInstance: tenant.evolutionInstance,
                  sellerNotifyPhone: tenant.sellerNotifyPhone,
                  customerPhone: conversation.customerPhone,
                  customerName: conversation.customerName,
                  vehicle: nextVehicle,
                  reason: partialReason,
                  matchedItems: matches,
                  ticketItems: partialTicket,
                  transcript: fullTranscript,
                  pauseBot: false,
                });
              }
            }
          }
        }
      }
    }

    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        vehicleContext: nextVehicle as object,
        state: nextState,
      },
    });

    return {
      replyText,
      resolvedBy: 'LLM',
      intent: extracted.intent,
      confidence: null,
      matchedPattern: null,
      latencyMs: Date.now() - start,
      state: nextState,
      vehicleContext: nextVehicle,
      matches,
      relatedMatches,
      visionInfo,
      sellerNotification,
    };
  }

  private async resolvePurchaseHandoffItems(
    tenant: Tenant,
    vehicle: VehicleContext,
    textMessages: string[],
    baseReason: string,
    llmConfirmedItems?: Array<{ skuOrName: string; qty?: number }>,
  ): Promise<{
    matches: CatalogMatch[];
    relatedMatches: CatalogMatch[];
    handoffItems: CatalogMatch[];
    ticketItems: QuotedTicketItem[];
    reason: string;
  }> {
    const normalizedMsg = normalizeIntentText(textMessages.join(' '));
    const onlyPrimary = /\b(solo|sola|solamente|unicamente|sin sugerencias|sin el kit)\b/.test(
      normalizedMsg,
    );
    const wantsCombo =
      !onlyPrimary &&
      /\b(si|sisi|dale|todo|todos|todas|combo|completo|ambos|ambas|los dos|las dos|los tres|las tres|tope|fuelle|cazoleta|sumame|agregame|tambien)\b/.test(
        normalizedMsg,
      );

    if (vehicle.quotedItems && vehicle.quotedItems.length > 0) {
      let ticketItems: QuotedTicketItem[] = [];

      if (llmConfirmedItems && llmConfirmedItems.length > 0) {
        const matchedMap = new Map<string, QuotedTicketItem>();
        for (const reqItem of llmConfirmedItems) {
          const needle = normalizeIntentText(reqItem.skuOrName);
          const found = vehicle.quotedItems.find(
            (q) =>
              normalizeIntentText(q.sku) === needle ||
              normalizeIntentText(q.rawDescription).includes(needle) ||
              needle.includes(normalizeIntentText(q.sku)),
          );
          if (found) {
            const qty = reqItem.qty && reqItem.qty > 0 ? reqItem.qty : found.qty;
            const existing = matchedMap.get(found.sku);
            if (existing) {
              existing.qty += qty;
              existing.subtotal = existing.unitPrice * existing.qty;
            } else {
              matchedMap.set(found.sku, {
                ...found,
                qty,
                subtotal: found.unitPrice * qty,
              });
            }
          }
        }
        ticketItems = Array.from(matchedMap.values());
      }

      if (ticketItems.length === 0) {
        ticketItems = wantsCombo
          ? vehicle.quotedItems
          : vehicle.quotedItems.filter((it) => !it.isSuggested);
      }

      const finalTicket = ticketItems.length > 0 ? ticketItems : vehicle.quotedItems;
      const toMatch = (it: QuotedTicketItem): CatalogMatch => ({
        id: it.sku,
        sku: it.sku,
        rawDescription: it.rawDescription,
        partBrand: it.partBrand ?? null,
        finalPrice: it.unitPrice,
        stockQty: null,
        score: 1,
      });
      const matches = vehicle.quotedItems.filter((it) => !it.isSuggested).map(toMatch);
      const relatedMatches = vehicle.quotedItems.filter((it) => it.isSuggested).map(toMatch);
      return {
        matches,
        relatedMatches,
        handoffItems: finalTicket.map(toMatch),
        ticketItems: finalTicket,
        reason:
          wantsCombo && relatedMatches.length > 0
            ? `${baseReason} (combo completo con sugeridos)`
            : baseReason,
      };
    }

    const markup = Number(tenant.markupMultiplier);
    const searchQuery = [vehicle.part, vehicle.brand, vehicle.model, vehicle.engine]
      .filter(Boolean)
      .join(' ');
    const matches = searchQuery
      ? await this.catalogSearch.searchParts(tenant.id, searchQuery, markup, 4, vehicle.model)
      : [];

    const relatedMatches =
      matches.length > 0
        ? await this.crossSell.findRelatedParts({
            tenantId: tenant.id,
            vehicle,
            primaryPart: vehicle.part,
            primaryMatches: matches,
            markupMultiplier: markup,
            maxSuggestions: 3,
          })
        : [];

    if (wantsCombo && relatedMatches.length > 0) {
      const seen = new Set<string>();
      const handoffItems: CatalogMatch[] = [];
      const ticketItems: QuotedTicketItem[] = [];
      for (const item of [...matches, ...relatedMatches]) {
        if (seen.has(item.sku)) continue;
        seen.add(item.sku);
        handoffItems.push(item);
        ticketItems.push({
          sku: item.sku,
          rawDescription: item.rawDescription,
          partBrand: item.partBrand,
          unitPrice: item.finalPrice,
          qty: 1,
          subtotal: item.finalPrice,
        });
      }
      return {
        matches,
        relatedMatches,
        handoffItems,
        ticketItems,
        reason: `${baseReason} (combo completo con sugeridos)`,
      };
    }

    return {
      matches,
      relatedMatches,
      handoffItems: matches,
      ticketItems: this.toTicketItems(matches, 1, false),
      reason: baseReason,
    };
  }

  private extractExplicitQtyFromText(text: string): number {
    const m = text.match(/(?:necesito|quiero|dame|cotizame|pasame|mando|mandame|busco|son)\s+(\d{1,3})\b/i)
      ?? text.match(/^\s*(\d{1,3})\s+[a-zA-Z]/);
    if (!m) return 1;
    const n = Number(m[1]);
    return Number.isInteger(n) && n >= 1 && n <= 999 ? n : 1;
  }

  private toTicketItems(
    items: CatalogMatch[],
    qty: number,
    isSuggested: boolean,
  ): QuotedTicketItem[] {
    return items.map((m) => ({
      sku: m.sku,
      rawDescription: m.rawDescription,
      partBrand: m.partBrand,
      unitPrice: m.finalPrice,
      qty,
      subtotal: m.finalPrice * qty,
      isSuggested,
    }));
  }

  private buildTranscript(
    recentHistory: ConversationTurnMessage[],
    currentTexts: string[],
    hasImage: boolean,
  ): string {
    const lines = recentHistory.map(
      (m) => `${m.role === 'CUSTOMER' ? 'Cliente' : 'Bot'}: ${m.content}`,
    );
    const current = currentTexts.join(' ').trim();
    if (current || hasImage) {
      lines.push(`Cliente: ${current || '[Imagen adjunta]'}`);
    }
    return lines.join('\n');
  }

  private buildSellerPreview(
    vehicle: VehicleContext,
    reason: string,
    matches: CatalogMatch[],
    ticketItems: QuotedTicketItem[] = [],
    transcript?: string,
  ): string {
    const vehicleLine = [vehicle.brand, vehicle.model, vehicle.year, vehicle.engine]
      .filter(Boolean)
      .join(' ');
    const finalTicket =
      ticketItems.length > 0 ? ticketItems : this.toTicketItems(matches, 1, false);
    const total = finalTicket.reduce((acc, it) => acc + it.subtotal, 0);

    const items =
      finalTicket.length > 0
        ? [
            ...finalTicket.map(
              (it) =>
                `• ${it.qty}x ${it.sku} (${it.partBrand ?? 'Genérico'}): $${it.unitPrice.toLocaleString('es-AR')} c/u = $${it.subtotal.toLocaleString('es-AR')}`,
            ),
            `💰 TOTAL ESTIMADO: $${total.toLocaleString('es-AR')}`,
          ].join('\n')
        : '• Sin match automático en lista (revisar en mostrador)';

    const missingBlock =
      vehicle.missingParts && vehicle.missingParts.length > 0
        ? `\n\n❌ Faltantes a cotizar:\n${vehicle.missingParts.map((p) => `• ${p}`).join('\n')}`
        : '';

    const transcriptBlock = transcript
      ? `\n\n💬 Conversación:\n${transcript.slice(-900)}`
      : '';

    return `🧾 TICKET MOSTRADOR (${reason})\n🚗 Vehículo: ${vehicleLine || 'A confirmar'}\n🔩 Pieza(s): ${vehicle.part || '-'}\n\n📦 Detalle:\n${items}${missingBlock}${transcriptBlock}`;
  }

  private async emitDryRunHandoffNotification(
    tenantId: string,
    conversation: Conversation,
    vehicle: VehicleContext,
    reason: string,
    matches: CatalogMatch[],
    ticketItems: QuotedTicketItem[] = [],
    transcript?: string,
  ): Promise<void> {
    const isPurchase = reason.toLowerCase().includes('compra');
    const vehicleLine = [vehicle.brand, vehicle.model, vehicle.year, vehicle.engine].filter(Boolean).join(' ');
    const finalTicket =
      ticketItems.length > 0 ? ticketItems : this.toTicketItems(matches, 1, false);
    const totalAmount = finalTicket.reduce((acc, it) => acc + it.subtotal, 0);

    await this.notifications.emitAndPersist({
      tenantId,
      conversationId: conversation.id,
      channel: conversation.channel,
      type: isPurchase ? NotificationType.PURCHASE_ALERT : NotificationType.HUMAN_HANDOFF,
      title: isPurchase
        ? `🚨 Compra detectada: ${conversation.customerName || conversation.customerPhone}`
        : `👤 Derivación mostrador: ${conversation.customerName || conversation.customerPhone}`,
      body: `${vehicleLine || 'Vehículo a confirmar'} · ${vehicle.part || 'Ver chat'}${totalAmount > 0 ? ` · Total $${totalAmount.toLocaleString('es-AR')}` : ''}`,
      metadata: {
        customerPhone: conversation.customerPhone,
        customerName: conversation.customerName ?? null,
        reason,
        vehicle,
        ticketItems: finalTicket,
        totalAmount,
        missingParts: vehicle.missingParts ?? [],
        transcript: transcript ?? null,
        matchedItems: matches.map((m) => ({
          sku: m.sku,
          partBrand: m.partBrand,
          finalPrice: m.finalPrice,
          rawDescription: m.rawDescription,
        })),
      },
    });
  }
}
