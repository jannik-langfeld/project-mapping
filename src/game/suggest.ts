import type { Vec2 } from '../geometry';
import { createSurface, LINE_HALF, newId, VIRTUAL_HEIGHT, type RoomMap, type Surface } from '../model';
import { ELEMENT_TYPES, infoOf, type ElementGroup, type ElementType, type LevelElement } from './catalog';
import { buildLevel, isClear, snap, yAt, type Level } from './level';

export type Density = 'calm' | 'normal' | 'wild';
export const DENSITIES: { id: Density; name: string }[] = [
  { id: 'calm', name: 'Ruhig' },
  { id: 'normal', name: 'Normal' },
  { id: 'wild', name: 'Wild' },
];
const AMOUNT: Record<Density, Record<ElementGroup, number>> = {
  calm: { help: 2, move: 1, enemy: 1, danger: 1, world: 1 },
  normal: { help: 3, move: 2, enemy: 2, danger: 2, world: 2 },
  wild: { help: 4, move: 4, enemy: 4, danger: 4, world: 3 },
};

/** Stufen, die das Spiel sonst selbst ergänzt, als Hilfslinien zum Bearbeiten. */
export function stepsFor(map: RoomMap, aspect: number, size: number): Surface[] {
  const width = VIRTUAL_HEIGHT * aspect;
  const steps: Surface[] = [];
  for (const p of buildLevel({ ...map, elements: [], autoSteps: true }, aspect, size).platforms) {
    if (!p.made) continue;
    // Die Oberkante der Linie soll genau dort liegen, wo die Stufe war.
    const points = [p.a, p.b].map((v) => ({ x: v.x / width, y: (v.y + LINE_HALF) / VIRTUAL_HEIGHT }));
    steps.push({ ...createSurface('line', points, [...map.surfaces, ...steps], 'Hilfslinie'), role: 'step' });
  }
  return steps;
}

/** Stellt aus den gezeichneten Flächen ein spielbares Level zusammen. Jeder Aufruf würfelt neu. */
export function suggestLevel(map: RoomMap, aspect: number, size: number, density: Density, random = Math.random): RoomMap {
  const portals = map.surfaces.filter((s) => s.role === 'portal' && s.visible);
  // Ein einzelnes Portal führt nirgendwohin, als Möbel ist es nützlicher.
  const surfaces = map.surfaces.map((s) => (portals.length === 1 && s === portals[0] ? { ...s, role: 'solid' as const } : s));
  const next: RoomMap = { ...map, surfaces, elements: [], autoSteps: false };
  next.surfaces = [...surfaces, ...stepsFor(next, aspect, size)];
  const level = buildLevel(next, aspect, size);
  const area = (level.box.w * level.box.h) / (1920 * 1080) / size;
  const taken: Vec2[] = [];

  for (const group of ['help', 'move', 'enemy', 'danger', 'world'] as const) {
    const types = ELEMENT_TYPES.filter((t) => infoOf(t).group === group && t !== 'start' && t !== 'reactor')
      .map((t) => ({ t, r: random() + (t === 'heal' || t === 'trampoline' ? 1 : 0) }))
      .sort((a, b) => b.r - a.r).map((v) => v.t);
    const count = Math.max(1, Math.round(AMOUNT[density][group] * Math.min(1.4, Math.max(0.5, area))));
    let done = 0;
    for (const type of types) {
      if (done === count) break;
      const at = spot(type, level, size, taken, random);
      if (!at) continue;
      const place = snap(type, at, next, aspect);
      taken.push(at);
      done++;
      const flip = infoOf(type).turns && at.x > level.box.x + level.box.w / 2;
      const element: LevelElement = { id: newId(), type, ...place, ...(flip ? { flip } : {}) };
      next.elements.push(element);
    }
  }
  const { lost } = buildLevel(next, aspect, size);
  next.elements = next.elements.filter((e) => !lost.elements.has(e.id));
  // Der Haken gehört dem Nutzer: Verschiebt er danach etwas, kommen fehlende Stufen weiter von selbst dazu.
  next.autoSteps = map.autoSteps;
  return next;
}

/** Sucht einen freien, zum Element passenden Platz. */
function spot(type: ElementType, level: Level, size: number, taken: Vec2[], random: () => number): Vec2 | null {
  const { box, solids } = level;
  const { mount } = infoOf(type);
  const open = (x: number, y: number, r: number): boolean => isClear(solids, x, y, r * size);
  const options: { at: Vec2; score: number }[] = [];
  const add = (x: number, y: number, score: number): void => {
    const gap = Math.min(Infinity, ...taken.map((t) => Math.hypot(t.x - x, t.y - y)));
    if (gap > 170 * size) options.push({ at: { x, y }, score: score + random() * 0.6 });
  };
  const high = (y: number): number => (box.y + box.h - y) / box.h;
  if (mount === 'floor' || type === 'saw' || type === 'spikes') {
    const wide = { conveyor: 240, shock: 210, robot: 220, spikes: 260, saw: 260 }[type as string] ?? 90;
    for (const p of level.platforms) {
      if (p.small || p.helper || level.lost.platforms.includes(p)) continue;
      const w = p.b.x - p.a.x;
      if (w < wide * size) continue;
      const margin = (wide / 2) * size;
      for (let x = p.a.x + margin; x <= p.b.x - margin + 1; x += 45 * size) {
        const y = yAt(p, x);
        if (!open(x, y - 40 * size, 30)) continue;
        // Hilfe lohnt den Weg nach oben, Sprunghilfen gehören nach unten und brauchen Luft darüber.
        const lofty = ['trampoline', 'geyser', 'cannon'].includes(type);
        if (lofty && !(open(x, y - 160 * size, 30) && open(x, y - 300 * size, 30))) continue;
        add(x, y, lofty ? 1 - high(y) : infoOf(type).group === 'help' || type === 'robot' ? high(y) : 0.4);
      }
    }
  } else if (mount === 'free') {
    const room = { heli: 75, lift: 90, gravity: 60, hole: 70, crumble: 80 }[type as string] ?? 55;
    for (let i = 0; i < 90; i++) {
      const x = box.x + box.w * (0.08 + 0.84 * random());
      const y = box.y + box.h * (0.1 + 0.75 * random());
      if (!open(x, y, room)) continue;
      add(x, y, type === 'heli' ? high(y) * 2 : type === 'lift' ? 2 - 2 * high(y) : 0.5);
    }
  } else {
    // Türme, Laser, Windkanäle und Spinnen: von einem freien Punkt aus senkrecht oder waagerecht zur nächsten Kante.
    for (let i = 0; i < 90; i++) {
      const x = box.x + box.w * (0.05 + 0.9 * random());
      const y = box.y + box.h * (0.05 + 0.85 * random());
      if (!open(x, y, 50)) continue;
      if (type === 'spider') add(x, y, high(y));
      else if (!open(x, y, 85)) add(x, y, type === 'turret' ? high(y) : 0.5);
    }
  }
  return options.sort((a, b) => b.score - a.score)[0]?.at ?? null;
}
