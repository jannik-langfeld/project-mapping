import { distance, type Vec2 } from '../geometry';
import { IDLE, RADIUS } from './arena';
import type { Basher, Bash } from './bash';
import { isClear, yAt, type Platform } from './level';

/** Was sich der Computergegner zwischen zwei Entscheidungen merkt. */
export interface Mind {
  wait: number;
  /** Wohin der laufende Sprung führt. */
  goal: Vec2 | null;
  jumps: number;
  shots: number;
  /** Wie lange er den Knopf für den Haken noch hält. */
  hold: number;
}
/** Je Schwierigkeit: Denkpause, wie oft er zuschlägt und wie sicher er sich rettet. */
const SKILL = [
  { wait: 0.2, hit: 0, save: 0, tricks: 0 },
  { wait: 0.2, hit: 0.26, save: 0.55, tricks: 0.1 },
  { wait: 0.12, hit: 0.5, save: 0.85, tricks: 0.35 },
  { wait: 0.07, hit: 0.85, save: 1, tricks: 0.7 },
];

interface Way { from: number; to: number; how: 'jump' | 'drop' }
/** Mit Sprung, Doppelsprung und Haken: kürzester Weg von einem Brett aufs andere: durchfallen, von unten hindurch oder über eine Kante springen. */
function way(g: Bash, a: Platform, b: Platform): Way | null {
  const { size } = g;
  const r = RADIUS * size;
  const inner = Math.min(r * 0.6, (b.b.x - b.a.x) / 2);
  const on = (x: number): number => Math.min(b.b.x - inner, Math.max(b.a.x + inner, x));
  const free = (ax: number, ay: number, bx: number, by: number): boolean => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / r));
    for (let i = 0; i <= n; i++) if (!isClear(g.level.solids, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, r * 0.65)) return false;
    return true;
  };
  const list: Way[] = [];
  const [left, right] = [Math.max(a.a.x + r * 0.5, b.a.x + inner), Math.min(a.b.x - r * 0.5, b.b.x - inner)];
  if (left < right) {
    const x = (left + right) / 2;
    const lower = yAt(b, x) > yAt(a, x);
    if (g.thin(lower ? a : b, x)) list.push({ from: x, to: x, how: lower ? 'drop' : 'jump' });
  }
  for (const s of [-1, 1]) {
    const edge = s < 0 ? a.a.x : a.b.x;
    const to = on(edge + s * r * 1.5);
    if ((to - edge) * s > r * 0.9) list.push({ from: edge - s * r * 0.3, to, how: 'jump' });
  }
  return list.sort((v, w) => Math.abs(v.to - v.from) - Math.abs(w.to - w.from)).find(({ from, to, how }) => {
    const [y0, y1] = [yAt(a, from) - r, yAt(b, to) - r];
    if (Math.abs(to - from) > 480 * size || y0 - y1 > 420 * size * Math.min(1.5, g.level.rules.jump)) return false;
    if (how === 'drop') return free(from, y0 + r * 2.4, to, y1);
    const top = Math.min(y0, y1) - 20 * size;
    return free(from, y0, from, top) && free(from, top, to, top) && free(to, top, to, y1);
  }) ?? null;
}

const links = new WeakMap<Platform, WeakMap<Platform, { way: Way | null }>>();
function link(g: Bash, a: Platform, b: Platform): Way | null {
  let from = links.get(a);
  if (!from) links.set(a, (from = new WeakMap()));
  let known = from.get(b);
  if (!known) from.set(b, (known = { way: way(g, a, b) }));
  return known.way;
}

const below = (g: Bash, v: Vec2): Platform | null => g.level.platforms.reduce<Platform | null>((best, f) => {
  if (v.x < f.a.x - 12 || v.x > f.b.x + 12) return best;
  const y = yAt(f, v.x);
  return y < v.y - 4 || y > g.abyss - 10 || (best && yAt(best, v.x) <= y) ? best : f;
}, null);

