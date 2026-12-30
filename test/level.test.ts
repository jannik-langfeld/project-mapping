import { describe, expect, it } from 'vitest';
import { IDLE, RADIUS } from '../src/game/arena';
import { Brawl } from '../src/game/brawl';
import { ELEMENT_TYPES, FIELD, infoOf, type ElementType, type LevelElement } from '../src/game/catalog';
import { Climb } from '../src/game/climb';
import { buildLevel, isClear, placeElements, snap } from '../src/game/level';
import { stepsFor, suggestLevel } from '../src/game/suggest';
import { Tanks } from '../src/game/tanks';
import { createSurface, emptyMap, parseMap, type Role, type RoomMap, type Surface } from '../src/model';

const HEALTH = 100;
const A = 16 / 9;
const box = (x: number, y: number, w: number, h: number, role: Role = 'solid'): Surface => ({
  ...createSurface('quad', [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], []), role,
});
const line = (role: Role, ...xy: number[]): Surface => ({
  ...createSurface('line', Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[i * 2], y: xy[i * 2 + 1] })), []), role,
});
const room = (surfaces: Surface[], change: Partial<RoomMap> = {}): RoomMap => ({ ...emptyMap(), surfaces, ...change });
const element = (type: ElementType, x: number, y: number, map: RoomMap = room([])): LevelElement => ({
  id: type, type, ...snap(type, { x: x * 1920, y: y * 1080 }, map, A),
});
/** Feste Zufallsfolge, damit Fehlschläge wiederholbar sind. */
const dice = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const fight = (map: RoomMap, x = 600, y = 1040): Brawl => {
  const g = new Brawl(buildLevel(map, A, 1), 1, dice(7));
  g.join('a');
  g.join('b');
  g.start();
  for (let i = 0; i < 185; i++) g.update(1 / 60);
  Object.assign(g.players[0], { x, y, vx: 0, vy: 0, shield: 0, ground: null });
  Object.assign(g.players[1], { x: 1880, y: 60, out: true, respawn: 1e9 });
  g.input('a', { ...IDLE, jumps: 0, shots: 0 });
  return g;
};
const run = (g: { update(s: number): void }, seconds: number, each?: () => void): void => {
  for (let i = 0; i < seconds * 60; i++) { g.update(1 / 60); each?.(); }
};

describe('Feste Möbel', () => {
  it('lässt von keiner Seite durch, auch nicht in kleinen und großen Figuren', () => {
    for (const size of [0.5, 1, 2]) {
      const map = room([box(0.3, 0.55, 0.2, 0.1), line('ceiling', 0.6, 0.6, 0.8, 0.55), box(0.85, 0.7, 0.1, 0.35)], { autoSteps: false });
      const level = buildLevel(map, A, size);
      const g = new Climb(level, size, dice(3));
      const p = g.join('a')!;
      const random = dice(11);
      let jumps = 0;
      let x = 0;
      for (let i = 0; i < 6000; i++) {
        if (i % 25 === 0) x = random() * 2 - 1;
        if (i % 40 === 0) p.vy -= random() * 900;
        g.input('a', { ...IDLE, x, jump: true, jumps: random() < 0.1 ? ++jumps : jumps });
        g.update(1 / 60);
        expect(isClear(level.solids, p.x, p.y, RADIUS * size * 0.4), `${size} ${i} ${p.x} ${p.y}`).toBe(true);
      }
    }
  });

  it('hält Schüsse und Explosionen auf', () => {
    for (const weapon of ['blaster', 'bazooka', 'laser', 'confetti'] as const) {
      const g = fight(room([line('solid', 0.4, 0.5, 0.4, 1)]));
      Object.assign(g.players[1], { x: 850, y: 1040, out: false, respawn: 0, shield: 0 });
      Object.assign(g.players[0], { x: 700, dir: 1, weapon, ammo: 5 });
      g.input('a', { ...IDLE, jumps: 0, shots: 1 });
      run(g, 1);
      expect(g.players[1].hp, weapon).toBe(HEALTH);
    }
  });

  it('lässt dünne Bretter von unten durch und Decken nicht', () => {
    const jump = (role: Role): number => {
      const g = new Climb(buildLevel(room([line(role, 0.3, 0.86, 0.5, 0.86)], { autoSteps: false }), A, 1), 1, dice(1));
      const p = g.join('a')!;
      run(g, 0.3);
      p.x = 768;
      g.input('a', { ...IDLE, jumps: 0 });
      g.input('a', { ...IDLE, jumps: 1, jump: true });
      run(g, 1.5);
      return p.y;
    };
    expect(jump('platform')).toBeLessThan(920);
    expect(jump('step')).toBeLessThan(920);
    expect(jump('ceiling')).toBeGreaterThan(1000);
  });

  it('führt um einen Schrank herum, der am Boden steht', () => {
    const level = buildLevel(room([box(0.4, 0.3, 0.2, 0.7)]), A, 1);
    expect(level.platforms.filter((p) => p.floor)).toHaveLength(2);
    expect(level.lost.platforms).toHaveLength(0);
    expect(level.platforms.some((p) => p.made)).toBe(true);
  });
});

