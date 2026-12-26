import { contains, type Vec2 } from '../geometry';
import type { Phase } from '../net/protocol';
import { yAt, type Level, type Platform } from './level';

export const PLAYER_STYLES = [
  { name: 'Gelb', color: '#ffd23c' },
  { name: 'Türkis', color: '#2ee6d6' },
  { name: 'Pink', color: '#ff5fb0' },
  { name: 'Grün', color: '#7dff5a' },
];
export const MAX_PLAYERS = PLAYER_STYLES.length;
export const STARS_TO_WIN = 5;
export const RADIUS = 26;

const GRAVITY = 2300;
const JUMP_SPEED = 960;
const RUN_SPEED = 430;

export interface Player {
  token: string;
  style: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: 1 | -1;
  ground: Platform | null;
  /** Zeit seit dem letzten Bodenkontakt: Ein knapp verspäteter Sprung zählt noch. */
  air: number;
  /** Zeit seit dem letzten Drücken: Ein knapp zu früher Sprung zählt auch. */
  wanted: number;
  stunned: number;
  portalWait: number;
  /** Kurzer Schutz nach dem Start. */
  safe: number;
  score: number;
  input: { x: number; jump: boolean; count: number };
  rtt: number;
}

export type GameEvent = { type: 'star' | 'stomp' | 'burn' | 'portal' | 'jump' | 'win'; x: number; y: number; player: Player };

export class Climb {
  players: Player[] = [];
  phase: Phase = 'lobby';
  timer = 0;
  star: Vec2 | null = null;
  winner: Player | null = null;
  events: GameEvent[] = [];
  private starOn: Platform | null = null;

  constructor(public level: Level, public size: number, private random: () => number = Math.random) {}

  setLevel(level: Level, size: number): void {
    this.level = level;
    this.size = size;
    this.players.forEach((p) => { p.ground = null; });
    if (this.star) this.placeStar();
  }

  join(token: string): Player | null {
    const known = this.players.find((p) => p.token === token);
    if (known) return known;
    const style = PLAYER_STYLES.findIndex((_, i) => !this.players.some((p) => p.style === i));
    if (style < 0) return null;
    const player: Player = {
      token, style, x: 0, y: 0, vx: 0, vy: 0, dir: 1, ground: null, air: 1, wanted: 1, stunned: 0, portalWait: 0, safe: 0,
      score: 0, input: { x: 0, jump: false, count: -1 }, rtt: 0,
    };
    this.players.push(player);
    this.spawn(player);
    return player;
  }

  leave(token: string): void {
    this.players = this.players.filter((p) => p.token !== token);
    if (!this.players.length) this.toLobby();
  }

  input(token: string, x: number, jump: boolean, count: number): void {
    const p = this.players.find((q) => q.token === token);
    if (!p) return;
    if (p.input.count >= 0 && count > p.input.count) p.wanted = 0;
    p.input = { x, jump, count };
  }

  start(): void {
    if (this.phase !== 'lobby' || !this.players.length) return;
    this.phase = 'countdown';
    this.timer = 3;
    this.winner = null;
    this.star = null;
    this.players.forEach((p) => { p.score = 0; this.spawn(p); });
  }

  toLobby(): void {
    this.phase = 'lobby';
    this.star = null;
    this.starOn = null;
  }

  private spawn(p: Player): void {
    p.y = this.level.height - 14 - RADIUS * this.size;
    // Startplatz ohne Lava suchen, sonst käme man nie los.
    const places = Array.from({ length: 20 }, (_, i) => (this.level.width * (((p.style + 1) * 4 + i) % 20 + 0.5)) / 20);
    p.x = places.find((x) => !this.burns(x, p.y)) ?? places[0];
    p.safe = 1;
    p.vx = 0;
    p.vy = 0;
    p.ground = null;
  }

  private burns(x: number, y: number): boolean {
    const feet = { x, y: y + RADIUS * this.size * 1.2 };
    return this.level.lava.some((z) => contains(z.outline, { x, y }) || contains(z.outline, feet));
  }

  private placeStar(): void {
    const options = this.level.platforms.filter((p) => p !== this.starOn && !p.floor);
    // Echte Möbel zählen mehr als ergänzte Stufen, und oben mehr als unten.
    const weights = options.map((p) => (p.helper ? 0.4 : 2) * (1.2 - Math.min(p.a.y, p.b.y) / this.level.height));
    let r = this.random() * weights.reduce((a, b) => a + b, 0);
    let at = 0;
    while (at < options.length - 1 && (r -= weights[at]) > 0) at++;
    this.starOn = options[at] ?? this.level.platforms[0];
    const { a, b } = this.starOn;
    const x = Math.min(this.level.width - 40, Math.max(40, a.x + (b.x - a.x) * (0.15 + 0.7 * this.random())));
    this.star = { x, y: Math.max(40, yAt(this.starOn, x) - 62 * this.size) };
  }

