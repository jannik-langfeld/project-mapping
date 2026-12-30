import { bounds, contains, distance, type Vec2 } from '../geometry';
import { shapeOf, VIRTUAL_HEIGHT, type RoomMap } from '../model';
import { readSettings, type Rules } from './rules';
import { infoOf, settingsOf, FIELD, type ElementType, type Host, type LevelElement, type Placed } from './catalog';

/** Strecke, auf der man steht, von links nach rechts. */
export interface Platform {
  a: Vec2;
  b: Vec2;
  /** Von der Software ergänzt, damit alles erreichbar ist. */
  helper?: boolean;
  /** Nicht gezeichnet, sondern gerade erst dazugerechnet. */
  made?: boolean;
  floor?: boolean;
  /** Gedachter Platz in einem Portal: Hier kommt man heraus. */
  exit?: Platform;
  /** Zu schmal, um ein Ziel zu sein; stehen kann man trotzdem. */
  small?: boolean;
}
export interface Zone {
  outline: Vec2[];
  center: Vec2;
}
/** Festes Möbel oder Rand des Spielfelds. `n` zeigt dorthin, wo die Figuren sind. */
export interface Solid {
  outline: Vec2[];
  /** Beim Spielfeld ist außen fest statt innen. */
  field: boolean;
  edges: { a: Vec2; b: Vec2; n: Vec2; top: boolean }[];
  box: { x: number; y: number; w: number; h: number };
}
export interface Level {
  width: number;
  height: number;
  platforms: Platform[];
  solids: Solid[];
  /** Alles, was Schüsse aufhält. `rim` sind Decke und Seiten des Spielfelds. */
  edges: { a: Vec2; b: Vec2; rim?: boolean }[];
  field: Vec2[];
  /** Rechteck um das Spielfeld. */
  box: { x: number; y: number; w: number; h: number };
  portals: Zone[];
  lava: Zone[];
  elements: Placed[];
  rules: Rules;
  /** Was Figuren nicht erreichen: Flächen und Kennungen von Elementen. */
  lost: { platforms: Platform[]; elements: Set<string>; sealed: number };
}

export const FIGURE_RADIUS = 26;
/** Sprunghöhe und -weite bei Figurengröße 1. */
export const JUMP_HEIGHT = 200;
export const JUMP_REACH = 230;
/** So flach über der Unterkante gilt ein Möbel noch als Boden. */
const LOW = 60;
const RISE = JUMP_HEIGHT * 0.85;

export const yAt = (p: Platform, x: number): number =>
  p.a.y + ((p.b.y - p.a.y) * (x - p.a.x)) / Math.max(1e-6, p.b.x - p.a.x);

