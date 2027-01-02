import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Bash, type BlowKind } from '../src/game/bash';
import { drawArena, drawBash } from '../src/game/bash-draw';
import { BashHud } from '../src/game/bash-hud';
import { Brawl, WEAPONS, type WeaponId } from '../src/game/brawl';
import { ELEMENT_TYPES } from '../src/game/catalog';
import { drawBattle, drawFighters, drawLevel, drawParticles, drawPlayer, drawStar, drawTanks } from '../src/game/draw';
import { Climb } from '../src/game/climb';
import { drawBolts, drawMachine, drawPower } from '../src/game/gear';
import { buildLevel, snap } from '../src/game/level';
import { POWERS } from '../src/game/machines';
import { defaultPanels } from '../src/game/hud';
import { Screens } from '../src/game/screens';
import { SKINS } from '../src/game/skins';
import { Stats } from '../src/game/stats';
import { Tanks } from '../src/game/tanks';
import { FOES, type FoeKind } from '../src/game/foes';
import { GUNS, TRAPS, type GunId, type TrapId } from '../src/game/goods';
import { Wave, type Foe, type Guard } from '../src/game/wave';
import { drawWave } from '../src/game/wave-draw';
import { waveTitles, WaveHud } from '../src/game/wave-hud';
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
    getTransform: () => ({ a: 1, b: 0 }),
    measureText: (words: string) => ({ width: words.length * 10 }),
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

let painted = 0;
beforeAll(() => {
  vi.stubGlobal('document', {
    fonts: { check: () => true, load: async () => [] },
    // Jede neue Breite heißt: Ein vorgezeichnetes Bild entsteht neu.
    createElement: () => ({ height: 0, getContext: () => strict().ctx, set width(_: number) { painted++; } }),
  });
  vi.stubGlobal('Path2D', class {
    moveTo(...a: number[]): void { numbers(a); }
    lineTo(...a: number[]): void { numbers(a); }
    rect(...a: number[]): void { numbers(a); }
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
    }
    expect([...seen].sort()).toEqual(['Bombe', 'Schuss']);

    const c = new Climb(level, size);
    const p = c.join('a')!;
    for (const { id } of SKINS) {
      p.skin = id;
      drawPlayer(ctx, p, size, 1);
      drawPlayer(ctx, { ...p, stunned: 1, ground: null, vy: -500 }, size, 1);
    }
    drawStar(ctx, 100, 100, 26, 1);
    drawParticles(ctx, [{ x: 1, y: 1, vx: 5, vy: 5, life: 1, color: '#ffffff', size: 5 }]);
    const w = new Tanks(level, size);
    w.join('a');
    w.join('b');
    w.start();
    for (let i = 0; i < 900; i++) {
      for (const id of ['a', 'b']) w.input(id, { dir: null, controller: 1, x: 0, jump: false, jumps: i >> 6, aim: -0.5, trigger: i % 200 > 60 && i % 200 < 150, shots: 0 });
      w.update(1 / 60);
      drawTanks(ctx, w, i / 60);
    }
  }
  expect(depth()).toBe(0);
});

it('zeichnet Lobby, Punkte, Countdown, Pause und Sieger, im Spiel aber nur bei Änderungen neu', () => {
  const { ctx, depth } = strict();
  const panels = defaultPanels();
  const stats = new Stats({ getItem: () => null, setItem: () => undefined });
  stats.add('Maximiliane 2', 'climb', { won: true, rivals: 1, contest: true, style: 1, marks: { stars: 5, pace: 2.345 } });
  const board = stats.board();
  const level = buildLevel(room, A, 1);
  for (const Kind of [Brawl, Climb, Tanks] as const) {
    const g = new Kind(level, 1);
    const screens = new Screens();
    let t = 0;
    const show = (seconds: number, move = false): void => {
      for (let i = 0; i < seconds * 60; i++) {
        if (move) g.update(1 / 60);
        screens.lobby(ctx, g, panels, { url: 'https://beispiel.de/#spiel=abcd', ready: t > 0.5, error: '' }, t, t > 0.7);
        screens.over(ctx, g, panels, (t += 1 / 60), t > 0.7 ? board : undefined);
      }
    };
    g.join('a')!.name = 'Maximiliane 2';
    g.join('b');
    show(1);
    g.start();
    show(4, true);
    expect(g.phase).toBe('play');
    painted = 0;
    show(3);
    expect(painted, 'nichts ändert sich, also entsteht nichts neu').toBe(0);
    g.pause(true);
    show(1);
    g.pause(false);
    (g as unknown as { win(p: unknown): void }).win(g.players[0]);
    painted = 0;
    show(2);
    expect(painted).toBeLessThanOrEqual(1);
  }
  expect(depth()).toBe(0);
});

