import { bounds, type Vec2 } from '../geometry';
import { shapeOf, VIRTUAL_HEIGHT, type Surface } from '../model';

/** Strecke, auf der man steht, von links nach rechts. */
export interface Platform {
  a: Vec2;
  b: Vec2;
  /** Von der Software ergänzt, damit alles erreichbar ist. */
  helper?: boolean;
  floor?: boolean;
}
export interface Zone {
  outline: Vec2[];
  center: Vec2;
}
export interface Level {
  width: number;
  height: number;
  platforms: Platform[];
  portals: Zone[];
  lava: Zone[];
}

/** Sprunghöhe und -weite bei Figurengröße 1. */
export const JUMP_HEIGHT = 200;
export const JUMP_REACH = 230;
const STEP = JUMP_HEIGHT * 0.72;

export const yAt = (p: Platform, x: number): number =>
  p.a.y + ((p.b.y - p.a.y) * (x - p.a.x)) / Math.max(1e-6, p.b.x - p.a.x);

/** Oberkanten eines Umrisses, die flach genug zum Stehen sind. */
export function topEdges(outline: Vec2[]): Platform[] {
  let area = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    area += p.x * q.y - q.x * p.y;
  });
  const pts = area > 0 ? outline : [...outline].reverse();
  return pts.flatMap((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    return dx > 12 && Math.abs(b.y - a.y) <= dx ? [{ a, b }] : [];
  });
}

function reachable(from: Platform, to: Platform, size: number): boolean {
  const gap = Math.max(0, to.a.x - from.b.x, from.a.x - to.b.x);
  const lowest = Math.max(to.a.y, to.b.y);
  const start = Math.min(from.a.y, from.b.y);
  return gap <= JUMP_REACH * size && start - lowest <= JUMP_HEIGHT * 0.85 * size;
}

const middle = (p: Platform): Vec2 => ({ x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 });

/** Ergänzt schwebende Stufen, bis jede Fläche vom Boden aus erreichbar ist. */
function addHelpers(platforms: Platform[], width: number, size: number): void {
  const done = platforms.filter((p) => p.floor);
  const open = platforms.filter((p) => !p.floor).sort((p, q) => middle(q).y - middle(p).y);
  const half = 55 * size;
  while (open.length) {
    const next = open.findIndex((p) => done.some((d) => reachable(d, p, size)));
    if (next >= 0) {
      done.push(...open.splice(next, 1));
      continue;
    }
    const target = open.shift()!;
    const goal = middle(target);
    // Nächstgelegene erreichbare Stelle suchen und von dort aufsteigen.
    const foot = (d: Platform): Vec2 => {
      const x = Math.min(d.b.x, Math.max(d.a.x, goal.x));
      return { x, y: yAt(d, x) };
    };
    const below = done.map(foot).filter((f) => f.y >= goal.y - JUMP_HEIGHT * 0.5 * size);
    const from = below.sort((p, q) => Math.hypot(p.x - goal.x, p.y - goal.y) - Math.hypot(q.x - goal.x, q.y - goal.y))[0];
    const steps = Math.max(Math.ceil((from.y - goal.y) / (STEP * size)), Math.ceil(Math.abs(goal.x - from.x) / (JUMP_REACH * size)), 1);
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      // Abwechselnd versetzt, damit es ein Klettern bleibt und keine Leiter wird.
      const x = Math.min(width - half, Math.max(half, from.x + (goal.x - from.x) * k + (i % 2 ? 70 : -70) * size));
      const y = from.y + (goal.y - from.y) * k;
      const step: Platform = { a: { x: x - half, y }, b: { x: x + half, y }, helper: true };
      platforms.push(step);
      done.push(step);
    }
    done.push(target);
  }
}

export function buildLevel(surfaces: Surface[], aspect: number, size: number): Level {
  const width = VIRTUAL_HEIGHT * aspect;
  const height = VIRTUAL_HEIGHT;
  const floorY = height - 14;
  const platforms: Platform[] = [{ a: { x: 0, y: floorY }, b: { x: width, y: floorY }, floor: true }];
  const level: Level = { width, height, platforms, portals: [], lava: [] };
  for (const s of surfaces) {
    const shape = s.visible ? shapeOf(s, aspect) : null;
    if (!shape || s.role === 'deco') continue;
    if (s.role === 'platform') {
      for (const p of topEdges(shape.outline)) {
        // Kopffreiheit nach oben und Platz im Bild müssen da sein.
        const m = middle(p);
        if (m.y > 60 * size && m.y < floorY - 20 && p.b.x > 20 && p.a.x < width - 20) platforms.push(p);
      }
    } else {
      const b = bounds(shape.outline);
      const zone = { outline: shape.outline, center: { x: b.x + b.w / 2, y: b.y + b.h / 2 } };
      (s.role === 'portal' ? level.portals : level.lava).push(zone);
    }
  }
  addHelpers(platforms, width, size);
  return level;
}