const clockwise = (outline: Vec2[]): boolean =>
  outline.reduce((sum, p, i) => {
    const q = outline[(i + 1) % outline.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0) > 0;

const walkable = (a: Vec2, b: Vec2): boolean => b.x - a.x > 0 && Math.abs(b.y - a.y) <= b.x - a.x;

/** Oberkanten eines Umrisses, die flach genug zum Stehen sind. */
export function topEdges(outline: Vec2[]): Platform[] {
  const pts = clockwise(outline) ? outline : [...outline].reverse();
  return pts.flatMap((a, i) => {
    const b = pts[(i + 1) % pts.length];
    return walkable(a, b) && b.x - a.x > 3 ? [{ a, b }] : [];
  });
}

function solidOf(outline: Vec2[], field = false): Solid {
  const pts = clockwise(outline) !== field ? outline : [...outline].reverse();
  const edges = pts.flatMap((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const len = distance(a, b);
    return len < 0.5 ? [] : [{ a, b, n: { x: (b.y - a.y) / len, y: -(b.x - a.x) / len }, top: walkable(a, b) && b.x - a.x > 3 }];
  });
  return { outline: pts, edges, box: bounds(pts), field };
}

/** Schnittpunkt zweier Strecken als Anteil auf der ersten, sonst null. */
export function crossing(a: Vec2, b: Vec2, p: { a: Vec2; b: Vec2 }): number | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = p.b.x - p.a.x;
  const sy = p.b.y - p.a.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((p.a.x - a.x) * sy - (p.a.y - a.y) * sx) / den;
  const u = ((p.a.x - a.x) * ry - (p.a.y - a.y) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** Ob ein Punkt dort liegt, wo keine Figur sein darf. */
export const within = (s: Solid, p: Vec2): boolean => contains(s.outline, p) !== s.field;

export function nearestOn(a: Vec2, b: Vec2, p: Vec2): { x: number; y: number; k: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const k = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
  return { x: a.x + dx * k, y: a.y + dy * k, k };
}

/** Ob ein Kreis ganz außerhalb aller festen Möbel liegt. */
export function isClear(solids: Solid[], x: number, y: number, r: number): boolean {
  return solids.every((s) => {
    const { box } = s;
    if (!s.field && (x < box.x - r || x > box.x + box.w + r || y < box.y - r || y > box.y + box.h + r)) return true;
    const p = { x, y };
    return !within(s, p) && s.edges.every((e) => distance(nearestOn(e.a, e.b, p), p) >= r);
  });
}

const inLava = (lava: Zone[], x: number, y: number): boolean => lava.some((z) => contains(z.outline, { x, y }));

/** Behält nur die Stücke einer Kante, auf denen eine Figur Platz hat, und verwirft verdeckte. */
function freeParts(p: Platform, solids: Solid[], r: number): Platform[] {
  const from = p.a.x;
  const to = p.b.x;
  const n = Math.max(1, Math.ceil((to - from) / 8));
  const at = (i: number): Vec2 => {
    const x = from + ((to - from) * i) / n;
    return { x, y: yAt(p, x) };
  };
  const parts: Platform[] = [];
  let start = -1;
  for (let i = 0; i <= n + 1; i++) {
    const v = at(i);
    const free = i <= n && to > from && isClear(solids, v.x, v.y - r, r * 0.65) && isClear(solids, v.x, v.y - r * 1.35, r * 0.6);
    if (free && start < 0) start = i;
    if (free || start < 0) continue;
    const a = at(start);
    const b = at(i - 1);
    if (b.x - a.x > 0) parts.push({ ...p, a, b, ...(b.x - a.x < r * 1.4 ? { small: true } : {}) });
    start = -1;
  }
  return parts;
}

type Scene = Pick<Level, 'rules' | 'box' | 'platforms' | 'solids' | 'lava'>;
export interface Hop { from: number; to: number }

/** Ob man von einem Brett zum anderen springen kann, ohne an einem Möbel hängen zu bleiben, und wo man dafür abspringt. */
export function hop(scene: Scene, from: Platform, to: Platform, size: number): Hop | null {
  const { jump, speed } = scene.rules;
  const reach = JUMP_REACH * size * Math.sqrt(jump) * speed;
  const rise = RISE * size * jump;
  const r = FIGURE_RADIUS * size;
  if (Math.max(0, to.a.x - from.b.x, from.a.x - to.b.x) > reach) return null;
  if (Math.min(from.a.y, from.b.y) - Math.max(to.a.y, to.b.y) > rise) return null;
  const on = (p: Platform, x: number): number => Math.min(p.b.x, Math.max(p.a.x, x));
  const lands = new Set([on(to, from.b.x + r * 1.5), on(to, from.a.x - r * 1.5), on(to, to.a.x + r * 0.5), on(to, to.b.x - r * 0.5), (to.a.x + to.b.x) / 2]);
  const free = (ax: number, ay: number, bx: number, by: number): boolean => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / r));
    for (let i = 0; i <= n; i++) if (!isClear(scene.solids, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, r * 0.65)) return false;
    return true;
  };
  let best: (Hop & { cost: number }) | null = null;
  for (const x1 of lands) {
    const y1 = yAt(to, x1) - r;
    for (const x0 of new Set([on(from, x1), on(from, x1 - r * 2.2), on(from, x1 + r * 2.2), on(from, x1 - reach * 0.9), on(from, x1 + reach * 0.9)])) {
      const y0 = yAt(from, x0) - r;
      const cost = Math.abs(x1 - x0);
      if (cost > reach || y0 - y1 > rise || (best && best.cost <= cost)) continue;
      // Mit etwas Schwung nach oben, oder flach in eine niedrige Lücke hinein.
      for (const lift of [14, 2]) {
        const top = Math.min(y0, y1) - lift * size;
        if (!free(x0, y0, x0, top) || !free(x0, top, x1, top) || !free(x1, top, x1, y1)) continue;
        best = { from: x0, to: x1, cost };
        break;
      }
    }
  }
  return best;
}

