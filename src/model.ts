import { parseElement, type LevelElement } from './game/catalog';
import { defaultPanels, parsePanels, type Panels } from './game/hud';
import { defaultRules, parseRules, type Rules } from './game/rules';
import { apply, bounds, distance, invert, isConvex, squareToQuad, type Mat3, type Vec2 } from './geometry';
import { ANIMATIONS } from './effects';
import { bent, MAX_BEND, MAX_HOLES } from './map/edit';
import { formById } from './map/forms';
import { lookFor, parseLayers, parseLook, type Layer, type Look } from './show/look';
import { parseProgram, type Program } from './show/program';

export { lookFor, type Layer, type Look };

export type SurfaceKind = 'quad' | 'ellipse' | 'shape' | 'polygon' | 'line';
/** Bedeutung der Fläche im Spiel. */
export type Role = 'solid' | 'platform' | 'ceiling' | 'step' | 'portal' | 'lava' | 'deco';
export const ROLES: { id: Role; name: string; line: string | null }[] = [
  { id: 'solid', name: 'Festes Möbel, nichts kommt durch', line: 'Wand, nichts kommt durch' },
  { id: 'platform', name: 'Dünnes Brett, von unten durchspringen', line: 'Boden, von unten durchspringen' },
  { id: 'ceiling', name: '', line: 'Decke, nichts kommt durch' },
  { id: 'step', name: '', line: 'Hilfslinie, nur im Spiel zu sehen' },
  { id: 'portal', name: 'Portal zum nächsten Portal', line: null },
  { id: 'lava', name: 'Lava, tut weh', line: 'Lava, tut weh' },
  { id: 'deco', name: 'Nur Deko', line: 'Nur Deko' },
];
/** Was für diese Art von Fläche zur Wahl steht. */
export const rolesFor = (kind: SurfaceKind): { id: Role; name: string }[] =>
  ROLES.flatMap((r) => (kind === 'line' ? (r.line ? [{ id: r.id, name: r.line }] : []) : r.name ? [{ id: r.id, name: r.name }] : []));
const defaultRole = (kind: SurfaceKind): Role => (kind === 'ellipse' ? 'portal' : kind === 'line' ? 'ceiling' : 'solid');

/** Punkte sind Anteile des Beamerbilds: 0/0 ist oben links, 1/1 unten rechts. */
export interface Surface extends Look {
  id: string;
  name: string;
  kind: SurfaceKind;
  role: Role;
  points: Vec2[];
  visible: boolean;
  seed: number;
  /** Liegen über dem eigenen Aussehen, die letzte ganz oben. */
  layers?: Layer[];
  /** Flächen mit gleicher Kennung sind zusammen ein Möbelstück. */
  group?: string;
  /** Nur bei `shape`: Kennung aus `FORMS` und deren Regler von 0 bis 1. */
  form?: string;
  amount?: number;
  /** Krümmung der Kante hinter jedem Punkt, als Anteil ihrer Länge. Nur bei Viereck, freier Form und Linie. */
  bends?: number[];
  /** Ausgestanzte Umrisse. Im Spiel bleibt das Möbel dort fest. */
  holes?: Vec2[][];
}

/** Hilfslinien gehören nur ins Spiel, nicht in die Show. */
export const glows = (s: Surface): boolean => s.role !== 'step';

export interface RoomMap {
  version: 1;
  name: string;
  surfaces: Surface[];
  /** Spielelemente; älteren Räumen fehlt das Feld. */
  elements: LevelElement[];
  /** Ergänzt fehlende Stufen von selbst; der Levelknopf macht daraus Hilfslinien zum Bearbeiten. */
  autoSteps: boolean;
  /** Umriss des Spielfelds. Seine Unterkanten sind der Boden, auch schräg oder abgestuft. */
  field: Vec2[];
  /** Wo Leben, Wind, Countdown und QR-Code auf der Wand stehen. */
  panels: Panels;
  rules: Rules;
  /** Selbst zusammengestellter Ablauf der Show. */
  program?: Program;
}

export const MAX_POINTS = 64;
/** So viele Punkte darf ein Umriss mit runden Kanten haben. */
export const MAX_OUTLINE = 96;
/** So viele Kanten samt Löchern passen in den Shader. */
export const MAX_SEGMENTS = 128;
export const MAX_LINE = 16;
const ROUND = 32;
export const MAX_ELEMENTS = 60;
/** Effekte rechnen in einem gedachten Bild mit dieser Höhe, egal wie groß das Fenster ist. */
export const VIRTUAL_HEIGHT = 1080;

