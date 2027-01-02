import { contains, type Vec2 } from '../geometry';
import type { ControllerId, Phase } from '../net/protocol';
import { crossing, FIGURE_RADIUS, isClear, nearestOn, within, yAt, type Level, type Platform } from './level';
import type { SkinId } from './skins';
import { Machines, type PowerId, type World } from './machines';

export const PLAYER_STYLES = [
  { name: 'Gelb', color: '#ffd23c' },
  { name: 'Türkis', color: '#2ee6d6' },
  { name: 'Pink', color: '#ff5fb0' },
  { name: 'Grün', color: '#7dff5a' },
];
export const nameOf = (p: Player): string => p.name || PLAYER_STYLES[p.style].name;
/** Kennung des Computergegners. */
export const BOT = 'bot';
export const MAX_PLAYERS = PLAYER_STYLES.length;
export const RADIUS = FIGURE_RADIUS;

const GRAVITY = 2300;
export const JUMP_SPEED = 960;
const RUN_SPEED = 430;

export interface Player {
  token: string;
  /** Selbst gewählter Name, leer an der Tastatur und beim Computer. */
  name: string;
  /** Farbe und gewähltes Aussehen. */
  style: number;
  skin: SkinId;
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
  power: { id: PowerId; time: number } | null;
  /** Zweiter Sprung in der Luft ist schon verbraucht. */
  airJump: boolean;
  /** Berührte Wand: ihre Seite, und wie lange der Absprung noch zählt. */
  wall: { side: number; time: number } | null;
  /** Seite des letzten Wandsprungs. Erst die Gegenseite oder der Boden erlaubt den nächsten. */
  lastWall: number;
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

export type Effect = 'star' | 'stomp' | 'burn' | 'portal' | 'jump' | 'win' | 'shot' | 'hit' | 'boom' | 'pickup' | 'out' | 'turn'
  | 'wreck' | 'zap' | 'block' | 'build' | 'revive' | 'alarm' | 'swing' | 'smash' | 'crash' | 'slam' | 'snap' | 'rope';
export interface GameEvent<P extends Player = Player> { type: Effect; x: number; y: number; player: P | null }

/** Gemeinsame Grundlage der Spiele: Mitspieler, Laufen, Springen, Plattformen, Portale und Rundenablauf. */
export abstract class Arena<P extends Player = Player> {
  players: P[] = [];
  phase: Phase = 'lobby';
  timer = 0;
  /** Angehalten: Nichts bewegt sich, auch die Uhren stehen. */
  paused = false;
  /** Was jeder in dieser Runde geschafft hat, je Kennung. Welche Werte zählen, steht in `GAME_STATS`. */
  marks = new Map<string, Record<string, number>>();
  /** Gespielte Sekunden dieser Runde ohne Countdown und Pausen. */
  protected elapsed = 0;
  winner: P | null = null;
  events: GameEvent<P>[] = [];

  /**
   * Alle spielen gemeinsam gegen Maschinen: Dann gewinnen oder verlieren alle zusammen, und Runden allein zählen voll.
   * Das Ende meldet das Ereignis `win`, verloren ohne `player`.
   */
  readonly coop: boolean = false;
  /** Allein spielt man in diesem Spiel gegen den Computer. */
  protected withBot = false;
  /** Elemente aus dem Level spielen mit. */
  protected withMachines = true;
  /** Mitspieler sind Gegner; nur dann bremst die Zeitlupe sie. */
  protected rivals = true;
  machines: Machines<P> | null = null;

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
  /** Ein Element trifft eine Figur. */
  protected abstract harm(p: P, damage: number, vx: number, vy: number): void;
  /** Meldet, ob es etwas aufzufüllen gab. */
  protected heal(_p: P, _amount: number): boolean { return false; }
  protected giveWeapon(_p: P): boolean { return false; }
  protected giveShield(p: P, seconds: number): void { p.safe = Math.max(p.safe, seconds); }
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
    this.machines = null;
    this.players.forEach((p) => { p.ground = null; });
    this.relocate();
  }