/** Alles, was von `start` aus erreichbar ist. */
function flood(scene: Scene, start: Platform, size: number, known: Map<Platform, Map<Platform, boolean>>): Set<Platform> {
  const seen = new Set([start]);
  for (const from of seen) {
    if (from.exit) seen.add(from.exit);
    let row = known.get(from);
    if (!row) known.set(from, (row = new Map()));
    for (const to of scene.platforms) {
      if (seen.has(to)) continue;
      let ok = row.get(to);
      if (ok === undefined) row.set(to, (ok = hop(scene, from, to, size) !== null));
      if (ok) seen.add(to);
    }
  }
  return seen;
}

interface Room {
  /** Ob eine Figur überhaupt durch die Lücken von einem Brett zum anderen passt. */
  joined(p: Platform, q: Platform): boolean;
  /** Größe des Raums, in dem das Brett liegt. */
  space(p: Platform): number;
}
/** Teilt den freien Platz in zusammenhängende Räume, wie sie Möbel und Linien abtrennen. */
function rooms(scene: Scene, size: number): Room {
  const r = FIGURE_RADIUS * size;
  const cell = Math.max(9, r * 0.5);
  const { box } = scene;
  const cols = Math.ceil(box.w / cell);
  const rows = Math.ceil(box.h / cell);
  const labels = new Int32Array(cols * rows).fill(-1);
  const open = (i: number): boolean => isClear(scene.solids, box.x + ((i % cols) + 0.5) * cell, box.y + (Math.floor(i / cols) + 0.5) * cell, r * 0.9);
  const sizes: number[] = [0];
  for (let first = 0; first < labels.length; first++) {
    if (labels[first] >= 0) continue;
    if (!open(first)) { labels[first] = 0; continue; }
    const id = sizes.length;
    const queue = [first];
    labels[first] = id;
    for (const i of queue) {
      const x = i % cols;
      for (const n of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) {
        if (n < 0 || n >= labels.length || labels[n] >= 0) continue;
        labels[n] = open(n) ? id : 0;
        if (labels[n]) queue.push(n);
      }
    }
    sizes.push(queue.length);
  }
  const cache = new Map<Platform, Set<number>>();
  const around = (p: Platform): Set<number> => {
    const known = cache.get(p);
    if (known) return known;
    const found = new Set<number>();
    for (let x = p.a.x; x <= p.b.x; x += cell) {
      for (const up of [1, 1.2, 1.5]) {
        const [c, w] = [Math.floor((x - box.x) / cell), Math.floor((yAt(p, x) - r * up - box.y) / cell)];
        const id = c >= 0 && c < cols && w >= 0 && w < rows ? labels[w * cols + c] : 0;
        if (id) found.add(id);
      }
    }
    cache.set(p, found);
    return found;
  };
  return {
    // Ohne messbaren Platz lieber einmal zu viel suchen.
    joined: (p, q) => !around(p).size || !around(q).size || [...around(p)].some((id) => around(q).has(id)),
    space: (p) => Math.max(0, ...[...around(p)].map((id) => sizes[id])),
  };
}

