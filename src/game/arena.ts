import { contains, type Vec2 } from '../geometry';
import type { ControllerId, Phase } from '../net/protocol';
import { yAt, type Level, type Platform } from './level';

export const PLAYER_STYLES = [
  { name: 'Gelb', color: '#ffd23c' },
  { name: 'Türkis', color: '#2ee6d6' },
  { name: 'Pink', color: '#ff5fb0' },
  { name: 'Grün', color: '#7dff5a' },
];
/** Kennung des Computergegners. */
export const BOT = 'bot';
export const MAX_PLAYERS = PLAYER_STYLES.length;
export const RADIUS = 26;

const GRAVITY = 2300;
export const JUMP_SPEED = 960;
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
  /** Kurz nach einem Stoß trägt der Schwung, statt dass die Figur sofort bremst. */
  loose: number;
  /** Gerade nicht im Spiel. */
  out: boolean;
  input: Controls;
  rtt: number;
}

export interface Controls {
  /** Laufrichtung von -1 bis 1. */
  x: number;
  jump: boolean;
  /** Zahl der Sprünge und Schüsse seit dem Beitritt; nur Erhöhungen zählen. */
  jumps: number;
  /** Zielen nach oben (-1) bis unten (1). */
  aim: number;
  /** Freie Zielrichtung mit Länge 1; geht vor `aim`. */
  dir: Vec2 | null;
  controller: ControllerId;
  trigger: boolean;
  shots: number;
}
export const IDLE: Controls = { x: 0, jump: false, jumps: -1, aim: 0, dir: null, controller: 1, trigger: false, shots: -1 };

export type Effect = 'star' | 'stomp' | 'burn' | 'portal' | 'jump' | 'win' | 'shot' | 'hit' | 'boom' | 'pickup' | 'out' | 'turn';
export interface GameEvent<P extends Player = Player> { type: Effect; x: number; y: number; player: P }

/** Gemeinsame Grundlage der Spiele: Mitspieler, Laufen, Springen, Plattformen, Portale und Rundenablauf. */
export abstract class Arena<P extends Player = Player> {
  players: P[] = [];
  phase: Phase = 'lobby';
  timer = 0;
  winner: P | null = null;
  events: GameEvent<P>[] = [];

  /** Allein spielt man in diesem Spiel gegen den Computer. */
  protected withBot = false;

  constructor(public level: Level, public size: number, protected random: () => number = Math.random) {}

  /** Ergänzt, was ein Spiel zusätzlich je Figur braucht. */
  protected abstract create(base: Player): P;
  /** Runde vorbereiten, noch vor dem Countdown. */
  protected abstract prepare(): void;
  /** Countdown ist abgelaufen. */
  protected begin(): void {}
  /** Aufräumen bei der Rückkehr in die Lobby. */
  protected reset(): void {}
  protected abstract tick(dt: number): void;
  protected abstract burn(p: P): void;
  protected fire(_p: P): void {}
  protected pressed(p: P): void {
    p.wanted = 0;
  }
  /** Gewünschtes Tempo von -1 bis 1. */
  protected steering(p: P): number {
    return p.input.x;
  }
  /** Eigene Bewegung statt Laufen und Schwerkraft, zum Beispiel am Enterhaken. */
  protected carried(_p: P, _dt: number): boolean {
    return false;
  }

  /** Die Karte hat sich während des Spiels geändert. */
  protected relocate(): void {}

  setLevel(level: Level, size: number): void {
    this.level = level;
    this.size = size;
    this.players.forEach((p) => { p.ground = null; });
    this.relocate();
  }

  join(token: string): P | null {
    const known = this.players.find((p) => p.token === token);
    if (known) return known;
    const style = PLAYER_STYLES.findIndex((_, i) => !this.players.some((p) => p.style === i));
    if (style < 0) return null;
    const player = this.create({
      token, style, x: 0, y: 0, vx: 0, vy: 0, dir: 1, ground: null, air: 1, wanted: 1, stunned: 0, portalWait: 0, safe: 0,
      loose: 0, out: false, score: 0, input: IDLE, rtt: 0,
    });
    this.players.push(player);
    this.spawn(player);
    return player;
  }

