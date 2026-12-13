export type QuickIntentType =
  | 'GREETING'
  | 'SMALL_TALK_STATUS'
  | 'SMALL_TALK_WAIT'
  | 'BOT_IDENTITY'
  | 'WRONG_NUMBER'
  | 'CONFIRM_PURCHASE'
  | 'BUY_HOW_TO'
  | 'PAYMENT_METHODS'
  | 'SHIPPING_DELIVERY'
  | 'BUSINESS_HOURS'
  | 'LOCATION_ADDRESS'
  | 'INVOICE_FACTURA'
  | 'WARRANTY_RETURNS'
  | 'HUMAN_AGENT'
  | 'THANKS_GOODBYE';

export type ResolutionLayer = 'REGEX' | 'VECTOR' | 'LLM';

export type QuickRouteMatch =
  | {
      matched: true;
      layer: 'REGEX' | 'VECTOR';
      intent: QuickIntentType;
      confidence: number;
      matchedPattern: string;
      latencyMs: number;
    }
  | {
      matched: false;
      latencyMs: number;
      skippedReason?: string;
    };