/** Ergänzt schwebende Stufen, bis man von jedem Stück Boden aus jede Fläche erreicht, auch an festen Möbeln vorbei. */
function addHelpers(scene: Scene, size: number, start: Platform, room: Room, fine = false): void {
  const half = (fine ? 22 : 55) * size;
  const r = FIGURE_RADIUS * size;
  const known = new Map<Platform, Map<Platform, boolean>>();
  const grid: Platform[] = [];
  const dy = JUMP_HEIGHT * (fine ? 0.34 : 0.68) * size * Math.min(1.5, scene.rules.jump);
  const dx = (fine ? 60 : 120) * size;
  const { box } = scene;
  for (let row = 1; row * dy < box.h - r * 2; row++) {
    const y = box.y + box.h - row * dy;
    // Jede zweite Reihe versetzt, damit es ein Klettern bleibt und keine Leiter wird.
    for (let x = box.x + half + 2 + (row % 2 ? 0 : dx / 2); x <= box.x + box.w - half - 2; x += dx) {
      const clear = [-half, 0, half].every((o) => isClear(scene.solids, x + o, y, 10 * size) && isClear(scene.solids, x + o, y - r, r * 0.7) && !inLava(scene.lava, x + o, y - r));
      if (clear) grid.push({ a: { x: x - half, y }, b: { x: x + half, y }, helper: true, made: true });
    }
  }
  // Gedachte Stufen aus Wandsprüngen dürfen mitten im Weg liegen.
  grid.push(...scene.platforms.filter((p) => p.small && !p.exit));
  const middle = (p: Platform): Vec2 => ({ x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 });
  const near = (p: Platform, q: Platform): boolean => {
    const [a, b] = [middle(p), middle(q)];
    return Math.abs(a.x - b.x) < 264 * size && Math.abs(a.y - b.y) < dy * (fine ? 2.4 : 1.2);
  };
  // Der Hauptboden zuerst, danach findet man von jedem anderen Stück Boden zurück.
  const roots = [start, ...scene.platforms.filter((p) => p.floor && !p.small && p !== start)];
  for (const root of roots) {
    const targets = scene.platforms.filter((p) => !p.helper && !p.small && p !== root).sort((p, q) => middle(q).y - middle(p).y);
    let seen = flood(scene, root, size, known);
    for (const target of targets) {
      if (seen.has(target) || !room.joined(root, target)) continue;
      // Breitensuche über mögliche Stufen: so wenige wie möglich.
      const back = new Map<Platform, Platform | null>();
      const queue = grid.filter((g) => [...seen].some((s) => hop(scene, s, g, size)));
      const goal = middle(target);
      queue.sort((p, q) => distance(middle(p), goal) - distance(middle(q), goal));
      queue.forEach((g) => back.set(g, null));
      const end = ((): Platform | null => {
        for (const g of queue) {
          if (hop(scene, g, target, size)) return g;
          for (const next of grid) {
            if (back.has(next) || !near(g, next) || !hop(scene, g, next, size)) continue;
            back.set(next, g);
            queue.push(next);
          }
        }
        return null;
      })();
      if (!end) continue;
      for (let g: Platform | null | undefined = end; g; g = back.get(g)) if (!scene.platforms.includes(g)) scene.platforms.push(g);
      seen = flood(scene, root, size, known);
    }
  }
}

export const LIFT_WIDTH = 120;
/** Wie weit ein Aufzug von seinem Platz aus nach oben fährt, bevor er an ein Möbel stößt. */
export function liftTop(solids: Solid[], x: number, y: number, size: number, reach = 420, scale = size): number {
  const r = FIGURE_RADIUS * size;
  let top = y;
  while (top > y - reach * scale && top > 110 * size && [-1, 0, 1].every((s) => isClear(solids, x + (s * LIFT_WIDTH * scale) / 2, top - 10 - r, r * 0.8))) top -= 10;
  return top;
}

/** Gedachte Stufen für Elemente, die Figuren nach oben bringen. */
function boosts(level: Level, size: number): Platform[] {
  return level.elements.flatMap((e): Platform[] => {
    const lift = e.type === 'lift';
    const throws = (e.type === 'trampoline' || e.type === 'geyser' || e.type === 'fan') && e.n.y < -0.7;
    if (!lift && !throws && e.type !== 'crumble') return [];
    const half = (lift || e.type === 'crumble' ? LIFT_WIDTH / 2 : 20) * size * e.set.size;
    const top = lift ? liftTop(level.solids, e.x, e.y, size, e.set.reach, size * e.set.size)
      : throws ? e.y - (e.type === 'fan' ? (e.set.power < 0.5 ? 0 : e.set.reach * e.set.size * 0.76) : 380 * e.set.power) * size : e.y;
    const steps: Platform[] = [];
    for (let y = e.y; ; y -= 130 * size) {
      const at = Math.max(y, top);
      if (!isClear(level.solids, e.x, at - FIGURE_RADIUS * size, FIGURE_RADIUS * size * 0.65)) break;
      steps.push({ a: { x: e.x - half, y: at }, b: { x: e.x + half, y: at }, small: true });
      if (at <= top) break;
    }
    return steps;
  });
}

