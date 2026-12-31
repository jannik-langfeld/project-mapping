import type { Vec2 } from '../geometry';
import { Arena, BOT, IDLE, RADIUS, type Player } from './arena';
import { crossing, isClear, yAt } from './level';

export type ShellId = 'normal' | 'triple' | 'big' | 'bouncy';
export const SHELLS: Record<ShellId, { name: string; color: string; count: number; radius: number }> = {
  normal: { name: 'Granate', color: '#ffffff', count: Infinity, radius: 105 },
  triple: { name: 'Dreierschuss', color: '#ffe14a', count: 2, radius: 80 },
  big: { name: 'Riesenbombe', color: '#ff5a3c', count: 1, radius: 215 },
  bouncy: { name: 'Springball', color: '#7dff9a', count: 2, radius: 105 },
};
const ORDER = Object.keys(SHELLS) as ShellId[];

const FUEL = 330;
const SPEED = 1450;
const GRAVITY = 900;
const MIN_ANGLE = -0.2;
const MAX_ANGLE = 1.54;
const CHARGE_TIME = 1.7;

export interface Tank extends Player {
  lives: number;
  /** Neigung des Rohrs über der Waagerechten, im Bogenmaß. */
  angle: number;
  fuel: number;
  shell: ShellId;
  stock: Record<ShellId, number>;
  /** 0 bis 1 während des Aufladens, sonst null. */
  charge: number | null;
  /** Kraft und Flugbahn des letzten Schusses, um sich heranzutasten. */
  lastPower: number;
  lastTrail: Vec2[];
}
export interface Shell { id: ShellId; x: number; y: number; vx: number; vy: number; age: number; bounces: number; owner: Tank; main: boolean }

/** Panzerschlacht: Reihum fahren, zielen, schießen. Der letzte Panzer gewinnt. */
export class Tanks extends Arena<Tank> {
  readonly id = 'tanks';
  protected withBot = true;
  /** Reihum gespielt würden Elemente nur stören, hier zählen allein die Flächen. */
  protected withMachines = false;
  shells: Shell[] = [];
  /** Beschleunigung nach rechts (positiv) oder links. */
  wind = 0;
  active: Tank | null = null;
  turnTime = 0;
  private stage: 'aim' | 'fly' | 'settle' = 'aim';
  private settle = 0;
  /** Restliche Fahrzeit des Computers und ob er in diesem Zug schon gefahren ist. */
  private drive = 0;
  private moved = false;
  private plan: { angle: number; power: number; dir: 1 | -1; wait: number } | null = null;

  protected create(base: Player): Tank {
    return {
      ...base, lives: this.phase === 'lobby' ? this.level.rules.tankLives : 0, out: this.phase !== 'lobby', angle: 0.7, fuel: 0,
      shell: 'normal', stock: this.fullStock(), charge: null, lastPower: 0, lastTrail: [],
    };
  }

  private fullStock(): Record<ShellId, number> {
    return Object.fromEntries(ORDER.map((id) => [id, SHELLS[id].count])) as Record<ShellId, number>;
  }

  protected prepare(): void {
    this.reset();
  }

  protected reset(): void {
    this.shells = [];
    this.active = null;
    this.plan = null;
    for (const p of this.players) {
      Object.assign(p, { lives: this.level.rules.tankLives, out: false, angle: 0.7, shell: 'normal', stock: this.fullStock(), charge: null, lastPower: 0, lastTrail: [] });
    }
  }

  protected begin(): void {
    this.nextTurn();
  }