/** Nächster Sprung auf dem kürzesten Weg über die Bretter. */
function route(g: Bash, from: Platform, to: Platform): { way: Way; next: Platform } | null {
  const back = new Map<Platform, Platform | null>([[from, null]]);
  for (const f of back.keys()) {
    if (f === to) break;
    for (const n of g.level.platforms) if (!back.has(n) && Math.max(n.a.y, n.b.y) < g.abyss - 30 && link(g, f, n)) back.set(n, f);
  }
  if (!back.has(to)) return null;
  let next = to;
  while (back.get(next) !== from) next = back.get(next)!;
  return { way: link(g, from, next)!, next };
}

/** Platz, auf dem ein Sturz noch enden kann, sonst null. */
function landing(g: Bash, p: Basher): number | null {
  const k = Math.sqrt(g.size);
  let best: { x: number; d: number } | null = null;
  for (const f of g.level.platforms) {
    if (Math.max(f.a.y, f.b.y) > g.abyss - 20) continue;
    const x = Math.min(f.b.x - 8, Math.max(f.a.x + 8, p.x));
    const drop = yAt(f, x) - p.y - RADIUS * g.size;
    // Fallzeit unter der Schwerkraft der Figur; über ihr Liegendes zählt nur im Aufstieg.
    const root = p.vy * p.vy + 2 * 2300 * drop;
    if (root < 0) continue;
    const t = (-p.vy + Math.sqrt(root)) / 2300;
    if (t <= 0 || (drop < 0 && p.vy > -200 * k)) continue;
    const d = Math.abs(x - p.x);
    if (d < 360 * g.size * t && (!best || d < best.d)) best = { x, d };
  }
  return best && best.x;
}

