import { apply, invert, squareToQuad, isConvex, type Mat3, type Vec2 } from '../geometry';
import { movePoints } from '../map/edit';
import type { RoomMap } from '../model';

const multiply = (a: Mat3, b: Mat3): Mat3 =>
  Array.from({ length: 9 }, (_, i) => a[i - (i % 3)] * b[i % 3] + a[i - (i % 3) + 1] * b[(i % 3) + 3] + a[i - (i % 3) + 2] * b[(i % 3) + 6]);
const area = (a: Vec2, b: Vec2, c: Vec2): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/**
 * Sucht bis zu vier Ecken, die weit auseinander liegen und sich an der Wand wiederfinden lassen.
 * Die Ecken eines Kreises oder einer fertigen Form gibt es dort nicht, deshalb zählen sie nur, wenn sonst zu wenige da sind.
 */
export function landmarks(map: RoomMap): Vec2[] {
  const real = map.surfaces.filter((s) => s.role !== 'step');
  let points = real.filter((s) => s.kind !== 'ellipse' && s.kind !== 'shape').flatMap((s) => s.points);
  if (points.length < 4) points = real.flatMap((s) => s.points);
  if (points.length < 4) return [];
  // Je Richtung die äußerste Ecke; so entsteht ein großes, nach außen gewölbtes Viereck.
  const far = (dx: number, dy: number): Vec2 => points.reduce((a, b) => (b.x * dx + b.y * dy > a.x * dx + a.y * dy ? b : a));
  let best: Vec2[] = [];
  let size = 0;
  for (const turn of [0, 0.3, 0.6, 0.9, 1.2]) {
    const four = [2.35, 0.79, -0.79, -2.35].map((a) => far(Math.cos(a + turn), -Math.sin(a + turn)));
    if (new Set(four).size < 4 || !isConvex(four)) continue;
    const now = Math.abs(area(four[0], four[1], four[2])) + Math.abs(area(four[0], four[2], four[3]));
    if (now > size * 1.05) [best, size] = [four, now];
  }
  return size > 0.002 ? best.map((p) => ({ ...p })) : [];
}

/** Abbildung, die jede Marke auf ihr Ziel legt. Unbewegte Marken (`null`) folgen den bewegten. */
export function fit(from: Vec2[], to: (Vec2 | null)[], aspect: number): (p: Vec2) => Vec2 {
  // Im echten Seitenverhältnis rechnen, sonst verzerrt Drehen.
  const wide = (p: Vec2): Vec2 => ({ x: p.x * aspect, y: p.y });
  const slim = (p: Vec2): Vec2 => ({ x: p.x / aspect, y: p.y });
  const pairs = from.flatMap((a, i) => { const b = to[i]; return b ? [[wide(a), wide(b)] as const] : []; });
  if (!pairs.length) return (p) => p;
  if (pairs.length === 1) {
    const [[a, b]] = pairs;
    return (p) => { const w = wide(p); return slim({ x: w.x + b.x - a.x, y: w.y + b.y - a.y }); };
  }
  const [[a0, b0], [a1, b1]] = pairs;
  if (pairs.length === 2) {
    // Verschieben, drehen und vergrößern.
    const [ax, ay, bx, by] = [a1.x - a0.x, a1.y - a0.y, b1.x - b0.x, b1.y - b0.y];
    const n = ax * ax + ay * ay || 1e-9;
    const [c, s] = [(ax * bx + ay * by) / n, (ax * by - ay * bx) / n];
    return (p) => { const w = wide(p); const [x, y] = [w.x - a0.x, w.y - a0.y]; return slim({ x: b0.x + c * x - s * y, y: b0.y + s * x + c * y }); };
  }
  if (pairs.length === 3) {
    const [a2, b2] = pairs[2];
    const n = area(a0, a1, a2) || 1e-9;
    return (p) => {
      const w = wide(p);
      const [u, v] = [area(a0, w, a2) / n, area(a0, a1, w) / n];
      return slim({ x: b0.x + u * (b1.x - b0.x) + v * (b2.x - b0.x), y: b0.y + u * (b1.y - b0.y) + v * (b2.y - b0.y) });
    };
  }
  const A = squareToQuad(pairs.map((p) => p[0]));
  const back = A && invert(A);
  const B = squareToQuad(pairs.map((p) => p[1]));
  // Überkreuzte Marken haben keine sinnvolle Perspektive, dann gelten die ersten drei.
  if (!back || !B || !isConvex(pairs.map((p) => p[1]))) return fit(from, to.map((t, i) => (i === 3 ? null : t)), aspect);
  const m = multiply(B, back);
  return (p) => slim(apply(m, wide(p)));
}

/** Verschiebt alles, was einen festen Platz an der Wand hat. Elemente an Möbeln wandern mit ihrem Möbel. */
export function moveMap(map: RoomMap, move: (p: Vec2) => Vec2): RoomMap {
  const keep = (v: number): number => Math.min(1, Math.max(0, v));
  const inside = (p: Vec2): Vec2 => { const o = move(p); return { x: keep(o.x), y: keep(o.y) }; };
  return {
    ...map,
    surfaces: map.surfaces.map((s) => ({ ...s, ...movePoints(s, move) })),
    elements: map.elements.map((e) => ({ ...e, ...inside(e) })),
    field: isWhole(map.field) ? map.field : map.field.map(inside),
    panels: Object.fromEntries(Object.entries(map.panels).map(([id, p]) => [id, { ...p, ...inside(p) }])) as RoomMap['panels'],
  };
}
/** Ein nie eingegrenztes Spielfeld ist das ganze Beamerbild und bleibt es. */
const isWhole = (field: Vec2[]): boolean => field.length === 4 && field.every((p) => (p.x === 0 || p.x === 1) && (p.y === 0 || p.y > 0.98));