  /** Verteilt die Panzer möglichst weit auseinander auf die Möbel. */
  protected spawn(p: Tank): void {
    super.spawn(p);
    const r = RADIUS * this.size;
    const spots = this.level.platforms
      .filter((f) => !f.helper && !f.small && f.b.x - f.a.x > r * 3)
      .flatMap((f) => (f.floor ? [0.1, 0.3, 0.5, 0.7, 0.9] : [0.25, 0.75]).map((k) => {
        const x = f.a.x + (f.b.x - f.a.x) * k;
        return { x, y: yAt(f, x) - r, bonus: f.floor ? 0 : 250 };
      }))
      .filter((s) => isClear(this.level.solids, s.x, s.y, r * 0.65) && !this.burns(s.x, s.y));
    const others = this.players.filter((q) => q !== p && !q.out);
    const rate = (s: Vec2 & { bonus: number }): number =>
      s.bonus + Math.min(900, ...others.map((q) => Math.hypot(q.x - s.x, q.y - s.y))) + this.random() * 80;
    const best = spots.map((s) => ({ s, v: rate(s) })).sort((a, b) => b.v - a.v)[0];
    if (best) Object.assign(p, { x: best.s.x, y: best.s.y });
    p.dir = p.x < this.level.width / 2 ? 1 : -1;
  }

  private nextTurn(): void {
    const alive = this.players.filter((p) => p.lives > 0);
    if (alive.length <= 1) {
      if (alive[0]) this.win(alive[0]);
      else this.toLobby();
      return;
    }
    const from = this.active ? this.active.style : -1;
    const order = [...alive].sort((a, b) => a.style - b.style);
    const next = order.find((p) => p.style > from) ?? order[0];
    this.active = next;
    this.stage = 'aim';
    this.turnTime = this.level.rules.turn;
    this.wind = Math.round((this.random() * 2 - 1) * 5 * this.level.rules.wind) * 36;
    this.plan = null;
    this.drive = 0;
    this.moved = false;
    if (next.token === BOT) next.input = IDLE;
    next.fuel = FUEL * this.size;
    next.charge = null;
    this.emit('turn', next);
  }

  leave(token: string): void {
    const wasActive = this.active?.token === token;
    super.leave(token);
    if (this.phase !== 'play') return;
    if (wasActive && this.stage === 'aim') this.nextTurn();
    else if (this.players.filter((p) => p.lives > 0).length <= 1) this.nextTurn();
  }

  private aiming = (p: Tank): boolean => this.phase === 'lobby' || (this.phase === 'play' && this.stage === 'aim' && this.active === p);

  /** Gefahren wird nur im eigenen Zug und mit begrenztem Sprit. */
  protected steering(p: Tank): number {
    if (!this.aiming(p) || p.charge !== null) return 0;
    if (Math.abs(p.input.x) > 0.1) p.dir = p.input.x > 0 ? 1 : -1;
    return this.phase === 'lobby' || p.fuel > 0 ? p.input.x * 0.36 : 0;
  }

  protected pressed(p: Tank): void {
    if (!this.aiming(p) || p.charge !== null) return;
    let i = ORDER.indexOf(p.shell);
    do i = (i + 1) % ORDER.length;
    while (p.stock[ORDER[i]] <= 0);
    p.shell = ORDER[i];
  }

  protected harm(): void {}

  protected burn(p: Tank): void {
    this.emit('burn', p);
    this.damage(p, 1);
    if (!p.out) this.spawn(p);
  }

  private damage(p: Tank, lives: number, by: Tank | null = null): void {
    this.emit('hit', p);
    if (this.phase !== 'play') return;
    p.lives = Math.max(0, p.lives - lives);
    if (p.lives) return;
    p.out = true;
    p.charge = null;
    this.emit('out', p);
    if (by && by !== p) this.mark(by, 'kills');
  }

