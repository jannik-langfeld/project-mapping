import { describe, expect, it } from 'vitest';
import { BOT, IDLE, MAX_PLAYERS, RADIUS, type Arena, type Player } from '../src/game/arena';
import { aimDirection, Brawl, lookDirection, type WeaponId } from '../src/game/brawl';
import { Climb } from '../src/game/climb';
import { buildLevel, crossing, JUMP_HEIGHT, JUMP_REACH, topEdges, type Level } from '../src/game/level';
import { scoreOf, Stats } from '../src/game/stats';
import { Tanks, type Tank } from '../src/game/tanks';
import { createSurface, emptyMap, type Role, type RoomMap, type Surface } from '../src/model';
import { leanOf, Lift } from '../src/net/pads';
import { readPhone } from '../src/net/protocol';

import { defaultRules } from '../src/game/rules';

const { lives: LIVES, health: HEALTH, tankLives: TANK_LIVES, turn: TURN_TIME, stars: STARS_TO_WIN } = defaultRules();
const box = (x: number, y: number, w: number, h: number, role: Role = 'solid'): Surface => ({
  ...createSurface('quad', [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], []),
  role,
});
/** Raum nur aus Flächen, mit selbst ergänzten Stufen. */
const room = (surfaces: Surface[], change: Partial<RoomMap> = {}): RoomMap => ({ ...emptyMap(), surfaces, ...change });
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
      const level = buildLevel(room([box(0.05, 0.15, 0.2, 0.05), box(0.7, 0.3, 0.2, 0.4), box(0.45, 0.6, 0.1, 0.05)]), 16 / 9, size);
      expect(level.platforms.some((p) => p.helper)).toBe(true);
      expect(allReachable(level, size)).toBe(true);
    }
  });

  it('kommt mit einem leeren Raum zurecht', () => {
    expect(buildLevel(room([]), 16 / 9, 1).platforms).toHaveLength(1);
  });
});

