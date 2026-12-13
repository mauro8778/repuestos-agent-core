import { QuickIntentType } from './intent-router.types';

export interface QuickIntentSeedPhrase {
  intent: QuickIntentType | 'QUOTE_PART' | 'OPEN_CONVERSATION';
  phrase: string;
}

export const QUICK_INTENT_SEED_PHRASES: QuickIntentSeedPhrase[] = [
  // PAYMENT_METHODS
  { intent: 'PAYMENT_METHODS', phrase: 'que medios de pago aceptan tarjetas billeteras qr naranja x mercado pago' },
  { intent: 'PAYMENT_METHODS', phrase: 'che laburan con naranja x o qr o billetera virtual' },
  { intent: 'PAYMENT_METHODS', phrase: 'se puede pagar con tarjeta en cuotas o transferencia bancaria' },
  { intent: 'PAYMENT_METHODS', phrase: 'aceptan mercado pago transferencia alias cbu efectivo' },
  { intent: 'PAYMENT_METHODS', phrase: 'hacen descuento pagando en efectivo o transferencia' },
  { intent: 'PAYMENT_METHODS', phrase: 'tienen cuotas sin interes con visa o mastercard' },
  { intent: 'PAYMENT_METHODS', phrase: 'puedo abonar con cuenta dni o modo en el local' },
  { intent: 'PAYMENT_METHODS', phrase: 'como se puede pagar el pedido al retirar' },

  // SHIPPING_DELIVERY
  { intent: 'SHIPPING_DELIVERY', phrase: 'hacen envios a domicilio moto o despachan al interior por micro' },
  { intent: 'SHIPPING_DELIVERY', phrase: 'despachan encomienda por micro a cordoba o al interior' },
  { intent: 'SHIPPING_DELIVERY', phrase: 'mandan en moto mensajeria en el dia por zona' },
  { intent: 'SHIPPING_DELIVERY', phrase: 'trabajan con via cargo andreani o correo argentino' },
  { intent: 'SHIPPING_DELIVERY', phrase: 'puedo mandar un comisionista o uber moto a retirar' },
  { intent: 'SHIPPING_DELIVERY', phrase: 'se puede pasar a retirar directo por el mostrador' },
  { intent: 'SHIPPING_DELIVERY', phrase: 'cuanto demora en llegar el envio a domicilio' },

  // BUSINESS_HOURS
  { intent: 'BUSINESS_HOURS', phrase: 'a que hora abren y cierran trabajan de corrido al mediodia sabados' },
  { intent: 'BUSINESS_HOURS', phrase: 'che laburan de corrido al mediodia o cortan' },
  { intent: 'BUSINESS_HOURS', phrase: 'estan abiertos los sabados a la tarde o feriados' },
  { intent: 'BUSINESS_HOURS', phrase: 'hasta que hora puedo pasar hoy por el mostrador' },
  { intent: 'BUSINESS_HOURS', phrase: 'en que horario atienden al publico' },
  { intent: 'BUSINESS_HOURS', phrase: 'abren hoy a la mañana temprano' },

  // LOCATION_ADDRESS
  { intent: 'LOCATION_ADDRESS', phrase: 'donde queda el local por que calle o zona estan direccion' },
  { intent: 'LOCATION_ADDRESS', phrase: 'por que calle andan ustedes para pasar a buscarlo' },
  { intent: 'LOCATION_ADDRESS', phrase: 'me pasas la ubicacion de google maps o altura exacta' },
  { intent: 'LOCATION_ADDRESS', phrase: 'en que barrio o partido estan ubicados' },
  { intent: 'LOCATION_ADDRESS', phrase: 'cerca de que avenida o estacion quedan' },

  // BUY_HOW_TO
  { intent: 'BUY_HOW_TO', phrase: 'como es la compra por aca venden al publico o solo talleres' },
  { intent: 'BUY_HOW_TO', phrase: 'venden a particulares por unidad o es solo mayorista' },
  { intent: 'BUY_HOW_TO', phrase: 'como hago para encargarles y pagar un repuesto' },
  { intent: 'BUY_HOW_TO', phrase: 'se compra directo por whatsapp o tienen pagina web' },
  { intent: 'BUY_HOW_TO', phrase: 'necesito comprar unas cosas como es la metodologia' },

  // CONFIRM_PURCHASE
  { intent: 'CONFIRM_PURCHASE', phrase: 'dale me sirve guardamelo separamelo para comprarlo o mandar comisionista' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'guardamelo que mando un comisionista a buscarlo' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'excelente me lo llevo armame el pedido por favor' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'pasame el alias o link asi ya te transfiero la seña' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'confirmame el pedido que paso hoy a retirarlo' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'sisi todo mandame todo el combo completo' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'separa para retirar hoy por el local mostrador' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'dale coordinamos el envio a domicilio' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'si separame todos los repuestos que me cotizaste' },
  { intent: 'CONFIRM_PURCHASE', phrase: 'paso hoy a la tarde a retirarlo por mostrador' },

  // INVOICE_FACTURA
  { intent: 'INVOICE_FACTURA', phrase: 'emiten factura a para empresa o responsable inscripto' },
  { intent: 'INVOICE_FACTURA', phrase: 'hacen factura b consumidor final con cuit' },
  { intent: 'INVOICE_FACTURA', phrase: 'los precios publicados incluyen iva y factura' },

  // WARRANTY_RETURNS
  { intent: 'WARRANTY_RETURNS', phrase: 'tienen garantia de fabrica o cambio si no coincide la medida' },
  { intent: 'WARRANTY_RETURNS', phrase: 'si el mecanico me dice que no le va lo puedo cambiar' },
  { intent: 'WARRANTY_RETURNS', phrase: 'hacen devoluciones o nota de credito si viene fallado' },

  // HUMAN_AGENT
  { intent: 'HUMAN_AGENT', phrase: 'quiero hablar con una persona o vendedor del mostrador' },
  { intent: 'HUMAN_AGENT', phrase: 'pasame con un vendedor real porfa que necesito explicar algo' },
  { intent: 'HUMAN_AGENT', phrase: 'hay alguien del mostrador atendiendo en persona' },
  { intent: 'HUMAN_AGENT', phrase: 'necesito atencion humana directa con un asesor' },

  // SMALL_TALK_STATUS
  { intent: 'SMALL_TALK_STATUS', phrase: 'como andas todo tranqui por ahi' },
  { intent: 'SMALL_TALK_STATUS', phrase: 'como viene la mano hoy todo bien' },
  { intent: 'SMALL_TALK_STATUS', phrase: 'que contas maestro todo en orden' },
  { intent: 'SMALL_TALK_STATUS', phrase: 'todo tranqui vos como estas' },

  // SMALL_TALK_WAIT
  { intent: 'SMALL_TALK_WAIT', phrase: 'bancame cinco minutos que le consulto al mecanico' },
  { intent: 'SMALL_TALK_WAIT', phrase: 'dejame revisar la cedula del auto y te vuelvo a escribir' },
  { intent: 'SMALL_TALK_WAIT', phrase: 'ahora en un rato te confirmo bien' },
  { intent: 'SMALL_TALK_WAIT', phrase: 'lo charlo con mi marido y te aviso' },

  // BOT_IDENTITY
  { intent: 'BOT_IDENTITY', phrase: 'estoy hablando con una computadora o con una persona' },
  { intent: 'BOT_IDENTITY', phrase: 'sos un asistente virtual automatizado' },
  { intent: 'BOT_IDENTITY', phrase: 'como te llamas quien sos' },

  // WRONG_NUMBER
  { intent: 'WRONG_NUMBER', phrase: 'uh disculpame le pifie de conversacion' },
  { intent: 'WRONG_NUMBER', phrase: 'perdon no era para ustedes' },
  { intent: 'WRONG_NUMBER', phrase: 'ya lo resolvi por otro lado muchas gracias igual' },

  // GREETING
  { intent: 'GREETING', phrase: 'hola buen dia' },
  { intent: 'GREETING', phrase: 'buenas tardes gente' },
  { intent: 'GREETING', phrase: 'buenas noches maestro' },

  // THANKS_GOODBYE
  { intent: 'THANKS_GOODBYE', phrase: 'muchas gracias muy amable cualquier cosa te escribo' },
  { intent: 'THANKS_GOODBYE', phrase: 'joya perfecto gracias por la data nos vemos' },
  { intent: 'THANKS_GOODBYE', phrase: 'dale barbaro te aviso mas tarde saludos' },

  // Contrastive QUOTE_PART anchors (prevent false positives on part/vehicle requests)
  { intent: 'QUOTE_PART', phrase: 'tenes este repuesto en stock para mi auto' },
  { intent: 'QUOTE_PART', phrase: 'cuanto cuesta la pieza para mi vehiculo' },
  { intent: 'QUOTE_PART', phrase: 'busco repuestos de motor frenos suspension embrague' },
  { intent: 'QUOTE_PART', phrase: 'te paso modelo año y motorizacion del coche para cotizar' },
  { intent: 'QUOTE_PART', phrase: 'se me rompio una pieza del auto la trabajan' },
  { intent: 'QUOTE_PART', phrase: 'necesito presupuesto de un repuesto automotor' },
  { intent: 'QUOTE_PART', phrase: 'trabajan repuestos alternativos u originales para camioneta' },
  { intent: 'QUOTE_PART', phrase: 'me pasas precio y marca disponible para este modelo' },
  { intent: 'QUOTE_PART', phrase: 'tenes stock para pasar a buscar la pieza hoy' },
  { intent: 'QUOTE_PART', phrase: 'estoy buscando el kit completo para hacerle el service al auto' },
  { intent: 'QUOTE_PART', phrase: 'te mando foto de la cedula verde para ver que pieza lleva' },
  { intent: 'QUOTE_PART', phrase: 'cuanto sale el radiador bomba o alternador' },

  // Contrastive OPEN_CONVERSATION anchors (route open chat to Tier 3 LLM CONVERSATION)
  { intent: 'OPEN_CONVERSATION', phrase: 'te hago una consulta general sin comprar nada' },
  { intent: 'OPEN_CONVERSATION', phrase: 'que opinas que me recomendas de mecanica mantenimiento' },
  { intent: 'OPEN_CONVERSATION', phrase: 'armame un componente codigo en react javascript python' },
  { intent: 'OPEN_CONVERSATION', phrase: 'contame un chiste o charlemos un rato' },
  { intent: 'OPEN_CONVERSATION', phrase: 'hoy tuve un dia complicado se me quedo el coche' },
  { intent: 'OPEN_CONVERSATION', phrase: 'cual es la diferencia tecnica entre estos dos tipos' },
  { intent: 'OPEN_CONVERSATION', phrase: 'te queria comentar una cosa' },
  { intent: 'OPEN_CONVERSATION', phrase: 'cada cuantos kilometros conviene cambiar o revisar esto' },
  { intent: 'OPEN_CONVERSATION', phrase: 'por que hace ruido el motor o vibra al frenar' },
  { intent: 'OPEN_CONVERSATION', phrase: 'solo estaba probando como contestas' },
  { intent: 'OPEN_CONVERSATION', phrase: 'decime la verdad que pensas sobre esto' },
  { intent: 'OPEN_CONVERSATION', phrase: 'podemos hablar de cualquier tema que no sea vender' },
];