export function think(g: Bash, p: Basher, mind: Mind, dt: number): void {
  const skill = SKILL[g.level.rules.bot] ?? SKILL[2];
  mind.wait -= dt;
  mind.hold -= dt;
  if (p.out || mind.wait > 0) return;
  mind.wait = skill.wait * (0.7 + g.roll() * 0.6);
  let [x, aim, jump, hit] = [0, 0, false, false];
  const say = (): void => {
    mind.jumps += Number(jump);
    mind.shots += Number(hit);
    if (p.input === IDLE) g.input(p.token, { ...IDLE, jumps: 0, shots: 0 });
    g.input(p.token, { x, jump: true, jumps: mind.jumps, aim, dir: null, controller: 1, trigger: mind.hold > 0, shots: mind.shots });
  };
  const foes = g.players.filter((q) => q !== p && !q.out && !q.disc);
  const foe = foes.sort((a, b) => distance(a, p) - distance(b, p))[0];
  if (p.disc) {
    if (p.disc.time < 1.5) jump = true;
    return say();
  }

  if (p.rope?.pull) mind.goal = { x: p.rope.x + p.rope.land * 50 * g.size, y: p.rope.y };
  // Ein geplanter Sprung wird zu Ende gebracht, solange noch etwas in Reserve ist.
  const bound = mind.goal !== null && !p.ground && p.fly <= 0 && (mind.goal.y > p.y || !p.doubled || p.hooks > 0);
  // Über dem Abgrund zählt nur die Rettung: hinsteuern, noch einmal springen, dann der Haken.
  if (!bound && !p.ground && g.overAbyss(p) && p.fly <= 0) {
    const safe = landing(g, p);
    const home = safe ?? mind.goal?.x ?? g.level.platforms.filter((f) => Math.max(f.a.y, f.b.y) < g.abyss - 20)
      .map((f) => ({ x: Math.min(f.b.x - 24 * g.size, Math.max(f.a.x + 24 * g.size, p.x)), f }))
      .sort((a, b) => Math.hypot(a.x - p.x, yAt(a.f, a.x) - p.y) - Math.hypot(b.x - p.x, yAt(b.f, b.x) - p.y))[0]?.x ?? p.x;
    x = Math.sign((p.vy < 0 ? mind.goal?.x ?? home : home) - p.x) || p.dir;
    if (safe === null && g.roll() < skill.save) {
      if (!p.doubled && p.vy > -60) jump = true;
      else if (p.hooks > 0 && p.vy > 0) mind.hold = 0.35;
    }
    return say();
  }
  if (p.ground) mind.goal = null;
  const glide = (): void => {
    if (!mind.goal) return;
    x = Math.abs(mind.goal.x - p.x) < 12 ? 0 : Math.sign(mind.goal.x - p.x);
    // Zu tief für das Ziel: zweiter Sprung, zur Not der Haken.
    if (mind.goal.y < p.y + RADIUS * g.size && p.vy > -60) {
      if (!p.doubled) jump = true;
      else if (p.hooks > 0 && p.vy > 100 && g.roll() < skill.save) mind.hold = 0.35;
    }
  };
  if (!foe) {
    glide();
    return say();
  }

  const [dx, dy] = [foe.x - p.x, foe.y - p.y];
  const d = Math.hypot(dx, dy);
  const near = Math.abs(dx) < 105 * g.size && Math.abs(dy) < 60 * g.size;
  const over = Math.abs(dx) < 60 * g.size && dy < -40 * g.size && dy > -120 * g.size;
  const under = !p.ground && Math.abs(dx) < 45 * g.size && dy > 50 * g.size && dy < 330 * g.size && !g.overAbyss(p);
  if (near || over || under) {
    x = Math.sign(dx) * 0.5;
    if (foe.shield <= 0 && p.rest <= 0 && g.roll() < skill.hit) {
      hit = true;
      if (over) aim = -1;
      else if (under) aim = 1;
      else if (g.roll() < skill.tricks * 0.5) aim = g.roll() < 0.5 ? -1 : 1;
    } else if (g.roll() < 0.08) [x, jump] = [-x, true];
    // Nicht über die eigene Kante laufen, um zuzuschlagen.
    if (p.ground && ((x > 0 && p.ground.b.x - p.x < 40 * g.size) || (x < 0 && p.x - p.ground.a.x < 40 * g.size))) x = 0.05 * Math.sign(x);
    return say();
  }
  if (p.ground && d < 520 * g.size && p.hooks > 0 && p.hookWait <= 0 && foe.shield <= 0 && g.roll() < skill.tricks * 0.12 && g.grab({ ...p, dir: dx > 0 ? 1 : -1, input: { ...p.input, aim: Math.atan2(dy, Math.abs(dx)) / (Math.PI / 2) } })?.foe) {
    [x, aim] = [Math.sign(dx) * 0.3, Math.atan2(dy, Math.abs(dx)) / (Math.PI / 2)];
    mind.hold = 0.35;
    return say();
  }

  if (!p.ground) {
    glide();
    return say();
  }
  const prize = g.drops.find((q) => q.on && q.kind !== 'bomb' && distance(q, p) < 420 * g.size);
  const goal: Vec2 = prize ?? foe;
  const to = below(g, goal);
  const here = p.ground;
  const step = to && to !== here ? route(g, here, to) : null;
  if (step) {
    const off = step.way.from - p.x;
    if (Math.abs(off) < 24 * g.size) {
      const { a, b } = step.next;
      const inner = Math.min(16 * g.size, (b.x - a.x) / 2);
      mind.goal = { x: Math.min(b.x - inner, Math.max(a.x + inner, step.way.to)), y: yAt(step.next, step.way.to) };
      x = Math.sign(mind.goal.x - p.x);
      if (step.way.how === 'drop') [x, aim, jump, mind.goal] = [0, 1, true, null];
      else jump = yAt(step.next, step.way.to) < p.y + RADIUS * g.size - 8 || Math.abs(step.way.to - step.way.from) > 60;
    } else x = Math.sign(off) * Math.min(1, 0.35 + Math.abs(off) / 160);
  } else {
    // Auf demselben Brett entgegenlaufen, ohne es zu verlassen; ein flüchtender Gegner wird nicht in den Abgrund verfolgt.
    const aimX = Math.min(here.b.x - 30 * g.size, Math.max(here.a.x + 30 * g.size, goal.x));
    const off = aimX - p.x;
    x = Math.abs(off) < 12 ? 0.02 * Math.sign(dx) : Math.sign(off) * Math.min(1, 0.3 + Math.abs(off) / 140);
    // Lang genug freie Bahn: Anlauf nehmen und rammen.
    if (Math.abs(dx) < 210 * g.size && Math.abs(dy) < 40 && p.dash > 0.42 && g.roll() < skill.hit) hit = true;
    if (g.roll() < 0.03) jump = true;
  }
  say();
}
