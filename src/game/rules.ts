import type { GameId } from './session';

/** Ein einstellbarer Zahlenwert mit Grenzen; `names` macht daraus eine Auswahl. */
export interface Setting {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  def: number;
  unit?: string;
  names?: string[];
}
const RULE_LIST = [
  { key: 'lives', label: 'Leben', min: 1, max: 10, step: 1, def: 3, games: ['brawl'] },
  { key: 'tankLives', label: 'Leben', min: 1, max: 10, step: 1, def: 4, games: ['tanks'] },
  { key: 'stars', label: 'Sterne zum Sieg', min: 1, max: 15, step: 1, def: 5, games: ['climb'] },
  { key: 'bashLives', label: 'Leben', min: 1, max: 10, step: 1, def: 3, games: ['bash'] },
  { key: 'surge', label: 'Abgrund steigt nach (0 = nie)', min: 0, max: 600, step: 15, def: 120, unit: 's', games: ['bash'] },
  { key: 'drops', label: 'Hilfspaket alle (0 = nie)', min: 0, max: 60, step: 1, def: 11, unit: 's', games: ['bash'] },
  { key: 'health', label: 'Energie je Leben', min: 20, max: 400, step: 10, def: 100, games: ['brawl', 'wave'] },
  { key: 'damage', label: 'Schaden', min: 0.2, max: 4, step: 0.1, def: 1, unit: '×', games: ['brawl', 'wave', 'bash'] },
  { key: 'crates', label: 'Waffenkiste alle (0 = nie)', min: 0, max: 40, step: 1, def: 5, unit: 's', games: ['brawl'] },
  { key: 'respawn', label: 'Zurück nach', min: 0.5, max: 10, step: 0.5, def: 1.5, unit: 's', games: ['brawl'] },
  { key: 'speed', label: 'Lauftempo', min: 0.5, max: 2, step: 0.1, def: 1, unit: '×', games: ['climb', 'brawl', 'wave', 'bash'] },
  { key: 'jump', label: 'Sprunghöhe', min: 0.5, max: 2.5, step: 0.1, def: 1, unit: '×', games: ['climb', 'brawl', 'wave', 'bash'] },
  { key: 'turn', label: 'Zeit je Zug', min: 10, max: 120, step: 5, def: 30, unit: 's', games: ['tanks'] },
  { key: 'wind', label: 'Windstärke', min: 0, max: 3, step: 0.25, def: 1, unit: '×', games: ['tanks'] },
  { key: 'waves', label: 'Wellen', min: 3, max: 20, step: 1, def: 10, games: ['wave'] },
  { key: 'threat', label: 'Schwierigkeit', min: 1, max: 3, step: 1, def: 2, names: ['leicht', 'normal', 'schwer'], games: ['wave'] },
  { key: 'reactor', label: 'Energie des Reaktors', min: 100, max: 2000, step: 50, def: 600, games: ['wave'] },
  { key: 'build', label: 'Bauzeit vor jeder Welle', min: 10, max: 90, step: 5, def: 30, unit: 's', games: ['wave'] },
  { key: 'bot', label: 'Computergegner', min: 0, max: 3, step: 1, def: 2, names: ['aus', 'leicht', 'normal', 'schwer'], games: ['brawl', 'tanks', 'bash'] },
] as const satisfies readonly (Setting & { games: readonly GameId[] })[];

export type Rules = Record<(typeof RULE_LIST)[number]['key'], number>;
export const rulesOf = (game: GameId): (Setting & { key: keyof Rules })[] => RULE_LIST.filter((r) => (r.games as readonly GameId[]).includes(game));

/** Übernimmt nur bekannte Werte in ihren Grenzen; Fehlendes bekommt den üblichen Wert. */
export function readSettings<K extends string>(list: readonly (Setting & { key: K })[], raw: unknown): Record<K, number> {
  const all = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(list.map(({ key, min, max, def }) => {
    const v = all[key];
    return [key, typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def];
  })) as Record<K, number>;
}
export const parseRules = (raw: unknown): Rules => readSettings(RULE_LIST, raw);
export const defaultRules = (): Rules => parseRules(null);
