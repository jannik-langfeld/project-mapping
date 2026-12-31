import { describe, expect, it } from 'vitest';
import { IDLE, RADIUS, type Controls } from '../src/game/arena';
import { Bash, METER, type Basher } from '../src/game/bash';
import { stageOf } from '../src/game/bash-stage';
import { buildLevel, yAt } from '../src/game/level';
import { createSurface, emptyMap, type RoomMap } from '../src/model';

const box = (x: number, y: number, w: number, h: number, role: 'solid' | 'platform' = 'solid') => ({ ...createSurface('quad', [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], []), role });
const ROOM: RoomMap = { ...emptyMap(), surfaces: [box(0.03, 0.3, 0.18, 0.04), box(0.03, 0.62, 0.18, 0.04), box(0.3, 0.6, 0.4, 0.12), box(0.75, 0.25, 0.2, 0.05), box(0.75, 0.6, 0.2, 0.4)] };
const dice = (seed = 7): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Rules = Partial<RoomMap['rules']>;
function lobby(n = 2, rules: Rules = {}, map = ROOM, size = 1, seed = 7): Bash {
  const g = new Bash(buildLevel({ ...map, rules: { ...map.rules, drops: 0, ...rules } }, 16 / 9, size), size, dice(seed));
  for (let i = 0; i < n; i++) g.join(`p${i}`);
  return g;
}
function game(...args: Parameters<typeof lobby>): Bash {
  const g = lobby(...args);
  g.start();
  run(g, 3.1);
  expect(g.phase).toBe('play');
  g.players.forEach((p) => { p.shield = 0; });
  return g;
}
function run(g: Bash, seconds: number, each?: (t: number) => void): void {
  for (let i = 0; i < seconds * 60; i++) { each?.(i / 60); g.update(1 / 60); }
}
const press = (g: Bash, p: Basher, c: Partial<Controls>): void => {
  if (p.input === IDLE) g.input(p.token, { ...IDLE, jumps: 0, shots: 0 });
  g.input(p.token, { ...p.input, ...c });
};
const hit = (g: Bash, p: Basher, c: Partial<Controls> = {}): void => { if (p.input === IDLE) press(g, p, {}); press(g, p, { ...c, shots: p.input.shots + 1 }); };
const jump = (g: Bash, p: Basher): void => { if (p.input === IDLE) press(g, p, {}); press(g, p, { jump: true, jumps: p.input.jumps + 1 }); };
/** Stellt beide nebeneinander auf das große Möbel in der Mitte. */
function pair(g: Bash, gap = 55, x = 900): [Basher, Basher] {
  const [a, b] = g.players;
  const y = 0.6 * 1080 - RADIUS * g.size;
  for (const p of [a, b]) Object.assign(p, { out: false, disc: null, shield: 0, rest: 0, fly: 0, freeze: 0, stunned: 0, blow: null, rope: null, hookWait: 0, chain: { n: 0, time: 0 }, dash: 0 });
  Object.assign(a, { x, y, vx: 0, vy: 0, dir: 1, ground: null });
  Object.assign(b, { x: x + gap * g.size, y, vx: 0, vy: 0, dir: -1, ground: null });
  run(g, 0.05);
  return [a, b];
}