  /** Rechnet in festen kleinen Schritten, damit Sprünge bei jeder Bildrate gleich hoch sind. */
  update(seconds: number): void {
    const steps = Math.max(1, Math.ceil(Math.min(seconds, 0.1) * 120));
    for (let i = 0; i < steps; i++) this.step(Math.min(seconds, 0.1) / steps);
  }

  private step(dt: number): void {
    this.timer = Math.max(0, this.timer - dt);
    if (this.phase === 'countdown' && this.timer === 0) {
      this.phase = 'play';
      this.placeStar();
    } else if (this.phase === 'won' && this.timer === 0) {
      this.toLobby();
    }
    for (const p of this.players) this.movePlayer(p, dt);
    this.collidePlayers();
  }

  private emit(type: GameEvent['type'], player: Player): void {
    this.events.push({ type, x: player.x, y: player.y, player });
  }

  private movePlayer(p: Player, dt: number): void {
    const { level, size } = this;
    const r = RADIUS * size;
    const frozen = this.phase === 'countdown' || p.stunned > 0;
    p.stunned = Math.max(0, p.stunned - dt);
    p.portalWait = Math.max(0, p.portalWait - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.wanted += dt;
    p.air += dt;

    const wish = frozen ? 0 : p.input.x * RUN_SPEED * size;
    const grip = p.ground ? 14 : 7;
    p.vx += (wish - p.vx) * Math.min(1, grip * dt);
    if (Math.abs(p.input.x) > 0.1 && !frozen) p.dir = p.input.x > 0 ? 1 : -1;

    if (!frozen && p.wanted < 0.12 && p.air < 0.09) {
      p.vy = -JUMP_SPEED * Math.sqrt(size);
      p.ground = null;
      p.air = 1;
      p.wanted = 1;
      this.emit('jump', p);
    }
    // Kurz tippen springt niedrig, halten springt hoch.
    const cut = p.vy < 0 && !p.input.jump ? 2.2 : 1;
    const before = p.y + r;
    const oldX = p.x;
    p.vy = Math.min(1500, p.vy + GRAVITY * cut * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < r || p.x > level.width - r) {
      p.x = Math.min(level.width - r, Math.max(r, p.x));
      p.vx = 0;
    }

    // Plattformen halten nur von oben; von unten springt man hindurch.
    const wasOn = p.ground;
    p.ground = null;
    if (p.vy >= 0) {
      let best = Infinity;
      for (const f of level.platforms) {
        if (p.x < f.a.x - r * 0.4 || p.x > f.b.x + r * 0.4) continue;
        const clampX = (x: number): number => Math.min(f.b.x, Math.max(f.a.x, x));
        const now = yAt(f, clampX(p.x));
        const then = yAt(f, clampX(oldX));
        const stick = f === wasOn ? 6 * size + Math.abs(now - then) : 0;
        if (before <= then + 1.5 + stick && p.y + r >= now - stick && now < best) {
          best = now;
          p.ground = f;
        }
      }
      if (p.ground) {
        p.y = best - r;
        p.vy = 0;
        p.air = 0;
      }
    }
    if (p.y > level.height + 200) this.spawn(p);

    const at = { x: p.x, y: p.y };
    const portal = level.portals.length > 1 && p.portalWait === 0 ? level.portals.findIndex((z) => contains(z.outline, at)) : -1;
    if (portal >= 0) {
      this.emit('portal', p);
      const exit = level.portals[(portal + 1) % level.portals.length];
      p.x = exit.center.x;
      p.y = exit.center.y;
      p.vy = -500 * Math.sqrt(size);
      p.ground = null;
      p.portalWait = 1.2;
      this.emit('portal', p);
    }
    if (p.safe === 0 && this.burns(p.x, p.y)) {
      this.emit('burn', p);
      this.spawn(p);
      p.stunned = 0.8;
    }
    if (this.phase === 'play' && this.star && Math.hypot(p.x - this.star.x, p.y - this.star.y) < r + 26 * size) {
      p.score++;
      this.emit('star', p);
      if (p.score >= STARS_TO_WIN) {
        this.phase = 'won';
        this.timer = 7;
        this.winner = p;
        this.star = null;
        this.emit('win', p);
      } else {
        this.placeStar();
      }
    }
  }

  /** Wer jemandem auf den Kopf springt, hüpft weiter; der andere ist kurz benommen. */
  private collidePlayers(): void {
    const r = RADIUS * this.size;
    for (const a of this.players) {
      for (const b of this.players) {
        if (a === b || Math.hypot(a.x - b.x, a.y - b.y) > r * 1.8) continue;
        if (a.vy > 120 && a.y < b.y - r * 0.7 && b.stunned === 0) {
          a.vy = -JUMP_SPEED * 0.75 * Math.sqrt(this.size);
          a.ground = null;
          b.stunned = 0.7;
          this.emit('stomp', b);
        } else if (a.style < b.style && Math.abs(a.y - b.y) < r) {
          const push = (a.x < b.x ? -1 : 1) * r * 0.06;
          a.x += push;
          b.x -= push;
        }
      }
    }
  }
}