  join(token: string): P | null {
    const known = this.players.find((p) => p.token === token);
    if (known) return known;
    const style = PLAYER_STYLES.findIndex((_, i) => !this.players.some((p) => p.style === i));
    if (style < 0) return null;
    const player = this.create({
      token, name: '', style, skin: token === BOT ? 'android' : 'soldier', x: 0, y: 0, vx: 0, vy: 0, dir: 1, ground: null, air: 1, wanted: 1, stunned: 0, portalWait: 0, safe: 0,
      loose: 0, out: false, score: 0, input: IDLE, rtt: 0, power: null, airJump: false, wall: null, lastWall: 0,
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
    // Wer in der Pause drückt, soll danach nicht losspringen oder schießen.
    if (this.paused) return;
    if (last.jumps >= 0 && next.jumps > last.jumps) this.pressed(p);
    if (last.shots >= 0 && next.shots > last.shots) this.fire(p);
  }

  pause(on: boolean): void {
    this.paused = on && (this.phase === 'countdown' || this.phase === 'play');
  }

  start(): void {
    if (this.phase !== 'lobby' || !this.players.length) return;
    if (this.withBot && this.level.rules.bot > 0 && this.players.length === 1) this.join(BOT);
    this.phase = 'countdown';
    this.timer = 3;
    this.winner = null;
    this.elapsed = 0;
    this.marks = new Map(this.players.map((p) => [p.token, {}]));
    this.prepare();
    this.machines = null;
    this.players.forEach((p) => { p.score = 0; p.power = null; this.spawn(p); });
  }

  /** Meldet einen Wert für die Statistik; gezählt wird nur in der laufenden Runde. */
  protected mark(p: P, key: string, n = 1): void {
    if (this.phase !== 'play') return;
    const own = this.marks.get(p.token) ?? {};
    own[key] = (own[key] ?? 0) + n;
    this.marks.set(p.token, own);
  }

  toLobby(): void {
    this.phase = 'lobby';
    this.paused = false;
    this.players = this.players.filter((p) => p.token !== BOT);
    this.machines = null;
    this.reset();
  }

  protected win(p: P): void {
    this.phase = 'won';
    this.timer = 7;
    this.winner = p;
    this.emit('win', p);
  }

  protected spawn(p: P): void {
    const { level, size } = this;
    const r = RADIUS * size;
    const free = (v: { x: number; y: number }): boolean => isClear(level.solids, v.x, v.y, r * 0.65) && !this.burns(v.x, v.y);
    const starts = level.elements.filter((e) => e.type === 'start').map((e) => ({ x: e.x, y: e.y - r })).filter(free);
    // Startplatz ohne Lava und Möbel suchen, sonst käme man nie los.
    const floors = level.platforms.filter((f) => f.floor && !f.small && !level.lost.platforms.includes(f));
    const places = (floors.length ? floors : level.platforms)
      .flatMap((f) => Array.from({ length: 20 }, (_, i) => {
        const x = f.a.x + ((f.b.x - f.a.x) * (((p.style + 1) * 4 + i) % 20 + 0.5)) / 20;
        return { x, y: yAt(f, x) - r };
      }));
    const at = starts.length ? starts[p.style % starts.length] : places.find(free) ?? places[0];
    p.x = at.x;
    p.y = at.y;
    p.safe = 1;
    p.vx = 0;
    p.vy = 0;
    p.ground = null;
    p.power = null;
  }

  protected burns(x: number, y: number): boolean {
    const feet = { x, y: y + RADIUS * this.size * 1.2 };
    return this.level.lava.some((z) => contains(z.outline, { x, y }) || contains(z.outline, feet));
  }

  /** Rechnet in festen kleinen Schritten, damit Sprünge bei jeder Bildrate gleich hoch sind. */
  update(seconds: number): void {
    if (this.paused) return;
    // Der kleine Abzug hält es bei 60 Hz bei zwei Schritten, sonst wechselt es durch Rundung zwischen zwei und drei.
    const steps = Math.max(1, Math.ceil(Math.min(seconds, 0.1) * 120 - 0.05));
    for (let i = 0; i < steps; i++) this.step(Math.min(seconds, 0.1) / steps);
  }

  private step(dt: number): void {
    this.timer = Math.max(0, this.timer - dt);
    if (this.phase === 'play') this.elapsed += dt;
    if (this.phase === 'countdown' && this.timer === 0) {
      this.phase = 'play';
      this.begin();
    } else if (this.phase === 'won' && this.timer === 0) {
      this.toLobby();
    }
    if (this.withMachines) {
      this.machines ??= new Machines(this.world());
      this.machines.update(dt, this.phase !== 'countdown' && this.phase !== 'won');
    }
    const slower = this.players.filter((p) => this.rivals && !p.out && p.power?.id === 'slow');
    for (const p of this.players) {
      if (p.power && (p.power.time -= dt) <= 0) p.power = null;
      if (!p.out) this.movePlayer(p, slower.some((q) => q !== p) ? dt * 0.5 : dt);
    }
    this.tick(dt);
  }

  private world(): World<P> {
    return {
      level: this.level, size: this.size, players: () => this.players, random: this.random,
      harm: (p, damage, vx, vy) => this.harm(p, damage, vx * Math.sqrt(this.size), vy * Math.sqrt(this.size)),
      heal: (p, amount) => this.heal(p, amount),
      arm: (p) => this.giveWeapon(p),
      shield: (p, seconds) => this.giveShield(p, seconds),
      blast: (x, y, radius, damage) => this.blast(x, y, radius, damage, null),
      spark: (type, x, y, player) => this.events.push({ type, x, y, player: player ?? null }),
    };
  }

  /** Ob zwischen zwei Punkten nichts Festes steht. */
  protected sees(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    return this.level.edges.every((e) => crossing(a, b, e) === null);
  }

  /** Explosion: trifft Figuren und Elemente im Umkreis, aber nicht durch Möbel hindurch. */
  protected blast(x: number, y: number, radius: number, damage: number, owner: P | null): void {
    const reach = radius * Math.sqrt(this.size);
    this.events.push({ type: 'boom', x, y, player: owner });
    for (const p of this.players) {
      if (p.out) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > reach + RADIUS * this.size || !this.sees({ x, y }, p)) continue;
      const force = 1 - 0.6 * Math.min(1, d / reach);
      const n = Math.max(1, d);
      this.harm(p, damage * force * (p === owner ? 0.5 : 1), ((p.x - x) / n) * 850 * force, ((p.y - y) / n) * 600 * force - 420 * force);
    }
    this.machines?.hit(x, y, reach * 0.8, damage);
  }

  /** Schiebt eine Figur aus festen Möbeln heraus. Oberkanten übernimmt die Standprüfung. */
  private collide(p: P, stood: boolean): void {
    const r = RADIUS * this.size * 0.9;
    const push = (nx: number, ny: number, by: number): void => {
      p.x += nx * by;
      p.y += ny * by;
      const v = p.vx * nx + p.vy * ny;
      if (v < 0) {
        p.vx -= v * nx;
        p.vy -= v * ny;
      }
    };
    for (const s of this.level.solids) {
      const { box } = s;
      if (!s.field && (p.x < box.x - r || p.x > box.x + box.w + r || p.y < box.y - r || p.y > box.y + box.h + r)) continue;
      if (within(s, p)) {
        let best = { d: Infinity, x: 0, y: 0, n: { x: 0, y: -1 } };
        for (const e of s.edges) {
          const q = nearestOn(e.a, e.b, p);
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < best.d) best = { d, x: q.x, y: q.y, n: e.n };
        }
        push(best.n.x, best.n.y, best.d + r / 0.9);
        continue;
      }
      for (const e of s.edges) {
        if (e.top) continue;
        const q = nearestOn(e.a, e.b, p);
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d >= r || d < 1e-6) continue;
        const ny = (p.y - q.y) / d;
        // Beim Laufen über eine Kante hinweg soll die Ecke nicht bremsen.
        if (stood && ny < -0.5) continue;
        if (Math.abs(ny) < 0.35) p.wall = { side: Math.sign(p.x - q.x), time: 0.14 };
        push((p.x - q.x) / d, ny, r - d);
      }
    }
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
    const wish = go * RUN_SPEED * this.level.rules.speed * size * (p.power?.id === 'speed' ? 1.5 : 1);
    const grip = p.loose > 0 ? 1.5 : p.ground ? 14 : 7;
    if (free) p.vx += (wish - p.vx) * Math.min(1, grip * dt);
    if (Math.abs(go) > 0.1) p.dir = go > 0 ? 1 : -1;

