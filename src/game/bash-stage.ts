import { FIGURE_RADIUS, isClear, yAt, type Level, type Platform } from './level';

/** Level für „Abrissparty“: Der Boden ist ein Abgrund, der Rand eine Energiewand, durch die man nur mit Wucht fliegt. */
export interface Stage extends Level {
  /** Höhe, ab der man verloren ist, bevor der Abgrund steigt. */
  abyss: number;
}

/** So flach über der Unterkante gilt ein Möbel als Boden und versinkt mit im Abgrund. */
const LOW = 60;
/** Diese Elemente helfen über dem Abgrund, alles andere hinge dort sinnlos herum. */
const AFLOAT = new Set(['trampoline', 'fan', 'geyser']);
const PLATE = 190;

export function stageOf(level: Level, size: number): Stage {
  const { box } = level;
  const bottom = box.y + box.h;
  const border = level.solids[0];
  const sunk = (y: number): boolean => bottom - y < LOW;
  const floors = level.platforms.filter((p) => sunk(Math.max(p.a.y, p.b.y)));
  const abyss = Math.min(bottom, ...floors.flatMap((p) => [p.a.y, p.b.y]));
  const solids = level.solids.slice(1).filter((s) => !sunk(s.box.y));
  const stage: Stage = {
    ...level, abyss, solids,
    // Die üblichen Stufen führen vom Boden hinauf. Hier gibt es keinen, dafür Doppelsprung und Haken.
    platforms: level.platforms.filter((p) => !floors.includes(p) && !p.made),
    edges: level.edges.slice(border.edges.length).filter((e) => !sunk(Math.min(e.a.y, e.b.y))),
    elements: level.elements.filter((e) => !sunk(e.y) || AFLOAT.has(e.type)),
    lost: { platforms: [], elements: new Set(), sealed: 0 },
  };
  fillGaps(stage, size);
  return stage;
}

/** Wo weit und breit nichts zum Stehen ist, schwebt ein Steg. So wird auch ein einzelnes Regal zur Arena. */
function fillGaps(stage: Stage, size: number): void {
  const { box, abyss } = stage;
  const r = FIGURE_RADIUS * size;
  const half = Math.min(PLATE * size, box.w * 0.3) / 2;
  const [high, low] = [box.y + (abyss - box.y) * 0.34, abyss - Math.max(70, 90 * size)];
  /** Abstand zum nächsten Platz, an dem man sich in brauchbarer Höhe fangen kann. */
  const near = (x: number): number => stage.platforms.reduce((best, p) => {
    if (p.small || Math.min(p.a.y, p.b.y) > low || Math.max(p.a.y, p.b.y) < high) return best;
    return Math.min(best, Math.max(0, p.a.x - x, x - p.b.x));
  }, Infinity);
  const fits = (x: number, y: number): boolean => [-1, -0.5, 0, 0.5, 1].every((k) =>
    isClear(stage.solids, x + k * half, y - r * 1.2, r) && !stage.lava.some((z) => Math.abs(z.center.x - x) < half * 1.5 && Math.abs(z.center.y - y) < 150 * size));
  const add = (x: number, y: number): void => { stage.platforms.push({ a: { x: x - half, y }, b: { x: x + half, y }, helper: true, made: true }); };
  const far = Math.min(330 * size, box.w * 0.19);
  for (let n = 0; n < 6; n++) {
    let best: { x: number; y: number; gap: number } | null = null;
    for (let i = 0; i <= 24; i++) {
      const x = box.x + box.w * 0.16 + (box.w * 0.68 * i) / 24;
      // Ohne jedes Möbel beginnt es in der Mitte.
      const gap = Math.min(near(x), 2000 - Math.abs(x - box.x - box.w / 2));
      if (gap < far || (best && gap <= best.gap)) continue;
      const heights = n % 2 ? [0.6, 0.72, 0.5, 0.82, 0.42] : [0.74, 0.62, 0.84, 0.52, 0.42];
      const y = heights.map((k) => box.y + (abyss - box.y) * k).find((h) => h <= low && fits(x, h));
      if (y !== undefined) best = { x, y, gap };
    }
    if (!best) break;
    add(best.x, best.y);
  }
  // Fehlt es an Höhe, kommt eine zweite Ebene dazu, höchstens drei Stege.
  for (let n = 0; n < 3 && stage.platforms.filter((p) => !p.small).length < 6; n++) {
    let best: { x: number; y: number; gap: number } | null = null;
    for (let i = 0; i <= 24; i++) for (const k of [0.36, 0.44, 0.52]) {
      const [x, y] = [box.x + box.w * 0.14 + (box.w * 0.72 * i) / 24, box.y + (abyss - box.y) * k];
      const gap = Math.min(...stage.platforms.map((p) => Math.hypot(Math.max(0, p.a.x - x, x - p.b.x), (yAt(p, Math.min(p.b.x, Math.max(p.a.x, x))) - y) * 1.4)));
      // Mit Doppelsprung noch zu schaffen, aber nicht gleich nebenan.
      if (gap < 250 * size || gap > 430 * size || (best && gap <= best.gap) || !fits(x, y)) continue;
      best = { x, y, gap };
    }
    if (!best) break;
    add(best.x, best.y);
  }
}

/** Plätze für den Start und die Rückkehr, mit freiem Kopf und weg von den Kanten. */
export function perches(stage: Pick<Level, 'platforms' | 'solids' | 'lava'>, size: number, floor: number): { x: number; y: number; on: Platform }[] {
  const r = FIGURE_RADIUS * size;
  return stage.platforms.flatMap((on) => {
    const w = on.b.x - on.a.x;
    const n = Math.max(1, Math.floor(w / (90 * size)));
    return Array.from({ length: n }, (_, i) => {
      const x = on.a.x + (w * (i + 0.5)) / n;
      return { x, y: yAt(on, x) - r, on };
    });
  }).filter((p) => p.y + r < floor - 30 * size && isClear(stage.solids, p.x, p.y - 2, r * 0.65)
    && !stage.lava.some((z) => z.outline.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < r * 2)));
}
