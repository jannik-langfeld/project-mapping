/** Wählbare Figuren. Sie sehen nur anders aus, damit es fair bleibt; gezeichnet werden sie in `figures.ts`. */
export const SKINS = [
  { id: 'soldier', name: 'Söldner' },
  { id: 'android', name: 'Androide' },
  { id: 'alien', name: 'Alien' },
  { id: 'phantom', name: 'Phantom' },
  { id: 'cosmonaut', name: 'Kosmonaut' },
  { id: 'wolf', name: 'Cyberwolf' },
] as const;
export type SkinId = (typeof SKINS)[number]['id'];
/** Prüft fremde Angaben; Unbekanntes ergibt null. */
export const readSkin = (v: unknown): SkinId | null => SKINS.find((s) => s.id === v)?.id ?? null;