/** Breiteste Lücke, in der man zwischen zwei Wänden hochspringen kann. */
const SHAFT = 300;
/** Gedachte Stufen zwischen zwei nahen Wänden, denn dort geht es mit Wandsprüngen hinauf. */
function shafts(level: Level, size: number): Platform[] {
  const r = FIGURE_RADIUS * size;
  const { box, solids } = level;
  const walls = solids.flatMap((s) => s.edges.filter((e) => Math.abs(e.n.x) > 0.8));
  const steps: Platform[] = [];
  const rise = 60 * size * Math.min(1, level.rules.jump);
  for (let y = box.y + r * 1.5; y < box.y + box.h; y += rise) {
    const at = (n: number): number[] => walls.flatMap((e) => (Math.sign(e.n.x) === n && Math.min(e.a.y, e.b.y) <= y - r && Math.max(e.a.y, e.b.y) >= y - r
      ? [e.a.x + ((e.b.x - e.a.x) * (y - r - e.a.y)) / (e.b.y - e.a.y)] : []));
    const rights = at(-1);
    for (const x0 of at(1)) {
      const x1 = Math.min(...rights.filter((x) => x > x0));
      if (x1 - x0 > SHAFT * size || x1 - x0 < r * 2) continue;
      const [a, b] = [x0 + r * 0.95, x1 - r * 0.95];
      if ([a, (a + b) / 2, b].every((x) => isClear(solids, x, y - r, r * 0.65))) steps.push({ a: { x: a, y }, b: { x: b, y }, small: true });
    }
  }
  return steps;
}

/** Gedachte Plätze in den Portalen, damit auch abgetrennte Räume als erreichbar gelten. */
function gates(level: Level, size: number): Platform[] {
  const { portals } = level;
  if (portals.length < 2) return [];
  const list = portals.map(({ center: { x, y } }): Platform => {
    const foot = y + FIGURE_RADIUS * size;
    return { a: { x: x - 4, y: foot }, b: { x: x + 4, y: foot }, small: true };
  });
  list.forEach((p, i) => { p.exit = list[(i + 1) % list.length]; });
  return list;
}

function findLost(level: Level, size: number, inner: Platform[], start: Platform, room: Room): Level['lost'] {
  const scene = { ...level, platforms: [...level.platforms, ...boosts(level, size), ...inner] };
  const seen = flood(scene, start, size, new Map());
  const platforms = level.platforms.filter((p) => !p.small && !seen.has(p));
  const elements = new Set<string>();
  for (const e of level.elements) {
    if (infoOf(e.type).mount !== 'floor') continue;
    const under = scene.platforms.filter((p) => e.x >= p.a.x - 2 && e.x <= p.b.x + 2 && Math.abs(yAt(p, e.x) - e.y) < 6);
    if (!under.some((p) => seen.has(p))) elements.add(e.id);
  }
  return { platforms, elements, sealed: platforms.filter((p) => !room.joined(start, p)).length };
}

interface Rim { surface: string; edge: number; a: Vec2; b: Vec2; n: Vec2 }

const fieldOutline = (field: Vec2[], aspect: number): Vec2[] => field.map((p) => ({ x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT }));

/** Alle Kanten, an denen Elemente hängen können. */
function rims({ surfaces, field }: Pick<RoomMap, 'surfaces' | 'field'>, aspect: number): { rims: Rim[]; solids: Solid[] } {
  const add = (surface: string, outline: Vec2[], outwards: boolean, keep: (n: Vec2) => boolean): void => {
    const sign = clockwise(outline) === outwards ? 1 : -1;
    outline.forEach((a, edge) => {
      const b = outline[(edge + 1) % outline.length];
      const len = distance(a, b);
      if (len < 1) return;
      const n = { x: (sign * (b.y - a.y)) / len, y: (-sign * (b.x - a.x)) / len };
      if (keep(n)) list.push({ surface, edge, a, b, n });
    });
  };
  const list: Rim[] = [];
  const border = fieldOutline(field, aspect);
  add(FIELD, border, false, () => true);
  const solids: Solid[] = [solidOf(border, true)];
  for (const s of surfaces) {
    const shape = s.visible ? shapeOf(s, aspect) : null;
    if (!shape || !['solid', 'ceiling', 'platform', 'step'].includes(s.role)) continue;
    const thin = s.role === 'platform' || s.role === 'step';
    if (!thin) solids.push(solidOf(shape.outline));
    add(s.id, shape.outline, true, (n) => !thin || n.y < -0.7);
  }
  return { rims: list, solids };
}