  leave(token: string): void {
    this.players = this.players.filter((p) => p.token !== token);
    if (this.players.every((p) => p.token === BOT)) this.toLobby();
  }

  input(token: string, next: Controls): void {
    const p = this.players.find((q) => q.token === token);
    if (!p) return;
    const last = p.input;
    p.input = next;
    if (last.jumps >= 0 && next.jumps > last.jumps) this.pressed(p);
    if (last.shots >= 0 && next.shots > last.shots) this.fire(p);
  }

  start(): void {
    if (this.phase !== 'lobby' || !this.players.length) return;
    if (this.withBot && this.players.length === 1) this.join(BOT);
    this.phase = 'countdown';
    this.timer = 3;
    this.winner = null;
    this.prepare();
    this.players.forEach((p) => { p.score = 0; this.spawn(p); });
  }

  toLobby(): void {
    this.phase = 'lobby';
    this.players = this.players.filter((p) => p.token !== BOT);
    this.reset();
  }

  protected win(p: P): void {
    this.phase = 'won';
    this.timer = 7;
    this.winner = p;
    this.emit('win', p);
  }

  protected spawn(p: P): void {
    p.y = this.level.height - 14 - RADIUS * this.size;
    // Startplatz ohne Lava suchen, sonst käme man nie los.
    const places = Array.from({ length: 20 }, (_, i) => (this.level.width * (((p.style + 1) * 4 + i) % 20 + 0.5)) / 20);
    p.x = places.find((x) => !this.burns(x, p.y)) ?? places[0];
    p.safe = 1;
    p.vx = 0;
    p.vy = 0;
    p.ground = null;
  }

  protected burns(x: number, y: number): boolean {
    const feet = { x, y: y + RADIUS * this.size * 1.2 };
    return this.level.lava.some((z) => contains(z.outline, { x, y }) || contains(z.outline, feet));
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
      this.begin();
    } else if (this.phase === 'won' && this.timer === 0) {
      this.toLobby();
    }
    for (const p of this.players) if (!p.out) this.movePlayer(p, dt);
    this.tick(dt);
  }

  protected emit(type: Effect, player: P, x = player.x, y = player.y): void {
    this.events.push({ type, x, y, player });
  }

  private movePlayer(p: P, dt: number): void {
    const { level, size } = this;
    const r = RADIUS * size;
    const frozen = this.phase === 'countdown' || p.stunned > 0;
    p.stunned = Math.max(0, p.stunned - dt);
    p.portalWait = Math.max(0, p.portalWait - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.wanted += dt;
    p.air += dt;

    p.loose = Math.max(0, p.loose - dt);
    const free = !this.carried(p, dt);

    const go = frozen ? 0 : this.steering(p);
    const wish = go * RUN_SPEED * size;
    const grip = p.loose > 0 ? 1.5 : p.ground ? 14 : 7;
    if (free) p.vx += (wish - p.vx) * Math.min(1, grip * dt);
    if (Math.abs(go) > 0.1) p.dir = go > 0 ? 1 : -1;

    if (!frozen && p.wanted < 0.12 && p.air < 0.09) {
      p.vy = -JUMP_SPEED * Math.sqrt(size);
      p.ground = null;
      p.air = 1;
      p.wanted = 1;
      this.emit('jump', p);
    }
    // Kurz tippen springt niedrig, halten springt hoch.
    const cut = p.vy < 0 && !p.input.jump && p.loose === 0 ? 2.2 : 1;
    const before = p.y + r;
    const oldX = p.x;
    if (free) p.vy = Math.min(1500, p.vy + GRAVITY * cut * dt);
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
    if (p.safe === 0 && this.burns(p.x, p.y)) this.burn(p);
  }
}
