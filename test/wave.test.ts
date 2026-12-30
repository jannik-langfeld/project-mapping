import { describe, expect, it } from 'vitest';
import { IDLE } from '../src/game/arena';
import { FOES, planWave, type FoeKind } from '../src/game/foes';
import { GOODS } from '../src/game/goods';
import { buildLevel, within } from '../src/game/level';
import { MOST_FOES, Wave, type Foe, type Guard } from '../src/game/wave';
import { createSurface, emptyMap, type RoomMap } from '../src/model';
import { readPhone } from '../src/net/protocol';

const box = (x: number, y: number, w: number, h: number) => ({ ...createSurface('quad', [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], []), role: 'solid' as const });
const ROOM: RoomMap = { ...emptyMap(), surfaces: [box(0.03, 0.3, 0.18, 0.04), box(0.03, 0.62, 0.18, 0.04), box(0.35, 0.65, 0.3, 0.12), box(0.75, 0.25, 0.2, 0.05), box(0.75, 0.6, 0.2, 0.4)] };
const dice = (seed = 7): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

interface Inside { foe(kind: FoeKind, at: object, on: number): Foe; strike(f: Foe, damage: number, by: Guard | null, push: number): void; hurtReactor(n: number): void }
const inside = (g: Wave): Inside => g as unknown as Inside;
/** Spiel mit `n` Leuten, das gerade in der ersten Bauzeit ist. */
function game(n = 1, rules: Partial<RoomMap['rules']> = {}, map = ROOM, size = 1): Wave {
  const g = new Wave(buildLevel({ ...map, rules: { ...map.rules, ...rules } }, 16 / 9, size), size, dice());
  for (let i = 0; i < n; i++) g.join(`p${i}`);
  g.start();
  run(g, 3.1);
  expect(g.open).toBe(true);
  return g;
}
const run = (g: Wave, seconds: number, each?: () => void): void => { for (let i = 0; i < seconds * 60; i++) { each?.(); g.update(1 / 60); } };
const fight = (g: Wave): void => { g.players.forEach((p) => g.ready(p.token)); run(g, 0.1); expect(g.stage).toBe('fight'); };
const empty = (g: Wave): void => { (g as unknown as { queue: unknown[] }).queue = []; };