describe('Spielfeld', () => {
  const field = [{ x: 0.2, y: 0.1 }, { x: 0.8, y: 0.1 }, { x: 0.8, y: 0.7 }, { x: 0.5, y: 0.7 }, { x: 0.5, y: 0.8 }, { x: 0.2, y: 0.75 }];

  it('hält alle Figuren in seinen Grenzen, auch bei schrägem und abgestuftem Boden', () => {
    const level = buildLevel(room([box(0.55, 0.4, 0.1, 0.05), box(0.05, 0.9, 0.1, 0.05)], { field }), A, 0.7);
    expect(level.platforms.filter((p) => p.floor)).toHaveLength(2);
    // Das Möbel außerhalb zählt nicht mit.
    expect(level.platforms.every((p) => p.a.x >= 0.19 * 1920 && p.b.y <= 0.81 * 1080)).toBe(true);
    const g = new Climb(level, 0.7, dice(5));
    const players = ['a', 'b', 'c', 'd'].map((t) => g.join(t)!);
    const random = dice(9);
    let jumps = 0;
    run(g, 40, () => {
      for (const p of players) {
        if (random() < 0.05) g.input(p.token, { ...IDLE, x: random() * 2 - 1, jump: true, jumps: ++jumps });
        expect(isClear(level.solids, p.x, p.y, 8)).toBe(true);
      }
    });
  });

  it('verschiebt Elemente am Boden mit', () => {
    const map = room([], { field });
    map.elements = [element('heal', 0.3, 0.3, map)];
    expect(map.elements[0].host?.surface).toBe(FIELD);
    expect(placeElements(map, A)[0].y).toBeCloseTo((0.75 + 0.05 / 3) * 1080, 0);
  });
});

describe('Erreichbarkeit', () => {
  it('meldet Unerreichbares und nimmt es nach einer Hilfslinie zurück', () => {
    const map = room([box(0.4, 0.5, 0.2, 0.05)], { autoSteps: false });
    map.elements = [element('heal', 0.5, 0.45, map)];
    const before = buildLevel(map, A, 1).lost;
    expect(before.platforms).toHaveLength(1);
    expect([...before.elements]).toEqual(['heal']);
    map.surfaces.push(line('step', 0.27, 0.86, 0.33, 0.86), line('step', 0.32, 0.72, 0.38, 0.72), line('step', 0.27, 0.6, 0.33, 0.6));
    const after = buildLevel(map, A, 1).lost;
    expect(after.platforms).toHaveLength(0);
    expect(after.elements.size).toBe(0);
  });

  it('rechnet Trampolin und Aufzug als Weg nach oben mit', () => {
    for (const type of ['trampoline', 'lift'] as const) {
      const map = room([box(0.4, 0.65, 0.2, 0.05)], { autoSteps: false });
      expect(buildLevel(map, A, 1).lost.platforms).toHaveLength(1);
      map.elements = [element(type, 0.34, 0.95, map)];
      expect(buildLevel(map, A, 1).lost.platforms, type).toHaveLength(0);
    }
  });

  it('markiert auch, was die automatischen Stufen nicht schaffen', () => {
    // Rundum eingeschlossenes Brett.
    const closed = [box(0.3, 0.2, 0.4, 0.03), box(0.3, 0.2, 0.03, 0.4), box(0.67, 0.2, 0.03, 0.4), box(0.3, 0.57, 0.4, 0.03)];
    const lost = buildLevel(room([...closed, box(0.45, 0.45, 0.1, 0.03)]), A, 1).lost.platforms;
    expect(lost.some((p) => Math.abs(p.a.y - 0.45 * 1080) < 1)).toBe(true);
  });
});

