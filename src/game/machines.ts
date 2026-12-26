import { distance, type Vec2 } from '../geometry';
import type { ElementType, Placed } from './catalog';
import { infoOf } from './catalog';
import { crossing, FIGURE_RADIUS, isClear, LIFT_WIDTH, liftTop, yAt, type Level, type Platform } from './level';

/** Was ein Element über eine Figur wissen muss. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ground: Platform | null;
  out: boolean;
  loose: number;
  portalWait: number;
  power: { id: PowerId; time: number } | null;
}
/** Was Elemente im Spiel bewirken können. */
export interface World<P extends Body> {
  level: Level;
  size: number;
  players: () => P[];
  random: () => number;
  harm(p: P, damage: number, vx: number, vy: number): void;
  heal(p: P, amount: number): boolean;
  arm(p: P): boolean;
  shield(p: P, seconds: number): void;
  blast(x: number, y: number, radius: number, damage: number): void;
  spark(type: 'hit' | 'pickup', x: number, y: number, p?: P): void;
}

export type PowerId = 'double' | 'jet' | 'ghost' | 'speed' | 'slow' | 'rapid';
export const POWERS: Record<PowerId, { name: string; color: string; icon: string; time: number }> = {
  double: { name: 'Doppelsprung', color: '#8dff5a', icon: '⇈', time: 14 },
  jet: { name: 'Jetpack', color: '#ff9a3c', icon: '▲', time: 9 },
  ghost: { name: 'Unsichtbar', color: '#c9b3ff', icon: '◌', time: 9 },
  speed: { name: 'Turbo', color: '#ffe14a', icon: '»', time: 10 },
  slow: { name: 'Zeitlupe für andere', color: '#7fd4ff', icon: '◷', time: 7 },
  rapid: { name: 'Schnellfeuer', color: '#ff5a7a', icon: '⁂', time: 9 },
};
const POWER_IDS = Object.keys(POWERS) as PowerId[];

export interface Machine extends Placed {
  /** Heimatplatz, zu dem bewegliche Elemente gehören. */
  home: Vec2;
  /** Laufende Zeit und Zeit bis zur nächsten Aktion. */
  age: number;
  wait: number;
  hp: number;
  /** Sekunden bis zur Rückkehr, wenn zerstört oder verbraucht. */
  gone: number;
  /** Blickwinkel, Ausdehnung oder Vorrat, je nach Element. */
  aim: number;
  reach: number;
  on: boolean;
  dir: 1 | -1;
  board: Platform | null;
  power: PowerId;
  flash: number;
}
export interface Bolt { x: number; y: number; vx: number; vy: number; bomb: boolean; age: number; damage: number }

/** Halbe Größe für Treffer durch Schüsse. */
const SIZE: Partial<Record<ElementType, number>> = { turret: 30, heli: 46, robot: 28, spider: 28, drone: 22, barrel: 30, mine: 14 };

/** Lässt die Elemente eines Levels leben. Läuft im Beamerfenster in denselben festen Schritten wie das Spiel. */
export class Machines<P extends Body> {
  list: Machine[] = [];
  bolts: Bolt[] = [];
  /** Bewegliche Bretter: Aufzüge und Bröckelbretter. */
  boards: Platform[] = [];

  constructor(private world: World<P>) {
    this.reset();
  }

  reset(): void {
    const { level, size, random } = this.world;
    this.bolts = [];
    this.boards = [];
    this.list = level.elements.map((e) => {
      const m: Machine = {
        ...e, home: { x: e.x, y: e.y }, age: random() * 2, wait: 1.5 + random(), hp: e.set.hp ?? 1, gone: 0, aim: Math.atan2(e.n.y, e.n.x),
        reach: 0, on: true, dir: e.flip ? -1 : 1, board: null, power: this.pickPower(e), flash: 0,
      };
      if (e.type === 'lift' || e.type === 'crumble') {
        const half = (LIFT_WIDTH / 2) * size * e.set.size;
        m.board = { a: { x: e.x - half, y: e.y }, b: { x: e.x + half, y: e.y } };
        this.boards.push(m.board);
        if (e.type === 'lift') m.reach = liftTop(level.solids, e.x, e.y, size, e.set.reach, size * e.set.size);
      }
      if (e.type === 'laser') m.reach = this.ray(e, e.n, 2600);
      if (e.type === 'heal') m.reach = 1;
      return m;
    });
  }

