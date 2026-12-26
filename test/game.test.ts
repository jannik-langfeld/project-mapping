import { describe, expect, it } from 'vitest';
import { Climb, MAX_PLAYERS, RADIUS, STARS_TO_WIN } from '../src/game/climb';
import { buildLevel, JUMP_HEIGHT, JUMP_REACH, topEdges, type Level } from '../src/game/level';
import { createSurface, type Role, type Surface } from '../src/model';
import { readPhone } from '../src/net/protocol';

const box = (x: number, y: number, w: number, h: number, role: Role = 'platform'): Surface => ({
  ...createSurface('quad', [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], []),
  role,
});
const run = (g: Climb, seconds: number): void => { for (let i = 0; i < seconds * 60; i++) g.update(1 / 60); };

function allReachable(level: Level, size: number): boolean {
  const seen = new Set(level.platforms.filter((p) => p.floor));
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of level.platforms) {
      if (seen.has(p)) continue;
      const ok = [...seen].some((d) =>
        Math.max(0, p.a.x - d.b.x, d.a.x - p.b.x) <= JUMP_REACH * size &&
        Math.min(d.a.y, d.b.y) - Math.max(p.a.y, p.b.y) <= JUMP_HEIGHT * size);
      if (ok) { seen.add(p); grew = true; }
    }
  }
  return seen.size === level.platforms.length;
}

describe('Level aus Möbeln', () => {
  it('nimmt nur die Oberkante, egal in welcher Richtung gezeichnet wurde', () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 100, y: 80 }, { x: 0, y: 80 }];
    for (const p of [pts, [...pts].reverse()]) {
      expect(topEdges(p)).toEqual([{ a: { x: 0, y: 0 }, b: { x: 100, y: 10 } }]);
    }
  });

  it('macht hohe und weit entfernte Regale erreichbar', () => {
    for (const size of [0.5, 1, 2]) {
      const level = buildLevel([box(0.05, 0.15, 0.2, 0.05), box(0.7, 0.3, 0.2, 0.4), box(0.45, 0.6, 0.1, 0.05)], 16 / 9, size);
      expect(level.platforms.some((p) => p.helper)).toBe(true);
      expect(allReachable(level, size)).toBe(true);
    }
  });

  it('kommt mit einem leeren Raum zurecht', () => {
    expect(buildLevel([], 16 / 9, 1).platforms).toHaveLength(1);
  });
});

describe('Regalklettern', () => {
  it('springt wirklich so hoch, wie das Level annimmt', () => {
    for (const size of [0.5, 1, 2]) {
      const g = new Climb(buildLevel([], 16 / 9, size), size);
      const p = g.join('a')!;
      run(g, 0.5);
      const floor = p.y;
      g.input('a', 0, true, 0);
      g.input('a', 0, true, 1);
      let top = floor;
      for (let i = 0; i < 120; i++) { g.update(1 / 60); top = Math.min(top, p.y); }
      expect(floor - top).toBeGreaterThan(JUMP_HEIGHT * 0.85 * size);
      expect(p.y).toBeCloseTo(floor);
    }
  });

  it('landet auf einer Plattform und fällt am Rand herunter', () => {
    const g = new Climb(buildLevel([box(0.4, 0.7, 0.2, 0.05)], 16 / 9, 1), 1);
    const p = g.join('a')!;
    Object.assign(p, { x: 960, y: 500, vy: 0 });
    run(g, 1);
    expect(p.y).toBeCloseTo(0.7 * 1080 - RADIUS);
    g.input('a', 1, false, 0);
    run(g, 2);
    expect(p.y).toBeCloseTo(1080 - 14 - RADIUS);
  });

  it('lässt höchstens vier mitspielen und gibt freie Plätze wieder her', () => {
    const g = new Climb(buildLevel([], 1.78, 1), 1);
    for (let i = 0; i < MAX_PLAYERS; i++) expect(g.join(`p${i}`)).not.toBeNull();
    expect(g.join('zu viel')).toBeNull();
    g.leave('p1');
    expect(g.join('neu')!.style).toBe(1);
  });

  it('endet mit einem Sieg und kehrt in die Lobby zurück', () => {
    const g = new Climb(buildLevel([box(0.1, 0.8, 0.8, 0.05)], 16 / 9, 1), 1);
    const p = g.join('a')!;
    g.start();
    run(g, 3.1);
    expect(g.phase).toBe('play');
    for (let i = 0; i < STARS_TO_WIN; i++) {
      Object.assign(p, { x: g.star!.x, y: g.star!.y });
      g.update(1 / 60);
    }
    expect(g.phase).toBe('won');
    expect(g.winner).toBe(p);
    run(g, 7.5);
    expect(g.phase).toBe('lobby');
  });

  it('schickt durch Portale und hängt auch bei Lava am Boden nicht fest', () => {
    const g = new Climb(buildLevel([box(0.1, 0.2, 0.1, 0.1, 'portal'), box(0.8, 0.2, 0.1, 0.1, 'portal'), box(0, 0.9, 0.6, 0.2, 'lava')], 16 / 9, 1), 1);
    const p = g.join('a')!;
    expect(p.x).toBeGreaterThan(0.6 * 1920);
    Object.assign(p, { x: 0.15 * 1920, y: 0.25 * 1080 });
    g.update(1 / 60);
    expect(p.x).toBeCloseTo(0.85 * 1920, -1);
    run(g, 2);
    g.events = [];
    run(g, 2);
    expect(g.events.filter((e) => e.type === 'burn')).toHaveLength(0);
  });
});

describe('Nachrichten vom Handy', () => {
  it('begrenzt Werte und verwirft Unsinn', () => {
    expect(readPhone('{"t":"in","n":3,"x":99,"j":1,"c":2,"r":8}')).toEqual({ t: 'in', n: 3, x: 1, j: 1, c: 2, r: 8 });
    for (const bad of ['', 'null', '[]', '{"t":"böse"}', '{']) expect(readPhone(bad)).toBeNull();
  });
});