  private launch(p: Tank, power: number): void {
    const v = { x: Math.cos(p.angle) * p.dir, y: -Math.sin(p.angle) };
    const speed = SPEED * (0.15 + 0.85 * power);
    const spread = p.shell === 'triple' ? [-0.09, 0, 0.09] : [0];
    for (const a of spread) {
      const d = { x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) };
      this.shells.push({
        id: p.shell, x: p.x + v.x * RADIUS * 1.6 * this.size, y: p.y - RADIUS * 0.3 * this.size + v.y * RADIUS * 1.6 * this.size,
        vx: d.x * speed, vy: d.y * speed, age: 0, bounces: p.shell === 'bouncy' ? 3 : 0, owner: p, main: a === 0,
      });
    }
    p.lastPower = power;
    p.lastTrail = [];
    p.charge = null;
    if (this.phase === 'play' && --p.stock[p.shell] <= 0) p.shell = 'normal';
    this.emit('shot', p);
    if (this.phase === 'play') this.stage = 'fly';
  }

  protected tick(dt: number): void {
    for (const p of this.players) if (!p.out) this.handle(p, dt);
    this.shells = this.shells.filter((s) => this.fly(s, dt));
    if (this.phase !== 'play') return;
    if (this.stage === 'aim') {
      this.think(dt);
      this.turnTime -= dt;
      if (this.active?.out || this.turnTime <= 0) this.nextTurn();
    } else if (this.stage === 'fly' && !this.shells.length) {
      this.stage = 'settle';
      this.settle = 1.3;
    } else if (this.stage === 'settle') {
      this.settle -= dt;
      if (this.settle <= 0) this.nextTurn();
    }
  }

  private handle(p: Tank, dt: number): void {
    if (!this.aiming(p) || p.token === BOT) return;
    if (p.ground) p.fuel = Math.max(0, p.fuel - Math.abs(p.vx) * dt);
    const { dir, aim, controller } = p.input;
    let target: number | null = null;
    if (dir) {
      if (Math.abs(dir.x) > 0.05) p.dir = dir.x > 0 ? 1 : -1;
      target = Math.atan2(-dir.y, Math.abs(dir.x));
    }
    const next = target !== null ? p.angle + (target - p.angle) * (1 - Math.exp(-dt / 0.06))
      : controller === 1 ? p.angle - aim * Math.abs(aim) * 1.1 * dt : p.angle;
    p.angle = Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, next));
    if (p.input.trigger) {
      p.charge = Math.min(1, (p.charge ?? 0) + dt / CHARGE_TIME);
    } else if (p.charge !== null) {
      // Ein versehentlicher Tipp soll den Zug nicht kosten.
      if (p.charge > 0.08) this.launch(p, p.charge);
      p.charge = null;
    }
  }

  /** Nächste Lage eines Geschosses; dient dem Flug und der Vorausberechnung des Computers. */
  private advance(s: { x: number; y: number; vx: number; vy: number }, dt: number): void {
    s.vx += this.wind * dt;
    s.vy += GRAVITY * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }

  /** Feste Möbel halten alles auf, dünne Bretter nur fallende Geschosse. Oben und seitlich darf es aus dem Spielfeld fliegen. */
  private lands(from: Vec2, s: { x: number; y: number; vy: number }): { x: number; y: number; n: Vec2 } | null {
    let best: { t: number; a: Vec2; b: Vec2 } | null = null;
    for (const e of this.level.edges) {
      if (e.rim || (s.vy <= 0 && !('n' in e))) continue;
      const t = crossing(from, s, e);
      if (t !== null && (!best || t < best.t)) best = { t, a: e.a, b: e.b };
    }
    if (!best) return null;
    const { t, a, b } = best;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: from.x + (s.x - from.x) * t, y: from.y + (s.y - from.y) * t, n: { x: (b.y - a.y) / len, y: -(b.x - a.x) / len } };
  }

  private fly(s: Shell, dt: number): boolean {
    const from = { x: s.x, y: s.y };
    s.age += dt;
    this.advance(s, dt);
    if (s.main && s.owner.lastTrail.length < s.age * 20) s.owner.lastTrail.push(from);
    const hit = this.players.find((p) => !p.out && (p !== s.owner || s.age > 0.4) && Math.hypot(p.x - s.x, p.y - s.y) < RADIUS * 1.25 * this.size);
    if (hit) {
      this.explode(s, hit);
      return false;
    }
    const land = this.lands(from, s);
    if (land) {
      s.x = land.x + land.n.x * 2;
      s.y = land.y + land.n.y * 2;
      if (s.bounces-- > 0) {
        const v = s.vx * land.n.x + s.vy * land.n.y;
        s.vx = (s.vx - 2 * v * land.n.x) * 0.78;
        s.vy = (s.vy - 2 * v * land.n.y) * 0.78;
        return true;
      }
      this.explode(s, null);
      return false;
    }
    return s.x > -500 && s.x < this.level.width + 500 && s.y < this.level.height + 60 && s.age < 12;
  }

  /** Volltreffer kosten zwei Leben, nahe Einschläge eines. */
  private explode(s: Shell, direct: Tank | null): void {
    const radius = SHELLS[s.id].radius * Math.sqrt(this.size);
    this.events.push({ type: 'boom', x: s.x, y: s.y, player: s.owner });
    for (const p of this.players) {
      if (p.out) continue;
      const d = Math.hypot(p.x - s.x, p.y - s.y);
      if (p !== direct && (d > radius || !this.sees(s, p))) continue;
      const n = Math.max(1, d);
      p.vx += ((p.x - s.x) / n) * 380;
      p.vy -= 330;
      p.loose = 0.4;
      p.ground = null;
      if (p === direct && p !== s.owner) this.mark(s.owner, 'direct');
      this.damage(p, p === direct && s.id !== 'triple' ? 2 : 1, s.owner);
    }
  }

  /** Der Computer probiert Schüsse im Kopf durch und nimmt den besten, mit etwas Zittern. */
  private think(dt: number): void {
    const bot = this.active;
    if (bot?.token !== BOT || !bot.ground) return;
    if (this.drive > 0) {
      this.drive -= dt;
      if (this.drive <= 0) bot.input = IDLE;
      return;
    }
    if (!this.plan) {
      const target = this.players.filter((p) => p !== bot && !p.out).sort((a, b) => a.lives - b.lives)[0];
      if (!target) return;
      let best = { angle: 0.8, power: 0.6, dir: bot.dir, miss: Infinity };
      for (let i = 0; i < 240; i++) {
        const dir = (this.random() < 0.85 ? Math.sign(target.x - bot.x) || 1 : bot.dir) as 1 | -1;
        const angle = 0.15 + this.random() * 1.35;
        const power = 0.15 + this.random() * 0.85;
        const miss = this.guess(bot, target, dir, angle, power);
        if (miss < best.miss) best = { angle, power, dir, miss };
      }
      // Versperrt ein Möbel jeden Weg, erst ein Stück fahren und neu überlegen.
      if (best.miss > 130 * this.size && !this.moved) {
        this.moved = true;
        this.drive = 0.8 + this.random() * 1.2;
        bot.input = { ...IDLE, x: this.random() < 0.5 ? -1 : 1 };
        return;
      }
      const shaky = [1, 2.4, 1, 0.3][this.level.rules.bot];
      this.plan = { angle: best.angle + (this.random() - 0.5) * 0.09 * shaky, power: Math.min(1, best.power * (1 + (this.random() - 0.5) * 0.1 * shaky)), dir: best.dir, wait: 0.8 };
    }
    const { plan } = this;
    bot.dir = plan.dir;
    const turn = plan.angle - bot.angle;
    bot.angle += Math.sign(turn) * Math.min(Math.abs(turn), 1.1 * dt);
    if (Math.abs(turn) > 0.01 || (plan.wait -= dt) > 0) return;
    bot.charge = Math.min(plan.power, (bot.charge ?? 0) + dt / CHARGE_TIME);
    if (bot.charge >= plan.power) this.launch(bot, plan.power);
  }

  private guess(p: Tank, target: Tank, dir: 1 | -1, angle: number, power: number): number {
    const speed = SPEED * (0.15 + 0.85 * power);
    const s = { x: p.x, y: p.y, vx: Math.cos(angle) * dir * speed, vy: -Math.sin(angle) * speed };
    let best = Infinity;
    for (let i = 0; i < 300; i++) {
      const from = { x: s.x, y: s.y };
      this.advance(s, 1 / 60);
      const d = Math.hypot(target.x - s.x, target.y - s.y);
      if (d < RADIUS * this.size) return 0;
      best = Math.min(best, d);
      if (this.lands(from, s)) return d;
      if (s.y > this.level.height + 60) return d + 100;
    }
    return best + 200;
  }
}
