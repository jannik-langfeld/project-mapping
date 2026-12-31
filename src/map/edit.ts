/** Rechnet mit Flächen, ohne DOM: runde Kanten, Malen, Vereinfachen, Einrasten, Drehen, Spiegeln, Aufteilen. */
import { apply, bounds, contains, distance, isConvex, squareToQuad, type Vec2 } from '../geometry';
import { MAX_OUTLINE, MAX_POINTS, newId, shapeOf, VIRTUAL_HEIGHT, type Surface } from '../model';

const toPx = (aspect: number) => (p: Vec2): Vec2 => ({ x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT });
const toShare = (aspect: number) => (p: Vec2): Vec2 => ({ x: p.x / (VIRTUAL_HEIGHT * aspect), y: p.y / VIRTUAL_HEIGHT });

/** Vier Ecken mit perspektivischer Entzerrung, im Unterschied zu freier Form und Linie. */
export const framed = (s: Surface): boolean => s.kind === 'quad' || s.kind === 'ellipse' || s.kind === 'shape';
/** Bei diesen Flächen liegt jeder Punkt wirklich auf dem Umriss. */
export const bendable = (s: Surface): boolean => s.kind === 'quad' || s.kind === 'polygon' || s.kind === 'line';

/** Verschiebt alles, was zu einer Fläche gehört. */
export function movePoints(s: Pick<Surface, 'points' | 'holes'>, move: (p: Vec2) => Vec2): Pick<Surface, 'points' | 'holes'> {
  return { points: s.points.map(move), ...(s.holes ? { holes: s.holes.map((h) => h.map(move)) } : {}) };
}

const cross = (a: Vec2, b: Vec2, c: Vec2): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const offLine = (a: Vec2, b: Vec2, p: Vec2): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const k = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
};
export const areaOf = (points: Vec2[]): number =>
  Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;

function thin(points: Vec2[], eps: number): Vec2[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  let [far, at] = [0, 0];
  for (let i = 1; i < points.length - 1; i++) {
    const d = offLine(a, b, points[i]);
    if (d > far) [far, at] = [d, i];
  }
  return far <= eps ? [a, b] : [...thin(points.slice(0, at + 1), eps).slice(0, -1), ...thin(points.slice(at), eps)];
}

/** Lässt Punkte eines geschlossenen Umrisses weg, die kaum etwas ändern, bis höchstens `max` übrig sind. */
export function simplify(points: Vec2[], eps: number, max = MAX_POINTS): Vec2[] {
  if (points.length < 4) return points;
  // Zwei sicher wichtige Punkte: der am weitesten von der Mitte entfernte und sein fernster Gegenpunkt.
  const b = bounds(points);
  const middle = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const farthest = (from: Vec2): number => points.reduce((best, p, i) => (distance(p, from) > distance(points[best], from) ? i : best), 0);
  const first = farthest(middle);
  const ring = [...points.slice(first), ...points.slice(0, first)];
  const other = ring.reduce((best, p, i) => (distance(p, ring[0]) > distance(ring[best], ring[0]) ? i : best), 0);
  for (let e = eps; ; e *= 1.3) {
    const out = [...thin(ring.slice(0, other + 1), e).slice(0, -1), ...thin([...ring.slice(other), ring[0]], e).slice(0, -1)];
    if (out.length <= max) return out;
  }
}

/** Rundet Ecken ab, indem jede Kante zweimal an den Enden gekürzt wird. */
export function smooth(points: Vec2[], eps = 0.8): Vec2[] {
  let ring = points;
  for (let n = 0; n < 2; n++) {
    ring = ring.flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length];
      return [{ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 }];
    });
  }
  return simplify(ring, eps);
}

/**
 * Prüft, ob der gemalte Strich mit seinem letzten Stück eine Fläche schließt: Er kreuzt sich selbst oder kommt zum Anfang zurück.
 * Reste vor und hinter der Schleife fallen weg. Winzige Kringel durch Zittern zählen nicht.
 */
