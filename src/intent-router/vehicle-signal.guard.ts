const YEAR_RE = /\b(19[789]\d|20[0-2]\d)\b/;
const ENGINE_RE = /\b([1-6]\.[0-9]|8v|16v|20v|tdi|hdi|msi|tsi|dci|v6|nafta|diesel|gasoil|gnc|turbo|4x4)\b/;

const VEHICLE_OR_PART_TERMS = new Set([
  'vw', 'volkswagen', 'gol', 'trend', 'voyage', 'saveiro', 'suran', 'amarok', 'vento', 'bora', 'polo',
  'chevrolet', 'corsa', 'classic', 'celta', 'agile', 'onix', 'prisma', 'spin', 'cruze', 'meriva', 'astra', 's10',
  'ford', 'ka', 'fiesta', 'focus', 'ecosport', 'ranger', 'falcon',
  'fiat', 'palio', 'siena', 'uno', 'mobi', 'argo', 'cronos', 'toro', 'strada', 'fiorino', 'duna',
  'renault', 'clio', 'kangoo', 'sandero', 'logan', 'duster', 'oroch', 'kwid', 'megane', 'fluence',
  'peugeot', '206', '207', '208', '307', '308', 'partner', 'citroen', 'c3', 'c4', 'berlingo',
  'toyota', 'hilux', 'sw4', 'etios', 'yaris', 'corolla',
  'honda', 'civic', 'fit', 'hrv', 'nissan', 'frontier', 'march', 'versa', 'sentra', 'kicks',
  'jeep', 'renegade', 'compass', 'sprinter',
  'pastilla', 'pastillas', 'freno', 'frenos', 'disco', 'discos', 'campana', 'amortiguador', 'amortiguadores',
  'espiral', 'cazoleta', 'parrilla', 'rotula', 'extremo', 'bieleta', 'axial', 'cremallera', 'buje',
  'homocinetica', 'semieje', 'fuelle', 'ruleman', 'rodamiento', 'maza', 'embrague', 'crapodina',
  'kit', 'distribucion', 'correa', 'tensor', 'poly', 'polyv', 'bomba', 'agua', 'nafta', 'aceite',
  'filtro', 'filtros', 'bujia', 'bujias', 'bobina', 'burro', 'arranque', 'alternador', 'bateria',
  'radiador', 'electroventilador', 'termostato', 'manguera', 'optica', 'faro', 'paragolpe', 'guardabarro',
  'capot', 'espejo', 'ciguenal', 'leva', 'piston', 'aro', 'aros', 'tapa', 'cilindro', 'junta',
  'valvula', 'reten', 'botador', 'carter', 'pata', 'soporte', 'taco', 'escape', 'sonda',
  'inyector', 'sensor', 'abs', 'bulbo', 'chasis', 'vin', 'patente', 'repuesto', 'repuestos', 'autoparte',
]);

const ASKS_NEW_PART_RE =
  /\b(tenes|tienen|cuanto (sale|cuesta|vale)|precio|busco|necesito|trabajan|viene|cotizame|presupuesto|averiguar|conseguis)\b/;

export function hasPartOrVehicleSignal(normalizedText: string): boolean {
  if (YEAR_RE.test(normalizedText) || ENGINE_RE.test(normalizedText)) {
    return true;
  }
  const tokens = normalizedText.split(' ');
  return tokens.some((token) => VEHICLE_OR_PART_TERMS.has(token));
}

export function asksNewPartQuestion(normalizedText: string): boolean {
  return ASKS_NEW_PART_RE.test(normalizedText);
}