describe('Elemente', () => {
  it('bleiben beim Sichern an ihrem Möbel hängen, Kaputtes fliegt heraus', () => {
    const map = room([box(0.4, 0.5, 0.2, 0.2)]);
    map.surfaces[0].group = 'g1';
    map.elements = [element('turret', 0.39, 0.6, map), element('spider', 0.5, 0.75, map)];
    const loaded = parseMap(JSON.parse(JSON.stringify({ ...map, elements: [...map.elements, { type: 'bombe' }, { type: 'heal', x: 'a' }, null] })));
    expect(loaded.elements).toHaveLength(2);
    expect(loaded.surfaces[0].group).toBe('g1');
    expect(loaded.elements[0].host?.surface).toBe(loaded.surfaces[0].id);
    loaded.surfaces[0].points.forEach((p) => { p.x += 0.1; });
    const [turret, spider] = placeElements(loaded, A);
    expect(turret.x).toBeCloseTo(0.5 * 1920);
    expect(turret.n.x).toBeCloseTo(-1);
    expect(spider.n.y).toBeCloseTo(1);
  });

  it('macht Möbel aus älteren Räumen fest', () => {
    const old = { version: 1, name: 'x', surfaces: [{ ...box(0.1, 0.5, 0.2, 0.1), role: 'platform' }] };
    expect(parseMap(old).surfaces[0].role).toBe('solid');
    expect(parseMap({ ...old, elements: [] }).surfaces[0].role).toBe('platform');
  });

  it('laufen alle zusammen lange ohne kaputte Werte', () => {
    for (const make of [Brawl, Climb, Tanks]) {
      const map = room([box(0.1, 0.4, 0.3, 0.05), box(0.6, 0.5, 0.25, 0.1)]);
      map.elements = ELEMENT_TYPES.flatMap((t, i) => [element(t, (i % 9) / 9 + 0.05, 0.3 + (i % 4) * 0.2, map)]);
      const g = new make(buildLevel(map, A, 1), 1, dice(4));
      const random = dice(6);
      let n = 0;
      g.join('a');
      g.join('b');
      g.start();
      run(g as Climb, 60, () => {
        if (random() < 0.1) g.input('a', { ...IDLE, x: random() * 2 - 1, jump: true, jumps: ++n, shots: n, aim: random() * 2 - 1 });
        for (const p of g.players) expect(Number.isFinite(p.x + p.y + p.vx + p.vy)).toBe(true);
      });
    }
  });

  const hurts: [ElementType, number, number, number, number][] = [
    ['spikes', 0.5, 0.98, 960, 1030], ['shock', 0.5, 0.98, 960, 1040], ['mine', 0.5, 0.98, 960, 1040], ['laser', 0.5, 0.98, 960, 900], ['robot', 0.5, 0.98, 1010, 1040],
    ['turret', 0.5, 0.98, 1300, 1040], ['heli', 0.5, 0.3, 960, 1040], ['drone', 0.5, 0.8, 1050, 1040], ['spider', 0.5, 0.05, 960, 1040], ['saw', 0.5, 0.98, 960, 1030], ['hole', 0.5, 0.94, 1100, 1040],
  ];
  it.each(hurts)('%s trifft', (type, x, y, px, py) => {
    const g = fight(room([], { elements: [element(type, x, y)] }), px, py);
    let low = HEALTH;
    run(g, 8, () => { low = Math.min(low, g.players[0].hp); });
    expect(low).toBeLessThan(HEALTH);
  });

  it('Bewegung bringt Figuren weiter', () => {
    const top = (type: ElementType, x: number, px = x * 1920, y = 0.98): { up: number; far: number } => {
      const g = fight(room([], { elements: [element(type, x, y)] }), px, 1000);
      let up = 1080;
      let far = 0;
      run(g, 6, () => { up = Math.min(up, g.players[0].y); far = Math.max(far, Math.abs(g.players[0].x - px)); });
      return { up, far };
    };
    expect(top('trampoline', 0.5).up).toBeLessThan(700);
    expect(top('geyser', 0.5).up).toBeLessThan(850);
    expect(top('fan', 0.5).up).toBeLessThan(850);
    expect(top('cannon', 0.3).far).toBeGreaterThan(500);
    expect(top('conveyor', 0.5).far).toBeGreaterThan(90);
    expect(top('gravity', 0.5, 960, 0.9).up).toBeLessThan(900);
    expect(top('bumper', 0.5, 985, 0.93).far).toBeGreaterThan(60);
  });

  it('Aufzug nimmt Figuren mit, Bröckelbrett bricht', () => {
    const lift = fight(room([], { elements: [element('lift', 0.5, 0.9)] }), 960, 920);
    lift.players[0].y = lift.machines!.list[0].y - 60;
    let high = 1080;
    run(lift, 9, () => { high = Math.min(high, lift.players[0].y); });
    expect(high).toBeLessThan(620);
    const crumble = fight(room([], { elements: [element('crumble', 0.5, 0.7)] }), 960, 700);
    run(crumble, 0.4);
    expect(crumble.players[0].y).toBeCloseTo(0.7 * 1080 - RADIUS, 0);
    run(crumble, 2);
    expect(crumble.players[0].y).toBeGreaterThan(1000);
  });

  it('Hilfe wirkt: Energie, Waffe, Schild und Fähigkeit', () => {
    const at = (type: ElementType): Brawl => fight(room([], { elements: [element(type, 0.5, 0.98)] }), 960, 1040);
    const heal = at('heal');
    heal.players[0].hp = 30;
    run(heal, 2);
    expect(heal.players[0].hp).toBeGreaterThan(60);
    const arsenal = at('arsenal');
    run(arsenal, 3);
    expect(arsenal.players[0].weapon).not.toBe('blaster');
    const shield = at('shield');
    let most = 0;
    run(shield, 3, () => { most = Math.max(most, shield.players[0].shield); });
    expect(most).toBeGreaterThan(3);
    const powers = at('powers');
    let power: string | undefined;
    run(powers, 3, () => { power ??= powers.players[0].power?.id; });
    expect(power).toBeDefined();
  });

  it('Schüsse zerstören Gegner, Fässer zünden Fässer', () => {
    const map = room([], { elements: [element('barrel', 0.5, 0.98), { ...element('barrel', 0.56, 0.98), id: 'b2' }] });
    const g = fight(map, 600, 1040);
    g.players[0].dir = 1;
    g.input('a', { ...IDLE, jumps: 0, shots: 1 });
    run(g, 1.5);
    expect(g.machines!.list.every((m) => m.gone > 0)).toBe(true);
  });
});