    if (p.air < 0.09) [p.airJump, p.lastWall] = [false, 0];
    if (p.wall && (p.wall.time -= dt) <= 0) p.wall = null;
    const kick = !frozen && p.air >= 0.09 && p.wall && p.wall.side !== p.lastWall ? p.wall.side : 0;
    if (kick && p.wanted < 0.12) {
      p.vy = -JUMP_SPEED * 0.92 * Math.sqrt(size * this.level.rules.jump);
      p.vx = kick * RUN_SPEED * 1.15 * size;
      Object.assign(p, { loose: 0.16, wanted: 1, wall: null, lastWall: kick, dir: kick });
      this.emit('jump', p);
    }
    const second = p.power?.id === 'double' && !p.airJump && p.air >= 0.09;
    if (!frozen && p.wanted < 0.12 && (p.air < 0.09 || second)) {
      p.airJump = second;
      p.vy = -JUMP_SPEED * Math.sqrt(size * this.level.rules.jump);
      p.ground = null;
      p.air = 1;
      p.wanted = 1;
      this.emit('jump', p);
    }
    // Kurz tippen springt niedrig, halten springt hoch.
    const cut = p.vy < 0 && !p.input.jump && p.loose === 0 ? 2.2 : 1;
    const before = p.y + r;
    const oldX = p.x;
    if (free && !frozen && p.power?.id === 'jet' && p.input.jump && p.air > 0.2) p.vy = Math.max(-520 * Math.sqrt(size), p.vy - GRAVITY * 1.9 * dt);
    if (free) p.vy = Math.min(1500, p.vy + GRAVITY * cut * dt);
    // An der Wand rutscht man langsam, solange man dagegen drückt.
    if (free && p.wall && p.vy > 0 && go * p.wall.side < -0.3) p.vy = Math.min(p.vy, 190 * size);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Ein einzelner Schritt darf nie durch ein dünnes Brett reichen.
    const far = Math.hypot(p.x - oldX, p.y + r - before);
    if (far > r * 0.8) {
      p.x = oldX + ((p.x - oldX) * r * 0.8) / far;
      p.y = before - r + ((p.y + r - before) * r * 0.8) / far;
    }
    this.collide(p, p.ground !== null);

    // Plattformen halten nur von oben; von unten springt man hindurch.
    const wasOn = p.ground;
    p.ground = null;
    if (p.vy >= 0) {
      let best = Infinity;
      for (const f of [...level.platforms, ...(this.machines?.boards ?? [])]) {
        if (p.x < f.a.x - r * 0.4 || p.x > f.b.x + r * 0.4) continue;
        const clampX = (x: number): number => Math.min(f.b.x, Math.max(f.a.x, x));
        const now = yAt(f, clampX(p.x));
        const then = yAt(f, clampX(oldX));
        const stick = f === wasOn ? 6 * size + Math.abs(now - then) : 0;
        // Wer um eine Ecke rutscht, kommt mit den Füßen etwas zu tief an und soll trotzdem landen.
        if (before <= then + Math.max(1.5, r * 0.14) + stick && p.y + r >= now - stick && now < best) {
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
    if (p.y > level.height + 200 || !Number.isFinite(p.x + p.y)) this.spawn(p);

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