/** Ohne Eingrenzung ist das ganze Beamerbild das Spielfeld, knapp über dem unteren Rand liegt der Boden. */
export const fullField = (): Vec2[] => {
  const floor = 1 - 14 / VIRTUAL_HEIGHT;
  return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: floor }, { x: 0, y: floor }];
};
export const MAX_FIELD = 24;

export const emptyMap = (name = 'Mein Raum'): RoomMap => ({ version: 1, name, surfaces: [], elements: [], autoSteps: true, field: fullField(), panels: defaultPanels(), rules: defaultRules() });

export const newId = (): string => Math.random().toString(36).slice(2, 10);

const KIND_NAMES: Record<SurfaceKind, string> = { quad: 'Viereck', ellipse: 'Kreis', shape: 'Form', polygon: 'Freie Form', line: 'Linie' };

export function createSurface(kind: SurfaceKind, points: Vec2[], existing: Surface[], base = KIND_NAMES[kind]): Surface {
  let n = 1;
  while (existing.some((s) => s.name === `${base} ${n}`)) n++;
  return {
    id: newId(),
    name: `${base} ${n}`,
    kind,
    role: defaultRole(kind),
    points,
    visible: true,
    seed: Math.random() * 100,
    ...lookFor(ANIMATIONS[existing.length % ANIMATIONS.length].id),
  };
}

export interface Shape {
  /** Umriss in virtuellen Pixeln. */
  outline: Vec2[];
  /** Löcher, ebenfalls in virtuellen Pixeln. */
  holes: Vec2[][];
  /** Rechnet virtuelle Pixel in 0..1 auf der Fläche um. */
  toUv: Mat3;
  size: Vec2;
}

/** Halbe Dicke einer Linie in virtuellen Pixeln. */
export const LINE_HALF = 9;
/** Eine Linie leuchtet als schmales Band; dafür läuft der Umriss hin und auf der anderen Seite zurück. */
function ribbon(line: Vec2[]): Vec2[] {
  const side = (sign: number): Vec2[] => line.map((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const len = Math.max(1e-6, distance(a, b));
    return { x: p.x - (sign * LINE_HALF * (b.y - a.y)) / len, y: p.y + (sign * LINE_HALF * (b.x - a.x)) / len };
  });
  return [...side(-1), ...side(1).reverse()];
}

/** Lässt Löcher weg, die nicht mehr in den Shader passen. */
function fitting(outline: Vec2[], holes: Vec2[][]): Vec2[][] {
  let left = MAX_SEGMENTS - outline.length;
  return holes.filter((h) => { if (h.length > left) return false; left -= h.length; return true; });
}

export function shapeOf(s: Surface, aspect: number): Shape | null {
  const px = (p: Vec2): Vec2 => ({ x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT });
  const line = s.points.map(px);
  const pts = s.kind === 'line' ? ribbon(bent(line, s.bends, false, MAX_OUTLINE / 2)) : line;
  const holes = (s.holes ?? []).map((h) => h.map(px));
  const four = s.kind === 'quad' || s.kind === 'ellipse' || s.kind === 'shape';
  if (four && isConvex(pts)) {
    const m = squareToQuad(pts);
    const toUv = m && invert(m);
    if (!m || !toUv) return null;
    const form = s.kind === 'shape' ? formById(s.form) : undefined;
    const [outline, ...inner] = form
      ? form.rings(s.amount ?? form.amount?.def ?? 0).map((ring) => ring.map((p) => apply(m, p)))
      : s.kind === 'ellipse'
        ? [Array.from({ length: ROUND }, (_, i) => {
            const a = (i / ROUND) * Math.PI * 2;
            return apply(m, { x: 0.5 + Math.cos(a) / 2, y: 0.5 + Math.sin(a) / 2 });
          })]
        : [bent(pts, s.bends, true)];
    return {
      outline,
      holes: fitting(outline, [...inner, ...holes]),
      toUv,
      size: {
        x: (distance(pts[0], pts[1]) + distance(pts[3], pts[2])) / 2,
        y: (distance(pts[0], pts[3]) + distance(pts[1], pts[2])) / 2,
      },
    };
  }
  const outline = s.kind === 'line' || four ? pts : bent(pts, s.bends, true);
  const b = bounds(outline);
  if (b.w < 1 || b.h < 1) return null;
  return {
    outline,
    holes: fitting(outline, holes),
    toUv: [1 / b.w, 0, -b.x / b.w, 0, 1 / b.h, -b.y / b.h, 0, 0, 1],
    size: { x: b.w, y: b.h },
  };
}

