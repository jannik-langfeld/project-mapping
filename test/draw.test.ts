import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Brawl, WEAPONS, type WeaponId } from '../src/game/brawl';
import { ELEMENT_TYPES } from '../src/game/catalog';
import { drawBattle, drawFighters, drawLevel, drawLives, drawParticles, drawPlayer, drawScores, drawStar, drawTanks, drawTurn } from '../src/game/draw';
import { Climb } from '../src/game/climb';
import { drawBolts, drawMachine, drawPower } from '../src/game/gear';
import { buildLevel, snap } from '../src/game/level';
import { POWERS } from '../src/game/machines';
import { Tanks } from '../src/game/tanks';
import { createSurface, emptyMap, type RoomMap } from '../src/model';

/** Zeichenfläche, die wie der Browser bei ungültigen Werten abbricht und Sichern und Zurücksetzen mitzählt. */
const HEX = /^(#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(.*\)|hsl\(.*\))$/i;
const color = (c: unknown): void => { if (typeof c !== 'string' || !HEX.test(c) || c.includes('NaN')) throw new Error(`Farbe ${String(c)}`); };
const numbers = (list: unknown[]): void => { for (const v of list) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('keine Zahl'); };
const radius = (...r: number[]): void => { if (r.some((v) => !(v >= 0))) throw new Error(`Radius ${r.join()}`); };
function strict(): { ctx: CanvasRenderingContext2D; depth: () => number } {
  let depth = 0;
  const gradient = { addColorStop: (k: number, c: string) => { if (!(k >= 0 && k <= 1)) throw new Error('Stelle'); color(c); } };
  const own: Record<string, unknown> = {
    save: () => { depth++; },
    restore: () => { depth--; },
    createLinearGradient: (...a: number[]) => { numbers(a); return gradient; },
    createRadialGradient: (...a: number[]) => { numbers(a); radius(a[2], a[5]); return gradient; },
    arc: (...a: number[]) => { numbers(a); radius(a[2]); },
    ellipse: (...a: number[]) => { numbers(a); radius(a[2], a[3]); },
    globalAlpha: 1, canvas: { width: 1920, height: 1080 },
  };
  const ctx = new Proxy(own, {
    get: (o, key: string) => o[key] ?? ((...a: unknown[]) => numbers(a)),
    set: (o, key: string, v) => { if (/Style$/.test(key) && typeof v === 'string') color(v); if (typeof v === 'number') numbers([v]); o[key] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, depth: () => depth };
}

beforeAll(() => {
  vi.stubGlobal('Path2D', class {
    lineTo(...a: number[]): void { numbers(a); }
    closePath(): void { /* nichts zu prüfen */ }
    ellipse(...a: number[]): void { numbers(a); radius(a[2], a[3]); }
  });
});
beforeAll(() => {
  // Vorgemaltes geht durch dieselbe strenge Prüfung.
  vi.stubGlobal('OffscreenCanvas', class {
    getContext(): CanvasRenderingContext2D { return strict().ctx; }
    transferToImageBitmap(): { close: () => void } { return { close: () => undefined }; }
  });
});
afterAll(() => { vi.unstubAllGlobals(); });

const A = 16 / 9;
const area = (role: 'solid' | 'lava' | 'portal' | 'step', x: number) => ({ ...createSurface('quad', [{ x, y: 0.5 }, { x: x + 0.1, y: 0.5 }, { x: x + 0.1, y: 0.6 }, { x, y: 0.6 }], []), role });
const room: RoomMap = { ...emptyMap(), rules: { ...emptyMap().rules, crates: 2 }, surfaces: [area('solid', 0.1), area('lava', 0.3), area('portal', 0.5), area('portal', 0.7), area('step', 0.85)] };
room.elements = ELEMENT_TYPES.map((type, i) => ({ id: type, type, ...snap(type, { x: 60 + i * 70, y: 1000 }, room, A) }));

it('zeichnet alles, was im Spiel vorkommt, ohne abzubrechen', () => {
  const { ctx, depth } = strict();
  for (const size of [0.5, 1.75]) {
    const level = buildLevel(room, A, size);
    const g = new Brawl(level, size);
    const [a] = [g.join('a')!, g.join('b')];
    g.start();
    const weapons = Object.keys(WEAPONS) as WeaponId[];
    const powers = Object.keys(POWERS) as (keyof typeof POWERS)[];
    const seen = new Set<string>();
    for (let i = 0; i < 2400; i++) {
      const t = i / 60;
      if (i % 40 === 0) {
        Object.assign(a, { weapon: weapons[(i / 40) % weapons.length], ammo: 5, lives: 3, power: { id: powers[(i / 40) % powers.length], time: 3 } });
      }
      g.input('a', { dir: null, controller: 1, x: Math.sin(t), jump: true, jumps: i >> 5, aim: Math.cos(t), trigger: true, shots: i >> 4 });
      g.update(1 / 60);
      for (const b of g.machines!.bolts) seen.add(b.bomb ? 'Bombe' : 'Schuss');
      if (i % 3) continue;
      drawLevel(ctx, level, size, t, true);
      for (const m of g.machines!.list) drawMachine(ctx, m, size, t);
      drawBolts(ctx, g.machines!.bolts, size);
      drawBattle(ctx, g, t);
      drawFighters(ctx, g, t);
      for (const p of g.players) drawPower(ctx, p, size);
      drawLives(ctx, g);
    }
    expect([...seen].sort()).toEqual(['Bombe', 'Schuss']);

    const c = new Climb(level, size);
    const p = c.join('a')!;
    drawPlayer(ctx, p, size, 1);
    drawPlayer(ctx, { ...p, stunned: 1, ground: null }, size, 1);
    drawStar(ctx, 100, 100, 26, 1);
    drawScores(ctx, c);
    drawParticles(ctx, [{ x: 1, y: 1, vx: 5, vy: 5, life: 1, color: '#ffffff', size: 5 }]);
    const w = new Tanks(level, size);
    w.join('a');
    w.join('b');
    w.start();
    for (let i = 0; i < 900; i++) {
      for (const id of ['a', 'b']) w.input(id, { dir: null, controller: 1, x: 0, jump: false, jumps: i >> 6, aim: -0.5, trigger: i % 200 > 60 && i % 200 < 150, shots: 0 });
      w.update(1 / 60);
      drawTanks(ctx, w, i / 60);
      drawTurn(ctx, w);
    }
  }
  expect(depth()).toBe(0);
});
