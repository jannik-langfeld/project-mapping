import { describe, expect, it } from 'vitest';
import { IDLE, MAX_PLAYERS, RADIUS, type Arena, type Player } from '../src/game/arena';
import { aimDirection, BOT, Brawl, crossing, HEALTH, LIVES, type WeaponId } from '../src/game/brawl';
import { Climb, STARS_TO_WIN } from '../src/game/climb';
import { buildLevel, JUMP_HEIGHT, JUMP_REACH, topEdges, type Level } from '../src/game/level';
import { createSurface, type Role, type Surface } from '../src/model';
import { readPhone } from '../src/net/protocol';

const box = (x: number, y: number, w: number, h: number, role: Role = 'platform'): Surface => ({
  ...createSurface('quad', [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], []),
  role,
});
const press = <P extends Player>(g: Arena<P>, x: number, jump: boolean, jumps: number): void => g.input('a', { ...IDLE, x, jump, jumps, shots: 0 });
const run = <P extends Player>(g: Arena<P>, seconds: number): void => { for (let i = 0; i < seconds * 60; i++) g.update(1 / 60); };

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
      press(g, 0, true, 0);
      press(g, 0, true, 1);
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
    press(g, 1, false, 0);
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

describe('Möbelkrieg', () => {
  const duel = (surfaces: Surface[] = []): { g: Brawl; shoot: (aim?: number) => void } => {
    const g = new Brawl(buildLevel(surfaces, 16 / 9, 1), 1, () => 0.5);
    g.join('a');
    g.join('b');
    g.start();
    run(g, 3.05);
    let shots = 0;
    g.input('a', { ...IDLE, shots });
    Object.assign(g.players[0], { x: 600, y: 1040, shield: 0, cooldown: 0 });
    Object.assign(g.players[1], { x: 1000, y: 1040, shield: 0 });
    g.crates = [];
    return {
      g,
      shoot: (aim = 0) => {
        Object.assign(g.players[0], { cooldown: 0, dir: 1 });
        g.input('a', { ...IDLE, shots: ++shots, aim });
        g.update(1 / 120);
      },
    };
  };

  it('findet Schnittpunkte mit Kanten', () => {
    const line = { a: { x: 0, y: 10 }, b: { x: 100, y: 10 } };
    expect(crossing({ x: 50, y: 0 }, { x: 50, y: 20 }, line)).toBeCloseTo(0.5);
    expect(crossing({ x: 150, y: 0 }, { x: 150, y: 20 }, line)).toBeNull();
  });

  it('trifft mit jeder Waffe', () => {
    const weapons: WeaponId[] = ['blaster', 'bazooka', 'laser', 'confetti', 'hook', 'grenade'];
    for (const weapon of weapons) {
      const { g, shoot } = duel();
      Object.assign(g.players[0], { weapon, ammo: 3 });
      shoot();
      let low = g.players[1].hp;
      for (let i = 0; i < 120; i++) { g.update(1 / 60); low = Math.min(low, g.players[1].hp); }
      expect(low, weapon).toBeLessThan(HEALTH);
    }
  });

  it('gibt hinter Möbelkanten Deckung', () => {
    const { g, shoot } = duel([box(0.4, 0.8, 0.2, 0.05)]);
    Object.assign(g.players[0], { x: 960, y: 700, weapon: 'laser', ammo: 3 });
    g.players[1].x = 960;
    shoot(1);
    expect(g.players[1].hp).toBe(HEALTH);
  });

  it('zieht am Enterhaken auf ein hohes Regal', () => {
    const { g, shoot } = duel([box(0.2, 0.45, 0.3, 0.05)]);
    Object.assign(g.players[0], { weapon: 'hook', ammo: 3 });
    g.players[1].x = 1800;
    shoot(-1);
    run(g, 1.5);
    expect(g.players[0].y).toBeCloseTo(0.45 * 1080 - RADIUS, 0);
  });

  it('zielt mit dem Joystick stufenlos hoch und runter und schießt gehalten weiter', () => {
    const { g } = duel();
    const p = g.players[0];
    p.dir = -1;
    p.input = { ...IDLE, aim: -0.5 };
    expect(aimDirection(p).x).toBeCloseTo(-Math.SQRT1_2);
    expect(aimDirection(p).y).toBeCloseTo(-Math.SQRT1_2);
    g.events = [];
    g.input('a', { ...IDLE, aim: -1, trigger: true });
    run(g, 1);
    expect(g.events.filter((e) => e.type === 'shot').length).toBeGreaterThanOrEqual(3);
  });

  it('kostet Leben und endet mit dem letzten Überlebenden', () => {
    const { g } = duel();
    const b = g.players[1];
    for (let i = 0; i < LIVES; i++) {
      b.shield = 0;
      g.hurt(b, 500, 0, 0);
      expect(b.lives).toBe(LIVES - 1 - i);
      run(g, 1.8);
    }
    expect(g.phase).toBe('won');
    expect(g.winner!.token).toBe('a');
    run(g, 7);
    expect(g.phase).toBe('lobby');
    expect(b).toMatchObject({ lives: LIVES, out: false, hp: HEALTH });
  });

  it('stellt allein einen Computergegner, der auch schießt, und räumt ihn wieder weg', () => {
    const g = new Brawl(buildLevel([box(0.3, 0.7, 0.3, 0.1)], 16 / 9, 1), 1);
    g.join('a');
    g.start();
    run(g, 20);
    expect(g.players.map((p) => p.token)).toEqual(['a', BOT]);
    expect(g.events.some((e) => e.type === 'shot' && e.player.token === BOT)).toBe(true);
    g.leave('a');
    expect(g.players).toHaveLength(0);
    expect(g.phase).toBe('lobby');
  });

  it('lässt Nachzügler bis zur nächsten Runde warten', () => {
    const { g } = duel();
    const late = g.join('c')!;
    run(g, 3);
    expect(late.out).toBe(true);
    expect(g.phase).toBe('play');
  });
});

describe('Nachrichten vom Handy', () => {
  it('begrenzt Werte und verwirft Unsinn', () => {
    expect(readPhone('{"t":"in","n":3,"x":99,"j":1,"c":2,"a":-9,"s":1,"r":8}')).toEqual({ t: 'in', n: 3, x: 1, j: 1, c: 2, a: -1, s: 1, f: 0, r: 8 });
    for (const bad of ['', 'null', '[]', '{"t":"böse"}', '{']) expect(readPhone(bad)).toBeNull();
  });
});