  private pickPower = (m: Placed): PowerId => POWER_IDS[m.type === 'powers' && m.set.which ? m.set.which - 1 : Math.floor(this.world.random() * POWER_IDS.length)];

  private ray(from: Vec2, n: Vec2, reach: number): number {
    const a = { x: from.x + n.x * 6, y: from.y + n.y * 6 };
    const b = { x: from.x + n.x * reach, y: from.y + n.y * reach };
    return this.world.level.edges.reduce((best, e) => Math.min(best, (crossing(a, b, e) ?? 1) * reach), reach);
  }

  private sees(a: Vec2, b: Vec2): boolean {
    return this.world.level.edges.every((e) => crossing(a, b, e) === null);
  }

  private nearest(m: Vec2, reach: number, mustSee = true): P | null {
    let best: P | null = null;
    let d = reach;
    for (const p of this.world.players()) {
      if (p.out || p.power?.id === 'ghost') continue;
      const v = distance(p, m);
      if (v < d && (!mustSee || this.sees({ x: m.x, y: m.y }, p))) [best, d] = [p, v];
    }
    return best;
  }

  /** Ein Schuss oder eine Explosion trifft Elemente im Umkreis. Meldet, ob etwas getroffen wurde. */
  hit(x: number, y: number, r: number, damage: number): boolean {
    let any = false;
    for (const m of this.list) {
      const size = this.world.size * m.set.size;
      const half = SIZE[m.type];
      if (!half || m.gone > 0) continue;
      const lift = m.type === 'barrel' || m.type === 'robot' || m.type === 'turret' || m.type === 'mine' ? half * size : 0;
      if (Math.hypot(m.x + m.n.x * lift - x, m.y + m.n.y * lift - y) > r + half * size) continue;
      any = true;
      m.hp -= damage;
      m.flash = 0.15;
      if (m.hp <= 0) this.destroy(m);
    }
    return any;
  }

  private destroy(m: Machine): void {
    const { blast, spark } = this.world;
    const size = this.world.size * m.set.size;
    m.gone = m.set.back;
    const y = m.y + m.n.y * 24 * size;
    if (m.type === 'barrel') blast(m.x, y, m.set.radius, m.set.damage);
    else if (m.type === 'mine') blast(m.x, y, m.set.radius, m.set.damage);
    else for (let i = 0; i < 4; i++) spark('hit', m.x, y);
  }

  update(dt: number, active: boolean): void {
    for (const m of this.list) {
      m.flash = Math.max(0, m.flash - dt);
      if (m.gone > 0) {
        m.gone -= dt;
        if (m.gone > 0) continue;
        Object.assign(m, { hp: m.set.hp ?? 1, x: m.home.x, y: m.home.y, gone: 0, wait: 1.5, power: this.pickPower(m) });
      }
      m.age += dt;
      m.wait -= dt;
      if (active || m.board) this.run(m, dt);
    }
    if (active) this.bolts = this.bolts.filter((b) => this.fly(b, dt));
  }