it('zeichnet jede Lage in „Welle“ und malt im Kampf nichts Großes neu', () => {
  const { ctx, depth } = strict();
  const panels = defaultPanels();
  const level = buildLevel({ ...room, rules: { ...room.rules, build: 10 } }, A, 1);
  const g = new Wave(level, 1);
  const hud = new WaveHud();
  const [a, b] = ['a', 'b'].map((id) => g.join(id)!);
  let t = 0;
  const show = (seconds: number): void => {
    for (let i = 0; i < seconds * 30; i++) {
      g.update(1 / 30);
      drawWave(ctx, g, (t += 1 / 30));
      hud.draw(ctx, g, panels, t, g.players[0]);
    }
  };
  show(1);
  g.start();
  show(4);
  expect(g.open).toBe(true);
  for (const kind of Object.keys(TRAPS) as TrapId[]) g.built.push({ kind, x: 300, y: 900, on: 0, hp: 20, owner: a, wait: 0.25, aim: 2, flash: 0.1 });
  a.carry = 'turret';
  show(0.5);
  g.ready('a');
  g.ready('b');
  show(1);
  expect(g.stage).toBe('fight');
  const make = (g as unknown as { foe(kind: FoeKind, at: object, on: number): Foe }).foe.bind(g);
  for (const kind of Object.keys(FOES) as FoeKind[]) for (const rise of [0, 0.4]) g.foes.push({ ...make(kind, { x: 900, y: 700 }, 0), rise });
  g.foes.at(-1)!.act = { id: 'beam', left: 0.6, aim: { x: 100, y: 900 } };
  g.hearts.push({ x: 500, y: 300, life: 2 });
  for (const gun of Object.keys(GUNS) as GunId[]) {
    Object.assign(a, { gun, carry: null, cooldown: 0, out: false, hp: 90 });
    g.input('a', { dir: { x: 1, y: 0 }, controller: 2, x: 0, jump: false, jumps: 0, aim: 0, trigger: true, shots: 0 });
    show(0.4);
  }
  Object.assign(b, { out: true, down: 9, help: 0.4 });
  show(0.3);
  painted = 0;
  g.foes.length = 1;
  const { remaining } = g;
  for (let i = 0; i < 60; i++) hud.draw(ctx, g, panels, (t += 1 / 60), null);
  expect(g.remaining).toBe(remaining);
  expect(painted, 'höchstens Reaktor und Boss je einmal').toBeLessThanOrEqual(2);
  for (const saved of [true, false]) {
    Object.assign(g, { phase: 'won', saved });
    for (let i = 0; i < 5; i++) hud.draw(ctx, g, panels, (t += 0.3), null);
  }
  Object.assign(a.run, { kills: 5 });
  Object.assign(b.run, { helps: 1 });
  expect(new Set(waveTitles(g.players as Guard[]).values()).size).toBe(2);
  expect(depth()).toBe(0);
});

it('zeichnet jede Lage in „Abrissparty“ und malt im Kampf höchstens die getroffene Tafel neu', () => {
  const { ctx, depth } = strict();
  const panels = defaultPanels();
  for (const size of [0.6, 1.5]) {
    const g = new Bash(buildLevel(room, A, size), size);
    const hud = new BashHud();
    const [a, b] = ['a', 'b'].map((id) => g.join(id)!);
    let t = 0;
    const show = (seconds: number): void => {
      for (let i = 0; i < seconds * 30; i++) {
        g.update(1 / 30);
        drawLevel(ctx, g.scene, size, (t += 1 / 30));
        drawArena(ctx, g, t);
        drawBash(ctx, g, t);
        hud.draw(ctx, g, panels, t, false);
      }
    };
    show(1);
    g.start();
    show(3.2);
    expect(g.phase).toBe('play');
    painted = 0;
    show(0.5);
    expect(painted).toBe(0);
    g.surge = 1;
    const drop = { vx: 200, vy: -100, on: false, fuse: 2, age: 0 };
    g.drops.push(...(['bomb', 'hammer', 'cool'] as const).map((kind, i) => ({ ...drop, kind, x: 500 + i * 200, y: 300, by: i ? null : a })));
    (['ring', 'beam', 'crack'] as const).forEach((kind) => g.traces.push({ kind, x: 300, y: 300, nx: 1, ny: 0, age: 0, life: 0.6, big: 200, color: 1 }));
    for (const [i, f] of g.whole.filter((q) => q.helper).entries()) g.cracks.set(f, { hp: 3 - (i % 3), gone: i % 2, flash: 0.2 });
    for (const kind of ['jab', 'finish', 'up', 'sweep', 'ram', 'stomp'] as BlowKind[]) {
      Object.assign(a, { out: false, heat: 170, hammer: 2, dash: 1, blow: { kind, age: 0, dir: -1, hit: new Set() }, rope: { x: 500, y: 200, time: 0.2, pull: false, foe: null, land: 0 } });
      Object.assign(b, { out: false, fly: 0.3, spin: 2, flash: 0.1, shield: 0.3, trail: [{ x: 1, y: 2 }, { x: 30, y: 40 }] });
      show(0.2);
    }
    b.disc = { x: 500, y: 200, time: 2 };
    show(0.2);
    for (const by of [a, null]) {
      g.news = { by, who: b, far: 12.3, age: 0.1, n: by ? 1 : 2 };
      show(0.1);
    }
    Object.assign(b, { lives: 1, out: false, disc: null, shield: 0, x: 500, y: 1100, hitBy: { player: a, time: 3 } });
    show(5);
    expect(g.phase).toBe('won');
  }
  expect(depth()).toBe(0);
});
