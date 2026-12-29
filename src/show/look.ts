import { effectById } from '../effects';

/** Wie eine Fläche oder Ebene leuchtet. */
export interface Look {
  effect: string;
  color1: string;
  color2: string;
  speed: number;
  scale: number;
  intensity: number;
  /** Wie stark die Musik mitwirkt, 0 bis 1; ohne Angabe `MUSIC`. */
  music?: number;
  /** Kennung eines eigenen Bilds oder Videos. */
  media?: string;
  text?: string;
  font?: number;
}

/** Licht dazu, abdecken, nur durch das Helle hindurch, das Helle ausstanzen. */
export type Blend = 'add' | 'over' | 'mask' | 'cut';
export const BLENDS: { id: Blend; name: string }[] = [
  { id: 'add', name: 'Licht dazugeben' },
  { id: 'over', name: 'Darüberlegen' },
  { id: 'mask', name: 'Als Schablone: Unteres füllt das Helle' },
  { id: 'cut', name: 'Ausstanzen: Helles wird schwarz' },
];

export interface Layer extends Look {
  blend: Blend;
  hidden?: boolean;
}

export const MAX_LAYERS = 5;
export const MAX_TEXT = 160;
export const MUSIC = 0.5;
export const FONTS: { name: string; css: string }[] = [
  { name: 'Kräftig', css: "900 {} 'Segoe UI', system-ui, sans-serif" },
  { name: 'Plakat', css: "400 {} Impact, 'Arial Narrow', sans-serif" },
  { name: 'Schreibschrift', css: "700 {} 'Segoe Script', 'Brush Script MT', cursive" },
  { name: 'Klassisch', css: "700 {} Georgia, 'Times New Roman', serif" },
  { name: 'Computer', css: "700 {} Consolas, 'Courier New', monospace" },
];

export function lookFor(effectId: string): Look {
  const e = effectById(effectId);
  return { effect: e.id, color1: e.colors[0], color2: e.colors[1], speed: 1, scale: 1, intensity: 1, ...(e.source === 'text' ? { text: 'Hallo!' } : {}) };
}

/** Nur das Aussehen, ohne Lage und Namen; `layers` kommt mit. */
export function pickLook(from: Look & { layers?: Layer[] }): Look & { layers: Layer[] } {
  const { effect, color1, color2, speed, scale, intensity, music, media, text, font } = from;
  return structuredClone({
    effect, color1, color2, speed, scale, intensity,
    ...(music === undefined ? {} : { music }), ...(media ? { media } : {}), ...(text === undefined ? {} : { text }), ...(font ? { font } : {}),
    layers: from.layers ?? [],
  });
}

/** Ersetzt das ganze Aussehen; was der neue Look nicht hat, verschwindet. */
export function putLook(to: Look & { layers?: Layer[] }, look: Look & { layers?: Layer[] }): void {
  for (const key of ['music', 'media', 'text', 'font'] as const) delete to[key];
  Object.assign(to, pickLook(look));
  if (!to.layers?.length) delete to.layers;
}

const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);

export function parseLook(raw: unknown): Look {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<Look>;
  const base = lookFor(String(s.effect));
  const text = typeof s.text === 'string' ? s.text.slice(0, MAX_TEXT) : base.text;
  const font = Math.round(num(s.font, 0, FONTS.length - 1, 0));
  return {
    effect: base.effect,
    color1: color(s.color1, base.color1),
    color2: color(s.color2, base.color2),
    speed: num(s.speed, 0, 3, 1),
    scale: num(s.scale, 0.3, 3, 1),
    intensity: num(s.intensity, 0, 1.5, 1),
    ...(s.music === undefined ? {} : { music: num(s.music, 0, 1, MUSIC) }),
    ...(typeof s.media === 'string' && /^[a-z0-9]{1,20}$/.test(s.media) ? { media: s.media } : {}),
    ...(text === undefined ? {} : { text }),
    ...(font ? { font } : {}),
  };
}

export function parseLayers(raw: unknown): { layers?: Layer[] } {
  if (!Array.isArray(raw)) return {};
  const layers = raw.slice(0, MAX_LAYERS).flatMap((l: Partial<Layer> | null): Layer[] =>
    l && typeof l === 'object'
      ? [{ ...parseLook(l), blend: BLENDS.some((b) => b.id === l.blend) ? l.blend! : 'add', ...(l.hidden === true ? { hidden: true } : {}) }]
      : []);
  return layers.length ? { layers } : {};
}

/** Alle Medien, die ein Aussehen braucht. */
export const mediaOf = (look: Look & { layers?: Layer[] }): string[] =>
  [look, ...(look.layers ?? [])].flatMap((l) => (l.effect === 'media' && l.media ? [l.media] : []));