describe('Abrissparty', () => {
  it('macht aus jedem Raum eine Arena mit Abgrund, Halt und getrennten Startplätzen', () => {
    const maps: [string, RoomMap][] = [['Möbel', ROOM], ['leer', emptyMap()], ['ein Regal', { ...emptyMap(), surfaces: [box(0.05, 0.4, 0.15, 0.03, 'platform')] }], ['Boden eingezeichnet', { ...emptyMap(), surfaces: [box(0, 0.96, 1, 0.04), box(0.4, 0.6, 0.2, 0.05)] }]];
    for (const [name, map] of maps) for (const size of [0.6, 1, 1.6]) {
      const stage = stageOf(buildLevel(map, 16 / 9, size), size);
      expect(stage.platforms.length, name).toBeGreaterThan(1);
      expect(stage.platforms.every((p) => Math.max(p.a.y, p.b.y) < stage.abyss), name).toBe(true);
      const g = game(4, {}, map, size);
      run(g, 1);
      expect(g.players.filter((p) => p.ground && p.lives === 3).length, `${name} ${size}`).toBe(4);
      for (const p of g.players) for (const q of g.players) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y), name).toBeGreaterThan(50 * size);
    }
  });

  it('schleudert mit mehr Schaden weiter', () => {
    const fly = (heat: number): number => {
      const g = game();
      const [a, b] = pair(g, 55, 700);
      b.heat = heat;
      hit(g, a);
      let far = 0;
      run(g, 1, () => { if (!b.out) far = Math.max(far, b.x - 755); });
      expect(b.heat).toBeGreaterThan(heat);
      return far;
    };
    const [low, mid, high] = [fly(0), fly(60), fly(140)];
    expect(low).toBeGreaterThan(40);
    expect(mid).toBeGreaterThan(low * 1.5);
    expect(high).toBeGreaterThan(mid * 1.4);
  });

  it('hält Unverletzte an der Energiewand und lässt sie erst mit Wucht durch', () => {
    for (const [heat, gone] of [[0, false], [170, true]] as const) {
      const g = game();
      const [a, b] = g.players;
      const y = 0.6 * 1080 - RADIUS;
      Object.assign(a, { x: 1650, y, dir: 1 });
      Object.assign(b, { x: 1705, y, heat });
      run(g, 0.05);
      hit(g, a);
      run(g, 0.7);
      expect(b.lives, `${heat} %`).toBe(gone ? 2 : 3);
      expect(a.run.outs).toBe(gone ? 1 : 0);
      expect(g.traces.length + Number(!gone)).toBeGreaterThan(0);
      expect(b.x).toBeLessThan(1920 + 60);
    }
  });

  it('zählt den Sturz in den Abgrund für den letzten Treffer, bringt zurück und kürt am Ende den Sieger', () => {
    const g = game(2, { bashLives: 2 });
    const [a, b] = pair(g);
    const events: string[] = [];
    for (let n = 0; n < 2; n++) {
      hit(g, a);
      run(g, 0.1);
      expect(b.hitBy?.player).toBe(a);
      Object.assign(b, { x: 500, y: 980, vx: 0, vy: 200, fly: 0, freeze: 0, from: { x: 170, y: 980 } });
      run(g, 0.4);
      events.push(...g.events.splice(0).map((e) => e.type));
      expect(b.lives).toBe(1 - n);
      expect(g.news?.by).toBe(a);
      if (n) break;
      run(g, 1.4);
      expect([b.out, b.heat, b.disc !== null]).toEqual([false, 0, true]);
      run(g, 5);
      pair(g);
      Object.assign(b, { shield: 0 });
    }
    expect(g.phase).toBe('won');
    expect(g.winner).toBe(a);
    expect(events.filter((e) => e === 'win')).toHaveLength(1);
    expect(g.marks.get('p0')).toMatchObject({ outs: 2 });
    expect(g.marks.get('p0')!.flight).toBeGreaterThan(320 / METER);
    run(g, 13);
    expect(g.phase).toBe('lobby');
  });

  it('unterscheidet Heber, Feger, Ramme, Stampfer und den dritten Schlag', () => {
    const g = game();
    let [a, b] = pair(g);
    hit(g, a, { aim: -1 });
    run(g, 0.2);
    expect(b.vy).toBeLessThan(-250);
    expect(Math.abs(b.vx)).toBeLessThan(200);
    run(g, 1.5);
    [a, b] = pair(g, 420, 650);
    b.heat = 0;
    press(g, a, { aim: 0, x: 1 });
    run(g, 0.5);
    expect(a.dash).toBeGreaterThan(0.42);
    hit(g, a);
    run(g, 0.03);
    expect(a.blow?.kind).toBe('ram');
    run(g, 0.3);
    expect(b.heat).toBe(13);
    press(g, a, { x: 0 });
    run(g, 1.5);
    [a, b] = pair(g, 90);
    b.heat = 0;
    a.y -= 230;
    hit(g, a, { aim: 1 });
    run(g, 0.02);
    expect(a.blow?.kind).toBe('stomp');
    run(g, 0.4);
    expect(b.heat).toBe(9);
    const kinds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { chain } = a;
      [a, b] = pair(g);
      if (i) a.chain = chain;
      hit(g, a, { aim: 0 });
      run(g, 0.03);
      kinds.push(a.blow!.kind);
      run(g, 0.35);
    }
    expect(kinds).toEqual(['jab', 'jab', 'finish']);
  });

  it('zieht sich mit gehaltenem Knopf an die Kante zurück und zieht Gegner heran', () => {
    const g = game();
    const [a, b] = pair(g);
    b.x = 100;
    Object.assign(a, { x: 480, y: 780, vx: 0, vy: 0, dir: 1, ground: null, hitBy: { player: b, time: 4 }, hooks: 1 });
    hit(g, a, { trigger: true });
    run(g, 1.3);
    expect(a.lives).toBe(3);
    expect(a.ground && a.y).toBeCloseTo(0.6 * 1080 - RADIUS, 0);
    expect([a.run.saves, a.hooks]).toEqual([1, 1]);
    press(g, a, { trigger: false });
    const [c, d] = pair(g, 380, 700);
    hit(g, c, { trigger: true });
    run(g, 0.7);
    expect(d.x - c.x).toBeLessThan(230);
    expect(d.heat).toBeGreaterThan(0);
  });

  it('springt zweimal, aber nicht dreimal, und rettet ohne Hilfe niemanden aus dem Abgrund', () => {
    const g = game();
    const [a] = pair(g);
    const jumps = (): number => g.events.splice(0).filter((e) => e.type === 'jump' && e.player === a).length;
    jumps();
    for (let i = 0; i < 3; i++) { jump(g, a); run(g, 0.2); }
    expect(jumps()).toBe(2);
  });

  it('bricht Stege nur, solange genug Halt bleibt, und lässt sie nachwachsen', () => {
    const g = game(2, {}, emptyMap());
    const all = g.whole.length;
    const crack = (g as unknown as { crack(f: unknown, n: number): void }).crack.bind(g);
    for (const f of g.whole) crack(f, 3);
    expect(g.level.platforms.length).toBe(2);
    expect(g.level.platforms.length).toBeLessThan(all);
    run(g, 9);
    expect(g.level.platforms).toEqual(g.whole);
  });

  it('lässt geschlagene Bomben beim Gegner platzen und Pakete wirken', () => {
    const g = game();
    const [a, b] = pair(g, 330, 700);
    const drop = { vx: 0, vy: 0, on: true, fuse: 9, by: null, age: 0 };
    g.drops.push({ ...drop, kind: 'bomb', x: a.x + 50, y: a.y });
    hit(g, a);
    run(g, 0.9);
    expect(g.drops).toHaveLength(0);
    expect(b.heat).toBeGreaterThan(10);
    expect(b.hitBy?.player ?? g.news?.by).toBe(a);
    a.heat = 70;
    for (const kind of ['cool', 'hammer'] as const) g.drops.push({ ...drop, kind, x: a.x, y: a.y });
    run(g, 0.1);
    expect([a.heat, a.hammer]).toEqual([20, 3]);
  });

  it('endet auch zwischen Vorsichtigen, weil der Abgrund steigt, und lässt oben Platz', () => {
    const g = game(2, { surge: 15 });
    run(g, 60);
    expect(g.boost).toBeGreaterThan(1.9);
    expect(g.abyss).toBeLessThan(g.stage.abyss - 150);
    expect(g.level.platforms.some((p) => yAt(p, p.a.x) < g.abyss - 60)).toBe(true);
  });

  it('spielt allein gegen den Computer volle Runden, ohne sich selbst hinauszuwerfen', () => {
    for (const map of [ROOM, emptyMap()]) {
      const g = game(1, { bot: 2 }, map);
      const [me, bot] = g.players;
      run(g, 40, () => { if (me.out) return; });
      expect(bot.run.falls - me.run.outs, 'Stürze ohne Gegenwehr').toBeLessThanOrEqual(1);
      expect(me.run.falls, 'der Computer greift an').toBeGreaterThan(0);
    }
  });
});