export function closedLoop(points: Vec2[], near: number, least: number): Vec2[] | null {
  const n = points.length;
  if (n < 4) return null;
  const [p, q] = [points[n - 2], points[n - 1]];
  for (let i = 0; i < n - 3; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (cross(a, b, p) * cross(a, b, q) >= 0 || cross(p, q, a) * cross(p, q, b) >= 0) continue;
    const k = cross(a, b, p) / (cross(a, b, p) - cross(a, b, q));
    const at = { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
    const loop = [at, ...points.slice(i + 1, n - 1)];
    if (areaOf(loop) >= least) return loop;
  }
  return distance(points[0], q) <= near && areaOf(points) >= least ? points.slice(0, -1) : null;
}

/** Stärkste Krümmung: Der Bogen steht dann so weit heraus, wie die Kante lang ist. */
export const MAX_BEND = 1;
/** Teile, in die ein Bogen zerlegt wird. */
const partsOf = (bend: number): number => (bend ? Math.min(20, Math.max(6, Math.ceil(Math.abs(Math.atan(2 * bend) * 4) / 0.11))) : 1);
/** Punkt auf dem Kreisbogen über der Kante `a`-`b`; `k` läuft von 0 bis 1. */
export function onArc(a: Vec2, b: Vec2, bend: number, k: number): Vec2 {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  if (!bend) return { x: a.x + dx * k, y: a.y + dy * k };
  const half = Math.atan(2 * bend) * 2;
  const r = 0.5 / Math.sin(half);
  const w = half * (2 * k - 1);
  const along = 0.5 + r * Math.sin(w);
  const out = r * (Math.cos(w) - Math.cos(half));
  return { x: a.x + dx * along + dy * out, y: a.y + dy * along - dx * out };
}
/** Krümmung, mit der die Kante durch `p` geht. Fast gerade wird gerade. */
export function bendTo(a: Vec2, b: Vec2, p: Vec2): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const out = ((p.x - (a.x + b.x) / 2) * dy - (p.y - (a.y + b.y) / 2) * dx) / Math.max(1e-9, dx * dx + dy * dy);
  return Math.abs(out) < 0.025 ? 0 : Math.max(-MAX_BEND, Math.min(MAX_BEND, out));
}
/** Umriss mit ausgerechneten runden Kanten. */
export function bent(points: Vec2[], bends: number[] | undefined, closed: boolean, max = MAX_OUTLINE): Vec2[] {
  if (!bends?.some(Boolean)) return points;
  const edges = closed ? points.length : points.length - 1;
  const parts = points.map((_, i) => (i < edges ? partsOf(bends[i] ?? 0) : 1));
  const total = parts.reduce((a, b) => a + b, 0);
  const squeeze = total > max ? (max - points.length) / (total - points.length) : 1;
  return points.flatMap((a, i) => {
    const n = Math.max(1, Math.floor(1 + (parts[i] - 1) * squeeze));
    return Array.from({ length: n }, (_, j) => onArc(a, points[(i + 1) % points.length], bends[i] ?? 0, j / n));
  });
}

/** Fügt nach Kante `edge` einen Punkt ein; eine runde Kante bleibt ungefähr rund. */
export function addPoint(s: Surface, edge: number, p: Vec2): void {
  s.points = [...s.points.slice(0, edge + 1), p, ...s.points.slice(edge + 1)];
  if (!s.bends) return;
  const half = (s.bends[edge] ?? 0) / 2;
  s.bends = [...s.bends.slice(0, edge), half, half, ...s.bends.slice(edge + 1)];
}
export function dropPoint(s: Surface, index: number): void {
  s.points = s.points.filter((_, i) => i !== index);
  if (s.bends) s.bends = s.bends.filter((_, i) => i !== index);
  if (s.bends && !s.bends.some(Boolean)) delete s.bends;
}
export function setBend(s: Surface, edge: number, bend: number): void {
  const next = s.points.map((_, i) => (i === edge ? bend : s.bends?.[i] ?? 0));
  if (next.some(Boolean)) s.bends = next;
  else delete s.bends;
}