describe('Einstellungen', () => {
  it('wirken auf Elemente und überleben das Sichern, Unsinn fliegt heraus', () => {
    const map = room([]);
    map.elements = [{ ...element('turret', 0.5, 0.98), set: { hp: 200, damage: 1e9, quatsch: 3 }, color: 'url(x)' }];
    const [e] = parseMap(JSON.parse(JSON.stringify(map))).elements;
    expect(e.set).toEqual({ hp: 200, damage: 200 });
    expect(e.color).toBeUndefined();
    const height = (power: number): number => {
      const g = fight(room([], { elements: [{ ...element('trampoline', 0.5, 0.98), set: { power } }] }), 960, 1000);
      let up = 1080;
      run(g, 3, () => { up = Math.min(up, g.players[0].y); });
      return up;
    };
    expect(height(0.5)).toBeGreaterThan(height(1) + 100);
  });

  it('gelten für das ganze Spiel', () => {
    const { rules } = emptyMap();
    const g = new Brawl(buildLevel(room([], { rules: { ...rules, lives: 7, health: 250, bot: 0 } }), A, 1), 1);
    g.join('a');
    g.start();
    expect(g.players).toHaveLength(1);
    expect(g.players[0]).toMatchObject({ lives: 7, hp: 250 });
    const weak = room([box(0.4, 0.86, 0.2, 0.03)], { autoSteps: false, rules: { ...rules, jump: 0.5 } });
    expect(buildLevel(weak, A, 1).lost.platforms).toHaveLength(1);
    expect(buildLevel({ ...weak, rules }, A, 1).lost.platforms).toHaveLength(0);
  });
});