describe('Regalklettern', () => {
  it('springt wirklich so hoch, wie das Level annimmt', () => {
    for (const size of [0.5, 1, 2]) {
      const g = new Climb(buildLevel(room([]), 16 / 9, size), size);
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
    const g = new Climb(buildLevel(room([box(0.4, 0.7, 0.2, 0.05)]), 16 / 9, 1), 1);
    const p = g.join('a')!;
    Object.assign(p, { x: 960, y: 500, vy: 0 });
    run(g, 1);
    expect(p.y).toBeCloseTo(0.7 * 1080 - RADIUS);
    press(g, 1, false, 0);
    run(g, 2);
    expect(p.y).toBeCloseTo(1080 - 14 - RADIUS);
  });

  it('lässt höchstens vier mitspielen und gibt freie Plätze wieder her', () => {
    const g = new Climb(buildLevel(room([]), 1.78, 1), 1);
    for (let i = 0; i < MAX_PLAYERS; i++) expect(g.join(`p${i}`)).not.toBeNull();
    expect(g.join('zu viel')).toBeNull();
    g.leave('p1');
    expect(g.join('neu')!.style).toBe(1);
  });

  it('endet mit einem Sieg und kehrt in die Lobby zurück', () => {
    const g = new Climb(buildLevel(room([box(0.1, 0.8, 0.8, 0.05)]), 16 / 9, 1), 1);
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
    const g = new Climb(buildLevel(room([box(0.1, 0.2, 0.1, 0.1, 'portal'), box(0.8, 0.2, 0.1, 0.1, 'portal'), box(0, 0.9, 0.6, 0.2, 'lava')]), 16 / 9, 1), 1);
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
    const g = new Brawl(buildLevel(room(surfaces), 16 / 9, 1), 1, () => 0.5);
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
        // Erst zielen, dann schießen: Die Waffe gleitet zum Ziel.
        g.input('a', { ...IDLE, shots, aim });
        g.players[0].dir = 1;
        run(g, 0.3);
        g.players[0].cooldown = 0;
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
    const { g, shoot } = duel([box(0.2, 0.45, 0.3, 0.05, 'platform')]);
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

  it('zielt mit dem zweiten Joystick frei, auch entgegen der Laufrichtung', () => {
    const { g } = duel();
    const p = g.players[0];
    p.x = 960;
    g.input('a', { ...IDLE, x: 1, dir: { x: -0.6, y: -0.8 }, controller: 2 });
    run(g, 0.4);
    expect(p.x).toBeGreaterThan(1000);
    expect(p.dir).toBe(-1);
    expect(lookDirection(p).x).toBeCloseTo(-0.6, 2);
    expect(lookDirection(p).y).toBeCloseTo(-0.8, 2);
  });

  it('gleitet mit jedem Controller zum Ziel, statt zu springen', () => {
    for (const controller of [1, 2] as const) {
      const { g } = duel();
      const p = g.players[0];
      g.input('a', { ...IDLE, aim: -1, controller });
      g.update(1 / 60);
      expect(p.look).toBeLessThan(-0.3);
      expect(p.look).toBeGreaterThan(-1.2);
      run(g, 0.4);
      expect(p.look).toBeCloseTo(-Math.PI / 2, 1);
    }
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
    const g = new Brawl(buildLevel(room([box(0.3, 0.7, 0.3, 0.1)]), 16 / 9, 1), 1);
    g.join('a');
    g.start();
    run(g, 20);
    expect(g.players.map((p) => p.token)).toEqual(['a', BOT]);
    expect(g.events.some((e) => e.type === 'shot' && e.player?.token === BOT)).toBe(true);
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

describe('Panzerschlacht', () => {
  const battle = (n = 2, surfaces: Surface[] = []): Tanks => {
    const g = new Tanks(buildLevel(room(surfaces), 16 / 9, 1), 1);
    for (const t of ['a', 'b', 'c', 'd'].slice(0, n)) g.join(t);
    g.start();
    run(g, 3.05);
    g.wind = 0;
    return g;
  };
  const shoot = (g: Tanks, p: Tank, seconds: number): void => {
    g.input(p.token, { ...IDLE, trigger: true, shots: 1 });
    run(g, seconds);
    g.input(p.token, { ...IDLE, shots: 1 });
    g.update(1 / 120);
  };

  it('lässt nur den fahren, zielen und schießen, der dran ist', () => {
    const g = battle();
    const [a, b] = g.players;
    expect(g.active).toBe(a);
    const before = { x: b.x, angle: b.angle };
    g.input('b', { ...IDLE, x: 1, aim: -1, trigger: true });
    run(g, 1);
    expect({ x: b.x, angle: b.angle }).toEqual(before);
    expect(b.charge).toBeNull();
    const x = a.x;
    g.input('a', { ...IDLE, x: 1, aim: -1 });
    run(g, 10);
    expect(Math.abs(a.x - x)).toBeGreaterThan(100);
    expect(Math.abs(a.x - x)).toBeLessThan(450);
    expect(a.angle).toBeGreaterThan(1.5);
  });

  it('schießt weiter, je länger man hält, und gibt danach ab', () => {
    const reach = [0.4, 0.9].map((s) => {
      const g = battle();
      const [a, b] = g.players;
      Object.assign(a, { x: 100, y: 1040, dir: 1, angle: 0.8 });
      Object.assign(b, { x: 1900 });
      shoot(g, a, s);
      let end = 0;
      for (let i = 0; i < 600 && g.shells.length; i++) { end = g.shells[0].x; g.update(1 / 60); }
      run(g, 1.5);
      expect(g.active).toBe(b);
      return end;
    });
    expect(reach[1]).toBeGreaterThan(reach[0] + 200);
  });

  it('wertet einen kurzen Tipp nicht als Schuss', () => {
    const g = battle();
    shoot(g, g.players[0], 0.05);
    expect(g.shells).toHaveLength(0);
    expect(g.active).toBe(g.players[0]);
  });

  it('zieht bei Volltreffern zwei Leben ab und beendet das Spiel', () => {
    const g = battle();
    const [a, b] = g.players;
    for (let i = 0; i < TANK_LIVES / 2; i++) {
      Object.assign(a, { x: 400, y: 1040, dir: 1, angle: 0, vx: 0, vy: 0 });
      Object.assign(b, { x: 700, y: 1040, vx: 0, vy: 0 });
      g.active = a;
      Object.assign(g, { stage: 'aim' });
      a.lastPower = 0;
      shoot(g, a, 1.7);
      run(g, 1);
      expect(b.lives).toBe(TANK_LIVES - 2 * (i + 1));
      if (b.lives) run(g, 0.8);
    }
    run(g, 1.5);
    expect(g.phase).toBe('won');
    expect(g.winner).toBe(a);
  });

  it('geht weiter, wenn jemand nichts tut oder geht', () => {
    const g = battle(3);
    run(g, TURN_TIME + 0.2);
    expect(g.active!.token).toBe('b');
    g.leave('b');
    expect(g.active!.token).toBe('c');
    g.leave('c');
    expect(g.phase).toBe('won');
  });

  it('hat einen Computer, der ein stehendes Ziel irgendwann besiegt', () => {
    const g = battle(1, [box(0.05, 0.6, 0.2, 0.1), box(0.7, 0.4, 0.25, 0.1)]);
    expect(g.players[1].token).toBe(BOT);
    for (let i = 0; i < 25 && g.phase === 'play'; i++) {
      run(g, 1);
      if (g.active?.token === 'a') g.turnTime = 0;
      run(g, 12);
    }
    expect(g.phase).not.toBe('play');
    expect(g.players[0].lives === 0 || g.phase === 'lobby').toBe(true);
  });

  it('stellt das Rohr mit freiem Zielen stufenlos und lässt es danach stehen', () => {
    const g = battle();
    const a = g.players[0];
    g.input('a', { ...IDLE, dir: { x: -0.6, y: -0.8 }, controller: 2 });
    run(g, 0.6);
    expect(a.dir).toBe(-1);
    expect(a.angle).toBeCloseTo(Math.atan2(0.8, 0.6), 2);
    g.input('a', { ...IDLE, controller: 2 });
    run(g, 0.5);
    expect(a.angle).toBeCloseTo(Math.atan2(0.8, 0.6), 2);
  });

  it('wechselt nur zu Geschossen, die noch da sind', () => {
    const g = battle();
    const a = g.players[0];
    a.stock.triple = 0;
    g.input('a', { ...IDLE, jumps: 0 });
    g.input('a', { ...IDLE, jumps: 1 });
    expect(a.shell).toBe('big');
  });
});

describe('Neue Controller', () => {
  it('springt beim Hochschieben von überall und braucht dann nur ein kleines Stück zurück', () => {
    const lift = new Lift(24);
    lift.begin(200);
    expect(lift.move(190)).toBe(false);
    expect(lift.move(260)).toBe(false);
    expect(lift.move(235)).toBe(true);
    expect(lift.move(200)).toBe(false);
    expect(lift.up).toBe(true);
    lift.move(212);
    expect(lift.up).toBe(false);
    expect(lift.move(186)).toBe(true);
  });

  it('läuft beim Kippen in beiden Querlagen in die richtige Richtung', () => {
    // Oben am Handy zeigt nach links; geht diese Seite hoch, kippt das Handy nach rechts.
    expect(leanOf(20, false)).toBeCloseTo(20);
    expect(leanOf(-20, true)).toBeCloseTo(20);
    // Aufrecht gehalten melden manche Handys beta jenseits von 90 Grad.
    expect(leanOf(170, false)).toBeCloseTo(10);
  });
});

describe('Pause, Abschüsse und Statistik', () => {
  it('steht in der Pause still und holt Knopfdrücke danach nicht nach', () => {
    const g = new Climb(buildLevel(room([]), 16 / 9, 1), 1);
    const p = g.join('a')!;
    g.pause(true);
    expect(g.paused).toBe(false);
    g.start();
    run(g, 3.5);
    press(g, 0, false, 0);
    g.pause(true);
    const { x, y } = p;
    press(g, 1, true, 5);
    run(g, 1);
    expect([p.x, p.y, g.phase]).toEqual([x, y, 'play']);
    press(g, 0, false, 5);
    g.pause(false);
    run(g, 0.1);
    expect(p.y).toBeCloseTo(y);
    g.pause(true);
    g.toLobby();
    expect(g.paused).toBe(false);
  });

  it('schreibt den Abschuss dem letzten Gegner zu, nie einem selbst', () => {
    const g = new Brawl(buildLevel(room([]), 16 / 9, 1), 1);
    const [a, b] = [g.join('a')!, g.join('b')!];
    g.start();
    run(g, 3.1);
    g.events = [];
    b.shield = 0;
    g.hurt(b, 1, 0, 0, a);
    g.hurt(b, 999, 0, 0, b);
    a.shield = 0;
    g.hurt(a, 999, 0, 0, a);
    expect([g.marks.get('a'), g.marks.get('b')]).toEqual([{ kills: 1 }, {}]);
  });

  const memory = (start = '[]') => {
    let saved = start;
    return { getItem: () => saved, setItem: (_: string, v: string) => { saved = v; } };
  };
  const round = { won: false, rivals: 1, contest: true, style: 0, marks: {} };

  it('zählt je Name weiter: Summen, beste Runde und schnellste Zeit', () => {
    const storage = memory();
    const first = new Stats(storage);
    first.add('Patrick', 'brawl', { ...round, won: true, rivals: 2, marks: { kills: 3 } });
    first.add('Patrick', 'climb', { ...round, marks: { stars: 5, pace: 4 } });
    first.save();
    const next = new Stats(storage);
    next.add('patrick', 'brawl', { ...round, marks: { kills: 2 } });
    next.add('patrick', 'climb', { ...round, marks: { stars: 1, pace: 6 } });
    next.add('Lena', 'climb', { ...round, won: true, marks: { stars: 2, pace: 3 } });
    const { all, games, records } = next.board('PATRICK');
    expect(all.map((r) => [r.rank, r.name, r.me, r.score, r.rounds, r.wins])).toEqual([[1, 'patrick', true, 8, 4, 1], [2, 'Lena', false, 3, 1, 1]]);
    expect(games.brawl[0].values).toEqual({ kills: 5, best: 3 });
    expect(games.climb.map((r) => r.values)).toEqual([{ stars: 2, pace: 3 }, { stars: 6, pace: 4 }]);
    expect(records.map((r) => [r.game, r.key, r.name, r.value])).toEqual([
      ['climb', 'stars', 'patrick', 6], ['climb', 'pace', 'Lena', 3], ['brawl', 'kills', 'patrick', 5], ['brawl', 'best', 'patrick', 3],
    ]);
  });

  it('merkt sich die Figur zum Namen, ohne jemanden in die Rangliste zu setzen', () => {
    const storage = memory();
    new Stats(storage).wear('Patrick', 'wolf');
    const next = new Stats(storage);
    expect([next.skinOf('PATRICK'), next.skinOf('Lena'), next.board().all.length]).toEqual(['wolf', null, 0]);
    next.add('patrick', 'climb', { ...round, marks: { stars: 1 } });
    expect(next.board().all[0].skin).toBe('wolf');
    expect(new Stats(memory('[{"name":"Max","skin":"toString"}]')).skinOf('Max')).toBeNull();
  });

  it('belohnt Siege gegen Menschen mehr als gegen den Computer und allein gar nicht', () => {
    const s = (won: boolean, rivals: number, contest = true) => scoreOf({ won, rivals, contest });
    expect([scoreOf({ ...round, coop: true, rivals: 0 }), scoreOf({ ...round, coop: true, won: true })]).toEqual([1, 3]);
    expect([s(true, 3), s(true, 1), s(false, 3), s(true, 0), s(false, 0), s(true, 0, false)]).toEqual([7, 3, 1, 1, 0, 0]);
  });

  it('zeigt den eigenen Rang auch weit hinten, übernimmt alte Daten und übersteht kaputte', () => {
    const many = new Stats(memory());
    for (let i = 0; i < 12; i++) for (let k = 0; k <= i; k++) many.add(`P${i}`, 'tanks', round);
    expect(many.board('P0').all.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 12]);
    const old = new Stats(memory('[{"name":"Max","games":{"climb":{"rounds":4,"wins":3,"points":17}}}]')).board();
    expect(old.all[0]).toMatchObject({ name: 'Max', score: 10, rounds: 4, wins: 3 });
    expect(old.games.climb[0].values).toEqual({ stars: 17 });
    for (const bad of ['{', '{}', '[null,5,{"name":"X","style":-7,"games":{"climb":{"wins":"viele","values":7}}}]']) {
      expect(new Stats(memory(bad)).board().all).toEqual([]);
    }
  });

  it('misst beim Klettern die Zeit je Stern ohne Countdown und Pause', () => {
    const g = new Climb(buildLevel(room([]), 16 / 9, 1), 1);
    const p = g.join('a')!;
    g.start();
    run(g, 4);
    g.pause(true);
    run(g, 5);
    g.pause(false);
    while (g.phase === 'play') { Object.assign(p, g.star); g.update(1 / 60); }
    expect(g.marks.get('a')!.stars).toBe(STARS_TO_WIN);
    expect(g.marks.get('a')!.pace * STARS_TO_WIN).toBeGreaterThan(0.9);
    expect(g.marks.get('a')!.pace * STARS_TO_WIN).toBeLessThan(1.3);
  });
});

describe('Nachrichten vom Handy', () => {
  it('säubert Namen und nimmt nur bekannte Spiele', () => {
    expect(readPhone(JSON.stringify({ t: 'name', name: '  Anna\n\u202e  Lena-Sophie Meier' }))).toEqual({ t: 'name', name: 'Anna Lena-Soph' });
    expect(readPhone('{"t":"name","name":"Anna","skin":"wolf","sure":true}')).toEqual({ t: 'name', name: 'Anna', skin: 'wolf', sure: true });
    expect(readPhone('{"t":"name","name":"Anna","skin":"toString","sure":true}')).toEqual({ t: 'name', name: 'Anna' });
    expect(readPhone('{"t":"skin","id":"alien"}')).toEqual({ t: 'skin', id: 'alien' });
    expect(readPhone('{"t":"skin","id":"Drache"}')).toBeNull();
    for (const m of [{ t: 'name', name: ' \n ' }, { t: 'name', name: 7 }, { t: 'game', id: 'toString' }]) expect(readPhone(JSON.stringify(m))).toBeNull();
    expect(readPhone('{"t":"game","id":"tanks","x":1}')).toEqual({ t: 'game', id: 'tanks' });
  });


  it('begrenzt Werte und verwirft Unsinn', () => {
    expect(readPhone('{"t":"in","n":3,"x":99,"j":1,"c":2,"a":-9,"s":1,"r":8}')).toEqual({ t: 'in', n: 3, x: 1, j: 1, c: 2, a: -1, s: 1, f: 0, d: 0, k: 1, r: 8 });
    for (const bad of ['', 'null', '[]', '{"t":"böse"}', '{']) expect(readPhone(bad)).toBeNull();
  });
});