/** Macht aus jeder Form eine freie Form, deren Punkte einzeln zu fassen sind. */
export function toPolygon(s: Surface, aspect: number): boolean {
  const shape = s.kind === 'line' ? null : shapeOf(s, aspect);
  if (!shape) return false;
  s.points = simplify(shape.outline, 0.3).map(toShare(aspect));
  if (shape.holes.length) s.holes = shape.holes.map((h) => h.map(toShare(aspect)));
  s.kind = 'polygon';
  delete s.bends;
  delete s.form;
  delete s.amount;
  return true;
}
/** Begradigt eine freie Form. Bleiben vier Ecken übrig, wird sie zum Viereck und bekommt dessen Perspektive. */
export function straighten(s: Surface, aspect: number): void {
  const pts = bent(s.points, s.bends, true).map(toPx(aspect));
  const b = bounds(pts);
  let out = simplify(pts, Math.hypot(b.w, b.h) * 0.03);
  if (out.length < 3) return;
  delete s.bends;
  if (out.length === 4 && isConvex(out)) {
    // Ein Viereck beginnt oben links und läuft im Uhrzeigersinn.
    if (cross(out[0], out[1], out[2]) < 0) out = [...out].reverse();
    const first = out.reduce((best, p, i) => (p.x + p.y < out[best].x + out[best].y ? i : best), 0);
    out = [...out.slice(first), ...out.slice(0, first)];
    s.kind = 'quad';
  }
  s.points = out.map(toShare(aspect));
}

/** Mitte des Rechtecks um alle Flächen, in virtuellen Pixeln. */
export function middleOf(surfaces: Pick<Surface, 'points'>[], aspect: number): Vec2 {
  const b = bounds(surfaces.flatMap((s) => s.points).map(toPx(aspect)));
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}
/** Dreht (in Grad) und vergrößert um einen Punkt in virtuellen Pixeln. */
export function turned(center: Vec2, degrees: number, size: number, aspect: number): (p: Vec2) => Vec2 {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180) * size, Math.sin((degrees * Math.PI) / 180) * size];
  return (p) => {
    const o = toPx(aspect)(p);
    const [x, y] = [o.x - center.x, o.y - center.y];
    return toShare(aspect)({ x: center.x + x * c - y * s, y: center.y + x * s + y * c });
  };
}

const reorder = <T>(list: T[], order: number[]): T[] => order.map((i) => list[i]);
/** Spiegelt an der Mitte. Bei Vierecken und Kreisen bleibt der Inhalt lesbar, eine Form wie der Pfeil dreht sich um. */
export function mirror(s: Surface, axis: 'x' | 'y', center: Vec2, aspect: number): void {
  const c = toShare(aspect)(center)[axis];
  Object.assign(s, movePoints(s, (p) => ({ ...p, [axis]: 2 * c - p[axis] })));
  if (s.kind === 'quad' || s.kind === 'ellipse') {
    s.points = reorder(s.points, axis === 'x' ? [1, 0, 3, 2] : [3, 2, 1, 0]);
    if (s.bends) s.bends = reorder(s.bends, axis === 'x' ? [0, 3, 2, 1] : [2, 1, 0, 3]);
  } else if (s.bends) s.bends = s.bends.map((b) => -b || 0);
}

export const copyOf = (s: Surface, name: string): Surface => {
  const copy = { ...structuredClone(s), id: newId(), name: name.slice(0, 60), seed: Math.random() * 100 };
  delete copy.group;
  return copy;
};
/** Teilt eine Fläche perspektivisch richtig in Fächer. `gap` ist der Steg als Anteil eines Fachs. */
export function split(s: Surface, columns: number, rows: number, gap: number): Surface[] {
  const m = framed(s) && isConvex(s.points) ? squareToQuad(s.points) : null;
  if (!m) return [];
  const [w, h] = [1 / (columns + (columns - 1) * gap), 1 / (rows + (rows - 1) * gap)];
  return Array.from({ length: columns * rows }, (_, i) => {
    const [x, y] = [(i % columns) * w * (1 + gap), Math.floor(i / columns) * h * (1 + gap)];
    const part = copyOf(s, `${s.name} · ${i + 1}`);
    part.points = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }].map((p) => apply(m, p));
    delete part.bends;
    delete part.holes;
    return part;
  });
}