const fits = (type: ElementType, n: Vec2): boolean => {
  const { mount } = infoOf(type);
  return mount === 'edge' || (mount === 'floor' && n.y < -0.7) || (mount === 'ceiling' && n.y > 0.7);
};

/** Sucht für einen Punkt (virtuelle Pixel) die passende Kante; freie Elemente bleiben, wo sie sind. */
export function snap(type: ElementType, p: Vec2, map: Pick<RoomMap, 'surfaces' | 'field'>, aspect: number): Pick<LevelElement, 'x' | 'y' | 'host'> {
  const width = VIRTUAL_HEIGHT * aspect;
  const share = (v: Vec2): Vec2 => ({ x: Math.min(1, Math.max(0, v.x / width)), y: Math.min(1, Math.max(0, v.y / VIRTUAL_HEIGHT)) });
  const { mount } = infoOf(type);
  if (mount === 'free') return share(p);
  const all = rims(map, aspect);
  let best: { d: number; at: Vec2; host: Host } | null = null;
  for (const rim of all.rims) {
    if (!fits(type, rim.n)) continue;
    // Boden und Decke senkrecht unter oder über dem Zeiger, sonst der kürzeste Weg.
    const k = Math.min(1, Math.max(0, (p.x - rim.a.x) / (rim.b.x - rim.a.x || 1)));
    const at = mount === 'edge' ? nearestOn(rim.a, rim.b, p) : { x: rim.a.x + (rim.b.x - rim.a.x) * k, y: rim.a.y + (rim.b.y - rim.a.y) * k, k };
    if (!isClear(all.solids, at.x + rim.n.x * 12, at.y + rim.n.y * 12, 6)) continue;
    // Boden-Elemente fallen lieber nach unten, Decken-Elemente steigen nach oben.
    const wrong = mount === 'floor' ? p.y - at.y : mount === 'ceiling' ? at.y - p.y : 0;
    const d = Math.hypot((at.x - p.x) * 2, at.y - p.y) + Math.max(0, wrong) * 1.5;
    if (!best || d < best.d) best = { d, at, host: { surface: rim.surface, edge: rim.edge, k: at.k } };
  }
  return best ? { ...share(best.at), host: best.host } : share(p);
}

/** Rechnet die gespeicherten Elemente in Lagen um. Verschwindet das Möbel, bleibt das Element an seinem letzten Platz. */
export function placeElements(map: Pick<RoomMap, 'surfaces' | 'elements' | 'field'>, aspect: number): Placed[] {
  const width = VIRTUAL_HEIGHT * aspect;
  const all = map.elements.length ? rims(map, aspect).rims : [];
  return map.elements.map(({ id, type, x, y, host, flip, set, color }) => {
    const rim = host && all.find((r) => r.surface === host.surface && r.edge === host.edge);
    const base = { id, type, flip: flip === true, set: readSettings(settingsOf(type), set), color: color ?? infoOf(type).color };
    if (!rim || !host) return { ...base, x: x * width, y: y * VIRTUAL_HEIGHT, n: { x: 0, y: infoOf(type).mount === 'ceiling' ? 1 : -1 } };
    return { ...base, x: rim.a.x + (rim.b.x - rim.a.x) * host.k, y: rim.a.y + (rim.b.y - rim.a.y) * host.k, n: rim.n };
  });
}