const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const parsePoints = (raw: unknown, max: number): Vec2[] => (Array.isArray(raw) ? (raw as Partial<Vec2>[]) : [])
  .slice(0, max)
  .map((p) => ({ x: num(p?.x, -2, 3, NaN), y: num(p?.y, -2, 3, NaN) }))
  .filter((p) => !Number.isNaN(p.x) && !Number.isNaN(p.y));

/** Liest Form, runde Kanten und Löcher; was nicht zur Art passt, fällt weg. */
function parseExtras(s: Partial<Surface>, kind: SurfaceKind, count: number): Partial<Surface> {
  const bends = Array.isArray(s.bends) && kind !== 'ellipse' && kind !== 'shape' ? Array.from({ length: count }, (_, i) => num(s.bends![i], -MAX_BEND, MAX_BEND, 0)) : [];
  const holes = (Array.isArray(s.holes) && kind !== 'line' ? s.holes : []).slice(0, MAX_HOLES).map((h) => parsePoints(h, 32)).filter((h) => h.length >= 3);
  return {
    ...(kind === 'shape' ? { form: s.form, ...(typeof s.amount === 'number' ? { amount: num(s.amount, 0, 1, 0.5) } : {}) } : {}),
    ...(bends.some(Boolean) ? { bends } : {}),
    ...(holes.length ? { holes } : {}),
  };
}

/** Prüft geladene Daten, damit eine kaputte Datei nicht das Beamerbild zerlegt. */
export function parseMap(data: unknown): RoomMap {
  const d = data as Partial<RoomMap> | null;
  if (!d || d.version !== 1 || !Array.isArray(d.surfaces)) throw new Error('Das ist keine gültige Raumkarte.');
  // Früher trug bei jedem Möbel nur die Oberkante. Solche Räume bekommen gleich feste Möbel.
  const old = !Array.isArray(d.elements);
  const ids = new Map<string, string>();
  const surfaces = d.surfaces.flatMap((raw): Surface[] => {
    const s = raw as Partial<Surface> | null;
    if (!s || !Array.isArray(s.points)) return [];
    const kind = s.kind === 'quad' || s.kind === 'ellipse' || s.kind === 'line' || (s.kind === 'shape' && formById(s.form)) ? s.kind : 'polygon';
    const points = parsePoints(s.points, kind === 'line' ? MAX_LINE : MAX_POINTS);
    if (kind === 'line' ? points.length < 2 : kind === 'polygon' ? points.length < 3 : points.length !== 4) return [];
    const id = newId();
    if (typeof s.id === 'string') ids.set(s.id, id);
    const role = old && s.role === 'platform' ? 'solid' : s.role;
    return [
      {
        id,
        name: String(s.name ?? 'Fläche').slice(0, 60),
        kind,
        role: rolesFor(kind).some((r) => r.id === role) ? role! : defaultRole(kind),
        points,
        visible: s.visible !== false,
        seed: num(s.seed, 0, 100, 0),
        ...parseExtras(s, kind, points.length),
        ...parseLook(s),
        ...parseLayers(s.layers),
        ...(typeof s.group === 'string' && s.group ? { group: s.group.slice(0, 20) } : {}),
      },
    ];
  });
  const elements = (Array.isArray(d.elements) ? (d.elements as unknown[]) : []).slice(0, MAX_ELEMENTS).flatMap((e) => parseElement(e, newId(), ids));
  const field = (Array.isArray(d.field) ? d.field : []).slice(0, MAX_FIELD)
    .map((p) => ({ x: num(p?.x, 0, 1, NaN), y: num(p?.y, 0, 1, NaN) })).filter((p) => !Number.isNaN(p.x + p.y));
  const program = parseProgram(d.program, ids);
  return { version: 1, name: String(d.name ?? 'Mein Raum').slice(0, 60), surfaces, elements, autoSteps: d.autoSteps !== false, field: field.length >= 3 ? field : fullField(), panels: parsePanels(d.panels), rules: parseRules(d.rules), ...(program ? { program } : {}) };
}