describe('Welle', () => {
  it('stellt Wellen zusammen, die stärker werden, Neues sicher zeigen und mit dem Schwarmkern enden', () => {
    for (const players of [1, 4]) {
      const plans = Array.from({ length: 10 }, (_, i) => planWave(i + 1, 10, players, 2, dice(i + 3)));
      const worth = (i: number): number => plans[i].kinds.reduce((n, k) => n + FOES[k.kind].cost, 0);
      expect(worth(8)).toBeGreaterThan(worth(0) * 2);
      for (const kind of ['drone', 'gunner', 'bomber', 'brute'] as const) expect(plans[FOES[kind].from - 1].kinds.some((k) => k.kind === kind)).toBe(true);
      expect([plans[4].boss, plans[9].boss]).toEqual(['warden', 'core']);
      for (const p of plans) expect([...p.kinds].sort((a, b) => a.at - b.at)).toEqual(p.kinds);
    }
  });

  it('bringt jeden Läufer aus jedem Riss zum Reaktor, bei jeder Figurengröße und in jedem Raum', () => {
    for (const [map, size] of [[ROOM, 1], [ROOM, 0.6], [ROOM, 1.6], [emptyMap(), 1]] as const) {
      const g = game(1, { reactor: 2000 }, map, size);
      expect(g.rifts.length).toBeGreaterThan(0);
      fight(g);
      empty(g);
      g.players[0].power = { id: 'ghost', time: 999 };
      for (const r of g.rifts) g.foes.push(inside(g).foe('crawler', r, r.on));
      const waiting = new Set(g.foes);
      run(g, 45, () => {
        g.players[0].shield = 1;
        for (const f of waiting) if (Math.hypot(f.x - g.reactor.x, f.y - g.reactor.y) < 130 * size) waiting.delete(f);
      });
      expect(waiting.size).toBe(0);
      expect(g.reactor.hp).toBeLessThan(g.reactor.max);
    }
  });

  it('lässt Flieger nie durch Möbel fliegen und begrenzt den Schwarm', () => {
    const g = game(4, { reactor: 2000, threat: 3, waves: 20 });
    g.wave = 12;
    fight(g);
    (g as unknown as { queue: object[] }).queue = Array.from({ length: 80 }, (_, i) => ({ kind: i % 2 ? 'drone' : 'crawler', at: 0 }));
    let most = 0;
    run(g, 25, () => {
      g.players.forEach((p) => { p.shield = 1; });
      most = Math.max(most, g.foes.length);
      for (const f of g.foes) if (f.kind === 'drone' && f.rise <= 0) for (const s of g.level.solids) expect(within(s, f)).toBe(false);
    });
    expect(most).toBe(MOST_FOES);
  }, 20000);

  it('verkauft nur, was man bezahlen kann, und nur in der Bauzeit', () => {
    const g = game(1);
    const p = g.players[0];
    expect(g.buy('p0', 'arc')).toBe(false);
    p.money = 5000;
    expect([g.buy('p0', 'arc'), p.gun, p.money]).toEqual([true, 'arc', 4000]);
    expect(g.buy('p0', 'arc'), 'gibt es schon').toBe(false);
    expect(g.buy('p0', 'repair'), 'Reaktor ist voll').toBe(false);
    for (let i = 0; i < 5; i++) g.buy('p0', 'power');
    expect([p.boost, p.money]).toEqual([3, 4000 - 300 - 550 - 900]);
    fight(g);
    expect(g.buy('p0', 'armor')).toBe(false);
  });

  it('stellt Fallen mit dem Schießknopf auf, tauscht sie zum vollen Preis und erlaubt höchstens fünf', () => {
    const g = game(1, { build: 90 });
    const p = g.players[0];
    p.money = 1000;
    g.buy('p0', 'turret');
    g.buy('p0', 'mine');
    expect([p.carry, p.money]).toEqual(['mine', 940]);
    let shots = 0;
    g.input('p0', { ...IDLE, jumps: 0, shots });
    for (let i = 0; i < 7; i++) {
      p.money = 1000;
      g.buy('p0', 'mine');
      p.x = 200 + i * 100;
      run(g, 0.5);
      g.input('p0', { ...IDLE, jumps: 0, shots: ++shots });
    }
    expect([g.built.length, p.carry]).toEqual([5, null]);
    expect(g.offers(p).find((o) => o.id === 'mine')!.state).toBe('full');
  });

  it('blockt Treffer auf den Schild des Brechers, nicht aber von hinten', () => {
    const g = game(1);
    const f = inside(g).foe('brute', g.rifts[0], g.rifts[0].on);
    Object.assign(f, { rise: 0, dir: 1, hp: 1000 });
    inside(g).strike(f, 100, null, -1);
    expect(f.hp).toBeCloseTo(970);
    inside(g).strike(f, 100, null, 1);
    expect(f.hp).toBeCloseTo(870);
  });

  it('zahlt allen dasselbe, zählt aber den Abschuss für den Schützen', () => {
    const g = game(2);
    const [a, b] = g.players;
    const before = a.money;
    g.foes.push(inside(g).foe('gunner', g.rifts[0], g.rifts[0].on));
    inside(g).strike(g.foes[0], 9999, a, 0);
    expect(a.money).toBe(b.money);
    expect(a.money).toBeGreaterThan(before);
    expect([a.run.kills, b.run.kills, g.marks.get('p0')!.kills]).toEqual([1, 0, 1]);
  });

  it('lässt Mitspieler aufhelfen, holt alle mit Notstrom zurück und verliert ohne Energie', () => {
    const g = game(2, { build: 90 });
    const [a, b] = g.players;
    run(g, 2);
    a.shield = 0;
    b.x = a.x + 30;
    g.hurt(a, 999);
    expect([a.out, a.down > 0]).toEqual([true, true]);
    run(g, 2.5);
    expect([a.out, b.run.helps, g.marks.get('p1')!.helps]).toEqual([false, 1, 1]);
    const down = (): void => g.players.forEach((p) => { p.shield = 0; g.hurt(p, 999); });
    down();
    run(g, 3.6);
    expect([a.out, b.out, g.reactor.hp]).toEqual([false, false, g.reactor.max * 0.75]);
    g.reactor.hp = 50;
    down();
    run(g, 3.6);
    expect([g.phase, g.saved]).toEqual(['won', false]);
  });

  it('meldet Sieg und Niederlage genau einmal, mit der geschafften Welle', () => {
    for (const saved of [true, false]) {
      const g = game(2, { waves: 3 });
      const ends: unknown[] = [];
      const rush = (): void => {
        g.players.forEach((p) => { p.shield = 1; if (g.open && !p.ready) g.ready(p.token); });
        if (saved || g.wave < 3) for (const f of g.foes) inside(g).strike(f, 9999, g.players[0], 0);
        else if (g.stage === 'fight') inside(g).hurtReactor(50);
        ends.push(...g.events.splice(0).filter((e) => e.type === 'win').map((e) => e.player !== null));
      };
      for (let i = 0; i < 200 && g.phase === 'play'; i++) run(g, 1, rush);
      expect([g.phase, g.saved, ends]).toEqual(['won', saved, [saved]]);
      expect(g.marks.get('p1')!.wave).toBe(saved ? 3 : 2);
      run(g, 17);
      expect([g.phase, g.reactor.hp]).toEqual(['lobby', g.reactor.max]);
    }
  });

  it('endet auch, wenn niemand etwas tut', () => {
    const g = game(1);
    for (let i = 0; i < 900 && g.phase === 'play'; i++) run(g, 1);
    expect([g.phase, g.saved]).toEqual(['won', false]);
  }, 20000);

  it('gibt nach einem Verbindungsabbruch Waffe und Schrott zurück', () => {
    const g = game(2);
    Object.assign(g.players[1], { gun: 'lance', money: 777, boost: 2 });
    g.leave('p1');
    expect(g.join('p1')).toMatchObject({ gun: 'lance', money: 777, boost: 2 });
  });

  it('übersteht umgebaute Möbel mitten in der Welle', () => {
    const g = game(2, { build: 10 });
    fight(g);
    run(g, 8);
    g.setLevel(buildLevel({ ...ROOM, surfaces: ROOM.surfaces.slice(2) }, 16 / 9, 0.8), 0.8);
    run(g, 10);
    for (const f of g.foes) expect(Number.isFinite(f.x + f.y)).toBe(true);
  });

  it('nimmt vom Handy nur bekannte Waren an', () => {
    for (const { id } of GOODS) expect(readPhone(JSON.stringify({ t: 'buy', id, price: 0 }))).toEqual({ t: 'buy', id });
    for (const id of ['blaster', 'toString', 7, null]) expect(readPhone(JSON.stringify({ t: 'buy', id }))).toBeNull();
    expect(readPhone('{"t":"ready"}')).toEqual({ t: 'ready' });
  });
});