/** Kleinste Fläche, in der `s` ganz liegt. */
export function around(s: Surface, all: Surface[], aspect: number): Surface | null {
  const inner = shapeOf(s, aspect)?.outline;
  if (!inner || s.kind === 'line') return null;
  return all
    .flatMap((o) => {
      const shape = o.id !== s.id && o.kind !== 'line' && o.visible ? shapeOf(o, aspect) : null;
      return shape && inner.every((p) => contains(shape.outline, p) && !shape.holes.some((h) => contains(h, p))) ? [{ o, size: areaOf(shape.outline) }] : [];
    })
    .sort((a, b) => a.size - b.size)[0]?.o ?? null;
}
export const MAX_HOLES = 8;
/** Stanzt den Umriss von `s` als Loch in `host`. */
export function punch(host: Surface, s: Surface, aspect: number): boolean {
  const inner = shapeOf(s, aspect)?.outline;
  if (!inner || (host.holes?.length ?? 0) >= MAX_HOLES) return false;
  host.holes = [...(host.holes ?? []), simplify(inner, 0.3, 32).map(toShare(aspect))];
  return true;
}

export interface Snap { p: Vec2; at: Vec2 | null }
/** Zieht einen Punkt an Ecken und Kanten anderer Flächen und an den Bildrand. Ecken gehen vor. `reach` in virtuellen Pixeln. */
export function snapPoint(p: Vec2, others: Surface[], aspect: number, reach: number): Snap {
  const v = toPx(aspect)(p);
  const width = VIRTUAL_HEIGHT * aspect;
  let best: Vec2 | null = null;
  let near = reach;
  const outlines = others.map((s) => {
    const real = bendable(s) ? s.points.map(toPx(aspect)) : [];
    return { real, line: s.kind === 'line' ? bent(real, s.bends, false) : shapeOf(s, aspect)?.outline ?? [], closed: s.kind !== 'line' };
  });
  for (const o of outlines.flatMap((l) => l.real)) if (distance(o, v) < near) [best, near] = [o, distance(o, v)];
  if (!best) {
    near = reach * 0.75;
    for (const { line, closed } of outlines) {
      line.forEach((a, i) => {
        if (!closed && i === line.length - 1) return;
        const b = line[(i + 1) % line.length];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const k = Math.min(1, Math.max(0, ((v.x - a.x) * dx + (v.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
        const at = { x: a.x + dx * k, y: a.y + dy * k };
        if (distance(at, v) < near) [best, near] = [at, distance(at, v)];
      });
    }
  }
  if (!best) {
    const x = Math.abs(v.x) < near ? 0 : Math.abs(v.x - width) < near ? width : v.x;
    const y = Math.abs(v.y) < near ? 0 : Math.abs(v.y - VIRTUAL_HEIGHT) < near ? VIRTUAL_HEIGHT : v.y;
    if (x !== v.x || y !== v.y) best = { x, y };
  }
  if (!best) return { p, at: null };
  const at = toShare(aspect)(best);
  return { p: at, at };
}

/** Ausschnitt der Vorschau: `k`-fach vergrößert, `x`/`y` ist die linke obere Ecke als Anteil des ganzen Bilds. */
export interface View { k: number; x: number; y: number }
export const WHOLE: View = { k: 1, x: 0, y: 0 };
export const MAX_ZOOM = 16;
/** Hält den Ausschnitt im Bild. */
export function keepView(v: View): View {
  const k = Math.min(MAX_ZOOM, Math.max(1, v.k));
  const keep = (n: number): number => Math.min(1 - 1 / k, Math.max(0, n));
  return { k, x: keep(v.x), y: keep(v.y) };
}
/** Vergrößert so, dass der Punkt `p` unter dem Zeiger stehen bleibt. */
export const zoomAt = (v: View, p: Vec2, factor: number): View => {
  const k = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
  return keepView({ k, x: p.x - ((p.x - v.x) * v.k) / k, y: p.y - ((p.y - v.y) * v.k) / k });
};
/** Ausschnitt, der diese Punkte mit etwas Rand zeigt. */
export function viewOf(points: Vec2[]): View {
  const b = bounds(points);
  const k = Math.min(MAX_ZOOM, Math.max(1, 0.7 / Math.max(b.w, b.h, 0.02)));
  return keepView({ k, x: b.x + b.w / 2 - 0.5 / k, y: b.y + b.h / 2 - 0.5 / k });
}
