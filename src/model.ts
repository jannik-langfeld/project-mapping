import { apply, bounds, distance, invert, isConvex, squareToQuad, type Mat3, type Vec2 } from './geometry';
import { EFFECTS, effectById } from './effects';

export type SurfaceKind = 'quad' | 'ellipse' | 'polygon';
/** Bedeutung der Fläche im Spiel. */
export type Role = 'platform' | 'portal' | 'lava' | 'deco';
export const ROLES: { id: Role; name: string }[] = [
  { id: 'platform', name: 'Plattform zum Draufspringen' },
  { id: 'portal', name: 'Portal zum nächsten Portal' },
  { id: 'lava', name: 'Lava, zurück zum Start' },
  { id: 'deco', name: 'Nur Deko' },
];
const defaultRole = (kind: SurfaceKind): Role => (kind === 'ellipse' ? 'portal' : 'platform');

export interface Look {
  effect: string;
  color1: string;
  color2: string;
  speed: number;
  scale: number;
  intensity: number;
}

/** Punkte sind Anteile des Beamerbilds: 0/0 ist oben links, 1/1 unten rechts. */
export interface Surface extends Look {
  id: string;
  name: string;
  kind: SurfaceKind;
  role: Role;
  points: Vec2[];
  visible: boolean;
  seed: number;
}

export interface RoomMap {
  version: 1;
  name: string;
  surfaces: Surface[];
}

export const MAX_POINTS = 32;
/** Effekte rechnen in einem gedachten Bild mit dieser Höhe, egal wie groß das Fenster ist. */
export const VIRTUAL_HEIGHT = 1080;

export const emptyMap = (name = 'Mein Raum'): RoomMap => ({ version: 1, name, surfaces: [] });

export const newId = (): string => Math.random().toString(36).slice(2, 10);

const KIND_NAMES: Record<SurfaceKind, string> = { quad: 'Viereck', ellipse: 'Kreis', polygon: 'Freie Form' };

export function lookFor(effectId: string): Look {
  const e = effectById(effectId);
  return { effect: e.id, color1: e.colors[0], color2: e.colors[1], speed: 1, scale: 1, intensity: 1 };
}

export function createSurface(kind: SurfaceKind, points: Vec2[], existing: Surface[]): Surface {
  const base = KIND_NAMES[kind];
  let n = 1;
  while (existing.some((s) => s.name === `${base} ${n}`)) n++;
  const animations = EFFECTS.filter((e) => !e.tool);
  return {
    id: newId(),
    name: `${base} ${n}`,
    kind,
    role: defaultRole(kind),
    points,
    visible: true,
    seed: Math.random() * 100,
    ...lookFor(animations[existing.length % animations.length].id),
  };
}

export interface Shape {
  /** Umriss in virtuellen Pixeln. */
  outline: Vec2[];
  /** Rechnet virtuelle Pixel in 0..1 auf der Fläche um. */
  toUv: Mat3;
  size: Vec2;
}

export function shapeOf(s: Surface, aspect: number): Shape | null {
  const pts = s.points.map((p) => ({ x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT }));
  if (s.kind !== 'polygon' && isConvex(pts)) {
    const m = squareToQuad(pts);
    const toUv = m && invert(m);
    if (!m || !toUv) return null;
    const outline =
      s.kind === 'quad'
        ? pts
        : Array.from({ length: MAX_POINTS }, (_, i) => {
            const a = (i / MAX_POINTS) * Math.PI * 2;
            return apply(m, { x: 0.5 + Math.cos(a) / 2, y: 0.5 + Math.sin(a) / 2 });
          });
    return {
      outline,
      toUv,
      size: {
        x: (distance(pts[0], pts[1]) + distance(pts[3], pts[2])) / 2,
        y: (distance(pts[0], pts[3]) + distance(pts[1], pts[2])) / 2,
      },
    };
  }
  const b = bounds(pts);
  if (b.w < 1 || b.h < 1) return null;
  return {
    outline: pts,
    toUv: [1 / b.w, 0, -b.x / b.w, 0, 1 / b.h, -b.y / b.h, 0, 0, 1],
    size: { x: b.w, y: b.h },
  };
}

const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const color = (v: unknown, fallback: string): string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;

/** Prüft geladene Daten, damit eine kaputte Datei nicht das Beamerbild zerlegt. */
export function parseMap(data: unknown): RoomMap {
  const d = data as Partial<RoomMap> | null;
  if (!d || d.version !== 1 || !Array.isArray(d.surfaces)) throw new Error('Das ist keine gültige Raumkarte.');
  const surfaces = d.surfaces.flatMap((raw): Surface[] => {
    const s = raw as Partial<Surface> | null;
    if (!s || !Array.isArray(s.points)) return [];
    const points = s.points
      .slice(0, MAX_POINTS)
      .map((p) => ({ x: num(p?.x, -2, 3, NaN), y: num(p?.y, -2, 3, NaN) }))
      .filter((p) => !Number.isNaN(p.x) && !Number.isNaN(p.y));
    const kind = s.kind === 'quad' || s.kind === 'ellipse' ? s.kind : 'polygon';
    if (kind === 'polygon' ? points.length < 3 : points.length !== 4) return [];
    const base = lookFor(String(s.effect));
    return [
      {
        id: newId(),
        name: String(s.name ?? 'Fläche').slice(0, 60),
        kind,
        role: ROLES.some((r) => r.id === s.role) ? s.role! : defaultRole(kind),
        points,
        visible: s.visible !== false,
        seed: num(s.seed, 0, 100, 0),
        effect: base.effect,
        color1: color(s.color1, base.color1),
        color2: color(s.color2, base.color2),
        speed: num(s.speed, 0, 3, 1),
        scale: num(s.scale, 0.3, 3, 1),
        intensity: num(s.intensity, 0, 1.5, 1),
      },
    ];
  });
  return { version: 1, name: String(d.name ?? 'Mein Raum').slice(0, 60), surfaces };
}
