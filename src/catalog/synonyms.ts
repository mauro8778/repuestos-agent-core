const ARG_WORKSHOP_SYNONYMS: Record<string, string> = {
  burro: 'arranque',
  'burro de arranque': 'motor arranque',
  crapodina: 'ruleman empuje',
  optica: 'faro delantero',
  óptica: 'faro delantero',
  homocinetica: 'junta homocinetica',
  homocinética: 'junta homocinetica',
  'poly v': 'correa multicanal',
  polyv: 'correa multicanal',
  'kit distribucion': 'kit distribucion',
  'pata de motor': 'soporte motor',
  taco: 'soporte motor',
  parrilla: 'brazo suspension',
  bieleta: 'barra estabilizadora',
  ruleman: 'rodamiento',
  bujia: 'bujia encendido',
  bujía: 'bujia encendido',
};

export function normalizeWorkshopTerms(raw: string): string {
  let normalized = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [slang, standard] of Object.entries(ARG_WORKSHOP_SYNONYMS)) {
    const cleanSlang = slang
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const regex = new RegExp(`\\b${cleanSlang}\\b`, 'g');
    if (regex.test(normalized)) {
      normalized = `${normalized} ${standard}`;
    }
  }

  return normalized.trim();
}