export function buildLevel(map: Pick<RoomMap, 'surfaces' | 'elements' | 'autoSteps' | 'field' | 'rules'>, aspect: number, size: number): Level {
  const width = VIRTUAL_HEIGHT * aspect;
  const height = VIRTUAL_HEIGHT;
  const r = FIGURE_RADIUS * size;
  const field = fieldOutline(map.field, aspect);
  const border = solidOf(field, true);
  const level: Level = { width, height, platforms: [], solids: [border], edges: [...border.edges.map((e) => ({ ...e, rim: !e.top }))], field, box: border.box, portals: [], lava: [], elements: placeElements(map, aspect), rules: map.rules, lost: { platforms: [], elements: new Set(), sealed: 0 } };
  const tops: Platform[] = [];
  for (const s of map.surfaces) {
    const shape = s.visible ? shapeOf(s, aspect) : null;
    if (!shape || s.role === 'deco') continue;
    const { outline } = shape;
    if (s.role === 'portal' || s.role === 'lava') {
      const b = bounds(outline);
      (s.role === 'portal' ? level.portals : level.lava).push({ outline, center: { x: b.x + b.w / 2, y: b.y + b.h / 2 } });
      continue;
    }
    const edges = topEdges(outline);
    tops.push(...(s.role === 'step' ? edges.map((e) => ({ ...e, helper: true })) : edges));
    if (s.role === 'step') continue;
    if (s.role === 'platform') {
      level.edges.push(...edges);
    } else {
      const solid = solidOf(outline);
      level.solids.push(solid);
      level.edges.push(...solid.edges);
    }
  }
  const floors = border.edges.filter((e) => e.top).map(({ a, b }): Platform => ({ a, b, floor: true }));
  const free = floors.flatMap((f) => freeParts(f, level.solids, r));
  const parts = tops.flatMap((p) => freeParts(p, level.solids, r));
  const open = [...free, ...parts].filter((p) => !p.small && !p.helper);
  // Oft ist der Boden noch einmal als flaches Möbel eingezeichnet. Dann zählt dessen Oberkante als Boden, der echte liegt darunter vergraben.
  const bottom = Math.max(...floors.flatMap((f) => [f.a.y, f.b.y]));
  const low = (p: Platform): number => Math.max(p.a.y, p.b.y);
  for (const p of open) if (bottom - low(p) < LOW) p.floor = true;
  // Ist alles hoch zugestellt, beginnt das Spiel auf dem niedrigsten Möbel. Ohne jeden Platz bleibt der Boden als Notlösung.
  if (open.length && !open.some((p) => p.floor)) open.reduce((p, q) => (low(q) > low(p) ? q : p)).floor = true;
  level.platforms.push(...(open.length ? free : floors), ...parts);
  // Ergänzte Stufen rechnen ohne Wandsprung: Der ist eine Abkürzung, und der Computergegner kann ihn nicht.
  const room = rooms(level, size);
  const wide = (p: Platform): number => p.b.x - p.a.x;
  const ground = level.platforms.filter((p) => p.floor && !p.small);
  // Gespielt wird im größten Raum, nicht in einer abgetrennten Ecke mit zufällig breitem Boden.
  const start = ground.sort((p, q) => room.space(q) - room.space(p) || wide(q) - wide(p))[0] ?? level.platforms[0];
  const inner = [...shafts(level, size), ...gates(level, size)];
  if (map.autoSteps) {
    // Neue Stufen öffnen manchmal weitere Wege, deshalb so oft, bis nichts mehr dazukommt.
    for (let i = 0, before = -1; i < 4 && before !== level.platforms.length; i++) {
      before = level.platforms.length;
      addHelpers(level, size, start, room);
    }
    // Enge Stellen brauchen kürzere Stufen in kleineren Abständen, notfalls zusammen mit Wandsprüngen.
    if (findLost(level, size, inner, start, room).platforms.some((p) => room.joined(start, p))) {
      const scene = { ...level, platforms: [...level.platforms, ...inner] };
      addHelpers(scene, size, start, room, true);
      level.platforms.push(...scene.platforms.filter((p) => p.made && !level.platforms.includes(p)));
    }
  }
  level.lost = findLost(level, size, inner, start, room);
  return level;
}

/** Ändert sich nur, wenn das Level neu berechnet werden muss. */
export const levelKey = (map: RoomMap, aspect: number, size: number): string =>
  JSON.stringify([aspect, size, map.field, map.rules, map.autoSteps, map.elements, map.surfaces.map((s) => [s.id, s.points, s.role, s.visible, s.kind, s.form, s.amount, s.bends])]);