  private run(m: Machine, dt: number): void {
    const { world } = this;
    const { level } = world;
    const { set } = m;
    const size = world.size * set.size;
    const k = Math.sqrt(world.size);
    const r = FIGURE_RADIUS * world.size;
    const alive = world.players().filter((p) => !p.out);
    /** Figuren, deren Mitte höchstens so weit von einem Punkt über der Kante entfernt ist. */
    const close = (reach: number, up = 0): P[] => {
      const x = m.x + m.n.x * up * size;
      const y = m.y + m.n.y * up * size;
      return alive.filter((p) => Math.hypot(p.x - x, p.y - y) < reach * size + r);
    };
    const throwUp = (p: P, vx: number, vy: number, loose = 0.4): void => {
      Object.assign(p, { vx: vx * k, vy: vy * k, ground: null, loose });
    };
    switch (m.type) {
      case 'trampoline':
        for (const p of alive) if (Math.abs(p.x - m.x) < 46 * size && Math.abs(p.y + r - m.y) < 16 * size && p.vy >= 0) {
          throwUp(p, p.vx / k, -1420 * Math.sqrt(set.power), 0.25);
          m.flash = 0.2;
        }
        break;
      case 'lift': {
        const board = m.board!;
        const range = m.home.y - m.reach;
        const phase = (m.age * 110 * world.size * set.speed) / Math.max(1, range);
        // Sanft hin und her, an beiden Enden kurz langsamer.
        const y = m.home.y - range * (0.5 - 0.5 * Math.cos(phase * Math.PI));
        board.a.y = board.b.y = m.y = y;
        break;
      }
      case 'crumble': {
        const board = m.board!;
        if (m.on && m.aim <= 0 && alive.some((p) => p.ground === board)) m.aim = set.hold;
        else if (m.aim > 0) {
          m.aim -= dt;
          if (m.aim > 0) break;
          m.on = !m.on;
          if (!m.on) m.aim = set.back;
          this.boards = this.boards.filter((b) => b !== board);
          if (m.on) this.boards.push(board);
          else alive.forEach((p) => { if (p.ground === board) p.ground = null; });
        }
        break;
      }
      case 'conveyor':
        for (const p of alive) if (p.ground && Math.abs(p.x - m.x) < 110 * size && Math.abs(p.y + r - m.y) < 14 * size) {
          const x = p.x + m.dir * 210 * world.size * set.speed * dt;
          if (isClear(level.solids, x, p.y, r * 0.65)) p.x = x;
        }
        break;
      case 'fan':
        for (const p of alive) {
          const dx = p.x - m.x;
          const dy = p.y - m.y;
          const along = dx * m.n.x + dy * m.n.y;
          const off = Math.abs(dx * m.n.y - dy * m.n.x);
          if (along < 0 || along > set.reach * size || off > 55 * size || !this.sees({ x: m.x + m.n.x * 4, y: m.y + m.n.y * 4 }, p)) continue;
          const speed = p.vx * m.n.x + p.vy * m.n.y;
          const push = Math.max(0, 560 * k * Math.sqrt(set.power) - speed) * 9 * Math.max(1, set.power) * dt;
          p.vx += m.n.x * push;
          p.vy += m.n.y * push;
          p.loose = Math.max(p.loose, 0.1);
          if (m.n.y < -0.5) p.ground = null;
        }
        break;
      case 'cannon': {
        const p = close(16, 26)[0];
        if (p && m.wait <= 0) {
          m.aim = 0.45;
          m.wait = 1.6;
        }
        if (m.aim > 0 && m.aim < 1) {
          const inside = close(30, 26);
          inside.forEach((q) => Object.assign(q, { x: m.x, y: m.y - 30 * size, vx: 0, vy: 0 }));
          m.aim -= dt;
          if (m.aim <= 0) {
            inside.forEach((q) => throwUp(q, m.dir * Math.cos((set.angle * Math.PI) / 180) * 1560 * set.power, -Math.sin((set.angle * Math.PI) / 180) * 1550 * set.power, 0.9));
            m.flash = 0.25;
          }
        } else m.aim = 0;
        break;
      }
      case 'bumper':
        for (const p of close(34)) {
          const d = Math.max(1, distance(p, m));
          throwUp(p, ((p.x - m.x) / d) * 900 * set.power, ((p.y - m.y) / d) * 900 * set.power - 120, 0.35);
          m.flash = 0.2;
        }
        break;
      case 'heal':
        if (m.wait <= 0 && !m.on) [m.on, m.reach] = [true, 1];
        if (m.on) for (const p of close(34, 26)) if (world.heal(p, 26 * dt)) {
          m.reach -= (26 * dt) / set.amount;
          if (m.reach <= 0) [m.on, m.wait, m.reach] = [false, set.back, 0];
        }
        break;
      case 'arsenal':
      case 'shield':
      case 'powers': {
        if (m.wait > 0) break;
        const p = close(18, 34)[0];
        if (!p) break;
        if (m.type === 'arsenal' && !world.arm(p)) break;
        if (m.type === 'shield') world.shield(p, set.time);
        if (m.type === 'powers') {
          p.power = { id: m.power, time: POWERS[m.power].time };
          m.power = this.pickPower(m);
        }
        m.wait = set.back;
        world.spark('pickup', p.x, p.y, p);
        break;
      }
      case 'turret': {
        const at = { x: m.x + m.n.x * 30 * size, y: m.y + m.n.y * 30 * size };
        const p = this.nearest(at, set.reach * k);
        if (!p) break;
        const want = Math.atan2(p.y - at.y, p.x - at.x);
        const turn = Math.atan2(Math.sin(want - m.aim), Math.cos(want - m.aim));
        m.aim += Math.sign(turn) * Math.min(Math.abs(turn), (3.3 / Math.min(1.5, set.rate)) * dt);
        if (m.wait > 0 || Math.abs(turn) > 0.12) break;
        m.wait = set.rate;
        m.flash = 0.1;
        const dir = { x: Math.cos(m.aim), y: Math.sin(m.aim) };
        this.bolts.push({ x: at.x + dir.x * 26 * size, y: at.y + dir.y * 26 * size, vx: dir.x * 620 * k, vy: dir.y * 620 * k, bomb: false, age: 0, damage: set.damage });
        break;
      }
      case 'heli':
      case 'drone': {
        const heli = m.type === 'heli';
        const p = this.nearest(m, heli ? 1400 : 700, !heli);
        const goal = p ? { x: p.x, y: heli ? m.home.y + Math.sin(m.age * 1.7) * 16 : p.y } : { x: m.home.x, y: m.home.y + Math.sin(m.age * 1.7) * 16 };
        const speed = (heli ? 150 : 120) * k * set.speed;
        const dx = goal.x - m.x;
        const dy = goal.y - m.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const step = Math.min(d, speed * dt);
        const half = (heli ? 40 : 20) * size;
        if (isClear(level.solids, m.x + (dx / d) * step, m.y, half)) m.x += (dx / d) * step;
        if (isClear(level.solids, m.x, m.y + (dy / d) * step, half)) m.y += (dy / d) * step;
        if (Math.abs(dx) > 4) m.dir = dx > 0 ? 1 : -1;
        if (heli && p && m.wait <= 0 && Math.abs(dx) < 90 * size && p.y > m.y) {
          m.wait = set.rate;
          this.bolts.push({ x: m.x, y: m.y + 40 * size, vx: m.dir * 40, vy: 60, bomb: true, age: 0, damage: set.damage });
        }
        if (!heli) for (const q of close(16)) {
          world.harm(q, set.damage, ((q.x - m.x) / Math.max(1, distance(q, m))) * 520, -320);
          m.hp = 0;
          this.destroy(m);
          break;
        }
        break;
      }
      case 'robot': {
        const under = level.platforms.find((f) => m.x >= f.a.x - 2 && m.x <= f.b.x + 2 && Math.abs(yAt(f, m.x) - m.y) < 10 * size);
        if (under) {
          const x = m.x + m.dir * 85 * world.size * set.speed * dt;
          if (x < under.a.x + 20 * size || x > under.b.x - 20 * size || Math.abs(x - m.home.x) > 420 * size) m.dir = m.x < Math.max(m.home.x - 419 * size, under.a.x + 21 * size) ? 1 : m.x > Math.min(m.home.x + 419 * size, under.b.x - 21 * size) ? -1 : (-m.dir as 1 | -1);
          else [m.x, m.y] = [x, yAt(under, x)];
        }
        for (const p of close(20, 24)) {
          // Von oben draufspringen schadet dem Roboter, nicht der Figur.
          if (p.vy > 150 && p.y < m.y - 44 * size) {
            throwUp(p, p.vx / k, -720, 0.1);
            m.hp -= 30;
            m.flash = 0.2;
            if (m.hp <= 0) this.destroy(m);
          } else world.harm(p, set.damage, Math.sign(p.x - m.x || 1) * 560, -330);
        }
        break;
      }
      case 'spider': {
        const depth = this.ray(m.home, { x: 0, y: 1 }, 1400) - 40 * size;
        const prey = m.wait <= 0 && alive.some((p) => p.power?.id !== 'ghost' && Math.abs(p.x - m.x) < 70 * size && p.y > m.home.y && p.y < m.home.y + depth + 60 * size);
        if (prey && !m.on) m.on = true;
        const y = m.on ? Math.min(m.home.y + depth, m.y + 900 * k * set.speed * dt) : Math.max(m.home.y, m.y - 170 * k * set.speed * dt);
        if (m.on && y >= m.home.y + depth) [m.on, m.wait] = [false, 2];
        m.y = y;
        for (const p of close(20, 20)) {
          world.harm(p, set.damage, Math.sign(p.x - m.x || 1) * 480, -200);
          if (m.on) [m.on, m.wait] = [false, 2];
        }
        break;
      }
      case 'spikes':
      case 'saw':
        if (m.type === 'saw') {
          const t = { x: -m.n.y, y: m.n.x };
          const off = Math.sin(m.age * 1.5 * set.speed) * set.way * world.size;
          const x = m.home.x + t.x * off;
          const y = m.home.y + t.y * off;
          // An Ecken und Nachbarmöbeln wartet die Säge, statt in der Luft weiterzufahren.
          if (level.edges.some((e) => crossing({ x: x + m.n.x * 8, y: y + m.n.y * 8 }, { x: x - m.n.x * 8, y: y - m.n.y * 8 }, e) !== null)) [m.x, m.y] = [x, y];
        }
        for (const p of alive) {
          const dx = p.x - m.x;
          const dy = p.y - m.y;
          const along = dx * m.n.x + dy * m.n.y;
          const off = Math.abs(dx * m.n.y - dy * m.n.x);
          if (along > -r && along < r + 26 * size && off < 46 * size) world.harm(p, set.damage, m.n.x * 520 + Math.sign(dx) * 160, m.n.y * 620);
        }
        break;
      case 'shock':
        m.on = m.age % (set.on + set.off) < set.on;
        if (m.on) for (const p of alive) if (Math.abs(p.x - m.x) < 95 * size && Math.abs(p.y + r - m.y) < 16 * size) world.harm(p, set.damage, (p.x < m.x ? -1 : 1) * 260, -420);
        break;
      case 'laser':
        m.on = m.age % (set.on + set.off) < set.on;
        if (m.on) for (const p of alive) {
          const along = (p.x - m.x) * m.n.x + (p.y - m.y) * m.n.y;
          const side = (p.x - m.x) * -m.n.y + (p.y - m.y) * m.n.x;
          if (along > 0 && along < m.reach && Math.abs(side) < r * Math.max(0.8, set.size)) world.harm(p, set.damage, -m.n.y * Math.sign(side || 1) * 460, -260);
        }
        break;
      case 'geyser':
        m.on = m.age % (set.on + set.off) < set.on;
        if (m.on) for (const p of alive) if (Math.abs(p.x - m.x) < 34 * size && p.y < m.y && p.y > m.y - 300 * size * set.power) {
          p.vy = Math.min(p.vy, -900 * k * Math.sqrt(set.power));
          p.ground = null;
          p.loose = Math.max(p.loose, 0.2);
        }
        break;
      case 'mine':
        if (m.wait <= 0 && close(26, 10).length) {
          m.hp = 0;
          this.destroy(m);
        }
        break;
      case 'gravity':
        for (const p of alive) if (distance(p, m) < set.reach * size) {
          p.vy = Math.max(-520 * k, p.vy - 2300 * (0.95 + 0.75 * set.power) * dt);
          p.loose = Math.max(p.loose, 0.05);
          if (p.vy < 0) p.ground = null;
        }
        break;
      case 'hole':
        for (const p of alive) {
          const d = distance(p, m);
          if (d > set.reach * size) continue;
          if (d < 46 * size) {
            const a = world.random() * Math.PI * 2;
            world.harm(p, set.damage, Math.cos(a) * 1100, -Math.abs(Math.sin(a)) * 900 - 200);
            p.loose = 0.7;
            continue;
          }
          const pull = 2600 * k * set.power * (1 - d / (set.reach * size)) * dt;
          p.vx += ((m.x - p.x) / d) * pull;
          p.vy += ((m.y - p.y) / d) * pull;
        }
        break;
      default:
    }
  }

  private fly(b: Bolt, dt: number): boolean {
    const { world } = this;
    const { size, level } = world;
    b.age += dt;
    if (b.bomb) b.vy += 1100 * dt;
    const from = { x: b.x, y: b.y };
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const end = (): boolean => {
      if (b.bomb) world.blast(from.x, from.y, 150, b.damage);
      return false;
    };
    if (level.edges.some((e) => crossing(from, b, e) !== null)) return end();
    for (const p of world.players()) {
      if (p.out || distance(p, b) > (FIGURE_RADIUS + 9) * size) continue;
      if (b.bomb) return end();
      const v = Math.hypot(b.vx, b.vy);
      world.harm(p, b.damage, (b.vx / v) * 320, (b.vy / v) * 200 - 120);
      return false;
    }
    return b.age < 5 && b.x > -60 && b.x < level.width + 60 && b.y < level.height + 60;
  }
}

/** Ob das Element beim Bearbeiten eine Richtung hat. */
export const canTurn = (type: ElementType): boolean => infoOf(type).turns === true;