describe('Boden als Möbel eingezeichnet', () => {
  it('zählt als Boden, und die Sterne verteilen sich über die Regale', () => {
    const map = room([box(0, 0.965, 1, 0.03), line('solid', 0.95, -0.03, 0.95, 0.97), box(0.1, 0.62, 0.2, 0.34, 'platform'), box(0.4, 0.3, 0.2, 0.05), box(0.7, 0.6, 0.15, 0.05)]);
    for (const size of [0.5, 1, 1.75]) {
      const level = buildLevel(map, A, size);
      expect(level.lost.platforms.filter((p) => !p.floor), String(size)).toEqual([]);
      const g = new Climb(level, size, dice(5));
      const p = g.join('a')!;
      expect(p.x).toBeLessThan(0.95 * 1920);
      g.start();
      run(g, 3.2);
      const seen = new Set<number>();
      let last = g.star!;
      for (let i = 0; i < 40; i++) {
        Object.assign(p, { x: last.x, y: last.y, score: 0 });
        g.update(1 / 60);
        const next = g.star!;
        if (next === last) continue;
        expect(next.y).toBeLessThan(1000);
        seen.add(Math.floor(next.x / 400));
        last = next;
      }
      expect(seen.size).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('Wandsprung', () => {
  /** Springt abwechselnd zwischen den Wänden, wie man es am Handy täte. */
  const climb = (surfaces: Surface[], x: number): number => {
    const g = new Climb(buildLevel(room(surfaces, { autoSteps: false }), A, 1), 1, dice(1));
    const p = g.join('a')!;
    run(g, 0.3);
    p.x = x;
    let jumps = 0;
    let high = 1080;
    g.input('a', { ...IDLE, x: 1, jump: true, jumps });
    run(g, 6, () => {
      high = Math.min(high, p.y);
      const side = p.wall?.side ?? 0;
      if (p.ground) g.input('a', { ...IDLE, x: 1, jump: true, jumps: ++jumps });
      else if (side && side !== p.lastWall) g.input('a', { ...IDLE, x: side, jump: true, jumps: ++jumps });
    });
    return high;
  };

  it('geht zwischen zwei Wänden nach oben, an einer allein nicht', () => {
    const left = box(0.4, 0.3, 0.05, 0.5);
    const right = box(0.55, 0.3, 0.05, 0.5);
    expect(climb([{ ...left, points: left.points.map((p) => ({ ...p })) }, { ...right }].map((s) => ({ ...s })), 960)).toBeLessThan(420);
    expect(climb([{ ...right }], 960)).toBeGreaterThan(650);
  });

  it('zählt bei der Erreichbarkeit mit', () => {
    const shaft = [box(0.4, 0.3, 0.05, 0.55), box(0.55, 0.3, 0.05, 0.55)];
    expect(buildLevel(room(shaft, { autoSteps: false }), A, 1).lost.platforms).toHaveLength(0);
    expect(buildLevel(room(shaft.slice(1), { autoSteps: false }), A, 1).lost.platforms).toHaveLength(1);
  });
});

describe('Level-Knopf', () => {
  const rooms: Record<string, Surface[]> = {
    leer: [],
    regale: [box(0.05, 0.25, 0.25, 0.04), box(0.05, 0.5, 0.25, 0.04), box(0.4, 0.7, 0.15, 0.27), box(0.65, 0.35, 0.3, 0.25)],
    linien: [line('ceiling', 0.2, 0.3, 0.6, 0.3), line('solid', 0.7, 0.4, 0.7, 0.98), line('platform', 0.3, 0.7, 0.5, 0.7)],
  };
  it.each(Object.entries(rooms))('macht aus „%s“ ein erreichbares Level', (_, surfaces) => {
    for (const size of [0.6, 1, 1.5]) for (const density of ['calm', 'normal', 'wild'] as const) {
      const map = suggestLevel(room(surfaces), A, size, density, dice(size * 10 + density.length));
      expect(map.elements.length).toBeGreaterThanOrEqual(density === 'wild' ? 5 : 2);
      expect(map.elements.some((e) => infoOf(e.type).group === 'help')).toBe(true);
      const { lost } = buildLevel(map, A, size);
      expect(lost.elements.size).toBe(0);
      expect(lost.platforms, `${size}`).toHaveLength(0);
      // Ein zweiter Aufruf legt keine weiteren Stufen an.
      expect(stepsFor(map, A, size)).toHaveLength(0);
    }
  });

  it('lässt den Haken für ergänzte Stufen, wie er ist', () => {
    for (const autoSteps of [true, false]) expect(suggestLevel(room(rooms.regale, { autoSteps }), A, 1, 'calm', dice(3)).autoSteps).toBe(autoSteps);
  });

  it('ergänzt in jedem Zufallsraum genug Stufen, solange eine Figur durch die Lücken passt', () => {
    let sealed = 0;
    let missing = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const r = dice(seed * 7919);
      r();
      const map = room(Array.from({ length: 3 + Math.floor(r() * 7) }, () => {
        const [w, h] = [0.05 + r() * 0.25, 0.02 + r() * 0.3];
        return box(r() * (1 - w), 0.1 + r() * (0.9 - h), w, h, r() < 0.65 ? 'solid' : 'platform');
      }));
      for (const size of [0.5, 1, 1.5]) {
        const { lost } = buildLevel(map, A, size);
        missing += lost.platforms.length - lost.sealed;
        sealed += lost.sealed;
      }
    }
    // Spalten, in die eine Figur nur auf den Pixel genau passt, dürfen offen bleiben.
    expect(missing).toBeLessThanOrEqual(3);
    expect(sealed).toBeLessThan(60);
  });

  it('erreicht einen abgetrennten Raum durch Portale', () => {
    const wall = line('solid', 0.6, -0.02, 0.6, 1.02);
    const shelf = box(0.7, 0.8, 0.1, 0.03);
    const gates = [box(0.1, 0.85, 0.05, 0.1, 'portal'), box(0.9, 0.85, 0.05, 0.1, 'portal')];
    expect(buildLevel(room([wall, shelf]), A, 1).lost.sealed).toBeGreaterThan(0);
    expect(buildLevel(room([wall, shelf, ...gates]), A, 1).lost.platforms).toEqual([]);
  });

  it('rechnet schnell genug, um beim Ziehen mitzukommen', () => {
    const start = performance.now();
    for (let i = 0; i < 10; i++) buildLevel(room(rooms.regale), A, 1);
    expect((performance.now() - start) / 10).toBeLessThan(60);
  });

  it('der Computer findet zum Gegner nach oben', () => {
    const g = new Brawl(buildLevel(room([box(0.4, 0.3, 0.2, 0.04)]), A, 1), 1, dice(2));
    g.join('a');
    g.start();
    run(g, 3.1);
    const bot = g.players[1];
    let high = 1080;
    run(g, 25, () => {
      Object.assign(g.players[0], { x: 960, y: 0.3 * 1080 - RADIUS, vx: 0, vy: 0, hp: HEALTH, shield: 1, out: false, power: null });
      if (!bot.out) high = Math.min(high, bot.y);
    });
    expect(high).toBeLessThan(400);
  });
});
