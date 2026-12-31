import { distance, type Vec2 } from '../geometry';
import { Arena, BOT, JUMP_SPEED, RADIUS, type Player } from './arena';
import { think, type Mind } from './bash-bot';
import { perches, stageOf, type Stage } from './bash-stage';
import { aimDirection } from './brawl';
import { crossing, isClear, yAt, type Level, type Platform } from './level';

/**
 * Körperbau einer Figur. Heute haben alle denselben; wählbare Figuren bekommen später eigene Werte,
 * alle Formeln rechnen schon damit.
 */
export interface Build { weight: number; power: number; speed: number; hooks: number }
export const BUILDS = { allround: { weight: 1, power: 1, speed: 1, hooks: 1 } } satisfies Record<string, Build>;

export type BlowKind = 'jab' | 'finish' | 'up' | 'sweep' | 'ram' | 'stomp';
interface Blow {
  /** Solange trifft der Schlag, danach braucht er `rest`, bis der nächste kommt. */
  time: number;
  rest: number;
  damage: number;
  /** Wucht ohne Schaden und wie sie je Prozent Schaden wächst. */
  power: number;
  growth: number;
  /** Flugrichtung des Getroffenen und Lage der Faust, beides nach vorn gedacht. */
  dir: Vec2;
  at: Vec2;
  reach: number;
}
export const BLOWS: Record<BlowKind, Blow> = {
  jab: { time: 0.13, rest: 0.17, damage: 8, power: 330, growth: 5.4, dir: { x: 0.86, y: -0.51 }, at: { x: 44, y: -2 }, reach: 40 },
  finish: { time: 0.16, rest: 0.3, damage: 12, power: 460, growth: 7, dir: { x: 0.84, y: -0.54 }, at: { x: 50, y: -4 }, reach: 48 },
  up: { time: 0.17, rest: 0.24, damage: 10, power: 470, growth: 6, dir: { x: 0.16, y: -0.99 }, at: { x: 12, y: -44 }, reach: 46 },
  sweep: { time: 0.15, rest: 0.24, damage: 7, power: 520, growth: 2.6, dir: { x: 0.3, y: -0.95 }, at: { x: 44, y: 16 }, reach: 40 },
  ram: { time: 0.26, rest: 0.42, damage: 13, power: 470, growth: 6.6, dir: { x: 0.9, y: -0.44 }, at: { x: 26, y: 0 }, reach: 42 },
  stomp: { time: 0.9, rest: 0.26, damage: 12, power: 420, growth: 5, dir: { x: 0.2, y: 0.98 }, at: { x: 0, y: 28 }, reach: 40 },
};

export type DropKind = 'hammer' | 'cool' | 'bomb';
export const DROPS: Record<DropKind, { name: string; color: string }> = {
  hammer: { name: 'Abrisshammer', color: '#ff9a3c' },
  cool: { name: 'Kühlung', color: '#5fd4ff' },
  bomb: { name: 'Bombe', color: '#ff4a5e' },
};
export interface Drop { kind: DropKind; x: number; y: number; vx: number; vy: number; on: boolean; fuse: number; by: Basher | null; age: number }

export interface Run { outs: number; far: number; damage: number; saves: number; falls: number }
export interface Basher extends Player {
  build: Build;
  /** Schaden in Prozent: je mehr, desto weiter fliegt man. */
  heat: number;
  lives: number;
  respawn: number;
  shield: number;
  /** Laufender Schlag. */
  blow: { kind: BlowKind; age: number; dir: 1 | -1; hit: Set<object> } | null;
  rest: number;
  /** Gemerkter Druck auf „Schlag“, zählt noch einen Moment. */
  wantsBlow: number;
  /** Treffer in Folge; der dritte wirft um. */
  chain: { n: number; time: number };
  /** Anlauf in Sekunden, ab `SPRINT` rennt die Figur. */
  dash: number;
  doubled: boolean;
  /** Fliegt nach einem Treffer und kann kaum steuern. */
  fly: number;
  /** Kurzer Stillstand beim Treffer, danach geht es mit `push` weiter. */
  freeze: number;
  push: Vec2;
  /** Tempo vor dem letzten Rechenschritt, um Aufprälle zu erkennen. */
  was: Vec2 | null;
  from: Vec2;
  held: number;
  hooks: number;
  hookWait: number;
  rope: { x: number; y: number; time: number; pull: boolean; foe: Basher | null; land: number } | null;
  /** Steht nach der Rückkehr auf der Schwebescheibe. */
  disc: { x: number; y: number; time: number } | null;
  hammer: number;
  hitBy: { player: Basher; time: number } | null;
  hurtWait: number;
  /** Drehung im Flug, nur fürs Auge. */
  spin: number;
  flash: number;
  trail: Vec2[];
  run: Run;
}
export interface Hold { x: number; y: number; land: number; foe: Basher | null }
/** Bilder, die kurz stehen bleiben: Stoßwelle, Strahl beim Rauswurf, Riss in der Energiewand. */
export interface Mark { kind: 'ring' | 'beam' | 'crack'; x: number; y: number; nx: number; ny: number; age: number; life: number; big: number; color: number }
/** Meldung an der Wand: wer wen wie weit hinausgeworfen hat. */
export interface News { by: Basher | null; who: Basher; far: number; age: number; n: number }

export const SPRINT = 0.42;
const HOLD = 0.23;
const BREAK = 900;
const FALL = 1900;
const HOOK_REACH = 600;
/** Stege halten drei Stöße aus und wachsen dann nach. */
const STEG_HP = 3;
const STEG_BACK = 8;
/** Die Figur ist rund 60 Pixel hoch und soll 1,80 m groß sein. */
export const METER = 33;
const fresh = (): Run => ({ outs: 0, far: 0, damage: 0, saves: 0, falls: 0 });

/** Abrissparty: Wer in den Abgrund fällt oder durch die Wand fliegt, verliert ein Leben. Der Letzte gewinnt. */
export class Bash extends Arena<Basher> {
  readonly id = 'bash';
  protected withBot = true;
  drops: Drop[] = [];
  traces: Mark[] = [];
  news: News | null = null;
  /** Beschädigte und gebrochene Stege. */
  cracks = new Map<Platform, { hp: number; gone: number; flash: number }>();
  /** Alles, worauf man stehen kann, wenn nichts gebrochen ist. */
  whole: Platform[] = [];
  /** Das Bild im Hintergrund, ohne die Stege: Die können brechen und werden einzeln gezeichnet. */
  scene: Level = this.level;
  /** Wie viele Sekunden die Schlussphase schon läuft, davor negativ. */
  surge = -Infinity;
  private nextDrop = 8;
  private slow = 0;
  private count = 0;
  private bombBy: Basher | null = null;
  mind: Mind = { wait: 0, goal: null, jumps: 0, shots: 0, hold: 0 };

  constructor(level: Level, size: number, random?: () => number) {
    super(stageOf(level, size), size, random);
    this.whole = this.level.platforms;
    this.scene = this.still();
  }

  private still = (): Level => ({ ...this.level, platforms: this.whole.filter((p) => !p.helper) });

  /** Zufall für den Computergegner, in Tests festgelegt wie der übrige. */
  roll = (): number => this.random();
  get stage(): Stage { return this.level as Stage; }
  /** Wurzel der Figurengröße: So bleiben Flüge bei jeder Größe im gleichen Verhältnis. */
  private get k(): number { return Math.sqrt(this.size); }
  /** Oberkante des Abgrunds. In der Schlussphase steigt er, aber nie über die obersten Plätze. */
  get abyss(): number {
    const { abyss } = this.stage;
    return this.surge <= 0 ? abyss : Math.max(this.crest, abyss - this.surge * 9);
  }
  private crest = 0;
  /** Schläge werden in der Schlussphase immer wuchtiger, damit jede Runde ein Ende findet. */
  get boost(): number { return this.surge <= 0 ? 1 : 1.25 + this.surge / 45; }

  setLevel(level: Level, size: number): void {
    super.setLevel(stageOf(level, size), size);
  }

  protected relocate(): void {
    this.whole = this.level.platforms;
    this.scene = this.still();
    this.cracks.clear();
    this.measure();
    for (const p of this.players) Object.assign(p, { rope: null, disc: null, blow: null });
    this.drops = [];
  }

  private measure(): void {
    const tops = this.whole.filter((p) => !p.small).map((p) => Math.max(p.a.y, p.b.y)).sort((a, b) => a - b);
    // Die obersten zwei Plätze bleiben immer trocken, und höher als bis zur Mitte steigt es nie.
    const { abyss, box } = this.stage;
    this.crest = Math.min(abyss, Math.max(box.y + (abyss - box.y) * 0.55, (tops[Math.min(1, tops.length - 1)] ?? 0) + 70 * this.size));
  }

  protected create(base: Player): Basher {
    return {
      ...base, build: BUILDS.allround, heat: 0, lives: this.phase === 'lobby' ? this.level.rules.bashLives : 0, out: this.phase !== 'lobby', respawn: 0, shield: 1.5,
      blow: null, rest: 0, wantsBlow: 0, chain: { n: 0, time: 0 }, dash: 0, doubled: false, fly: 0, freeze: 0, push: { x: 0, y: 0 }, was: null, from: { x: 0, y: 0 },
      held: 0, hooks: 1, hookWait: 0, rope: null, disc: null, hammer: 0, hitBy: null, hurtWait: 0, spin: 0, flash: 0, trail: [], run: fresh(),
    };
  }

  protected prepare(): void {
    this.clear();
    this.players.forEach((p) => {
      this.refresh(p);
      Object.assign(p, { lives: this.level.rules.bashLives, out: false, respawn: 0, run: fresh() });
    });
  }

  protected reset(): void {
    this.clear();
    this.players.forEach((p) => {
      this.refresh(p);
      Object.assign(p, { lives: this.level.rules.bashLives, out: false, respawn: 0 });
      this.spawn(p);
    });
  }

  private clear(): void {
    this.drops = [];
    this.traces = [];
    this.news = null;
    this.surge = -Infinity;
    this.nextDrop = 8;
    this.slow = 0;
    this.count = 0;
    this.level.platforms = this.whole;
    this.cracks.clear();
    this.measure();
    this.mind = { wait: 0, goal: null, jumps: 0, shots: 0, hold: 0 };
  }

  private refresh(p: Basher): void {
    Object.assign(p, {
      heat: 0, blow: null, rest: 0, chain: { n: 0, time: 0 }, dash: 0, doubled: false, fly: 0, freeze: 0, was: null, held: 0, hooks: p.build.hooks, hookWait: 0,
      rope: null, disc: null, hammer: 0, hitBy: null, hurtWait: 0, spin: 0, flash: 0, trail: [], stunned: 0, shield: 1.5,
    });
  }

  /** Startplätze möglichst weit weg von allen anderen. */
  protected spawn(p: Basher): void {
    const spots = perches(this.level, this.size, this.abyss);
    const starts = this.level.elements.filter((e) => e.type === 'start').map((e) => ({ x: e.x, y: e.y - RADIUS * this.size }));
    const others = this.players.filter((q) => q !== p && !q.out);
    // Beim gemeinsamen Start zählt nur, wer schon seinen neuen Platz hat.
    const set = this.phase === 'countdown' ? others.filter((q) => q.style < p.style) : others;
    const mid = this.level.box.x + this.level.box.w / 2;
    const lonely = (v: Vec2): number => (set.length ? Math.min(...set.map((q) => distance(q, v))) : Math.min(600, Math.abs(v.x - mid)));
    const all = starts.length > 1 ? starts : spots;
    const at = all.length ? all.reduce((a, b) => (lonely(b) > lonely(a) ? b : a)) : { x: mid, y: this.abyss - 200 * this.size };
    Object.assign(p, { x: at.x, y: at.y, vx: 0, vy: 0, ground: null, power: null, safe: 1, dir: at.x > mid ? -1 : 1 });
  }

  /** Zurück ins Spiel auf einer Schwebescheibe, die man selbst verlässt. */
  private comeBack(p: Basher): void {
    this.refresh(p);
    p.out = false;
    this.spawn(p);
    const y = Math.max(this.level.box.y + 60 * this.size, p.y - 190 * this.size);
    p.disc = { x: p.x, y, time: 2.4 };
    p.y = y;
    p.shield = 9;
  }

  update(seconds: number): void {
    // Der entscheidende Treffer läuft in Zeitlupe.
    if (this.slow > 0 && !this.paused) {
      this.slow -= seconds;
      this.timer += seconds * 0.7;
      seconds *= 0.3;
    }
    super.update(seconds);
  }

  // ---------- Bewegung ----------
  protected steering(p: Basher): number {
    if (p.blow?.kind === 'stomp') return p.input.x * 0.35;
    return p.input.x * p.build.speed * (p.dash >= SPRINT ? 1.42 : 1);
  }

  protected pressed(p: Basher): void {
    p.wanted = 0;
    if (p.disc) this.leaveDisc(p);
    // Runter und springen lässt durch dünne Bretter fallen.
    else if (p.ground && this.free(p) && aimDirection({ ...p, look: 0 }).y > 0.62 && this.thin(p.ground, p.x)) {
      Object.assign(p, { y: p.y + 7 * this.size, vy: 160 * this.k, ground: null, air: 1, wanted: 1 });
    }
  }

  /** Ob unter einer Kante Luft ist, also kein festes Möbel. */
  thin(f: Platform, x: number): boolean {
    return isClear(this.level.solids, x, yAt(f, x) + RADIUS * 1.3 * this.size, RADIUS * this.size);
  }

  private leaveDisc(p: Basher): void {
    p.disc = null;
    p.shield = 1.6;
  }

  protected carried(p: Basher, dt: number): boolean {
    if (p.disc) {
      p.disc.time -= dt;
      if (Math.abs(p.input.x) > 0.4 || p.disc.time <= 0) this.leaveDisc(p);
      else {
        Object.assign(p, { vx: 0, vy: 0, x: p.disc.x, y: p.disc.y });
        return true;
      }
    }
    if (p.freeze > 0) {
      p.freeze -= dt;
      [p.vx, p.vy] = p.freeze > 0 ? [0, 0] : [p.push.x, p.push.y];
      p.was = null;
      return true;
    }
    if (p.rope) return this.swing(p, dt);
    if (p.fly <= 0) return false;
    this.bounce(p);
    p.fly -= dt;
    p.vx = (p.vx + p.input.x * 520 * this.size * dt) * Math.exp(-0.55 * dt);
    p.vy = Math.min(1700 * this.k, p.vy + FALL * dt);
    p.ground = null;
    p.was = { x: p.vx, y: p.vy };
    if (p.fly <= 0) {
      p.loose = 0.22;
      p.was = null;
    }
    return true;
  }

  /** Wer mit Wucht gegen Möbel oder auf ein Brett kracht, prallt ab. */
  private bounce(p: Basher): void {
    const { was } = p;
    if (!was) return;
    const lost = p.ground ? { x: 0, y: -was.y } : { x: p.vx - was.x, y: p.vy - was.y };
    const hard = Math.hypot(lost.x, lost.y);
    if (hard < 430 * this.k) {
      if (p.ground) p.fly = Math.min(p.fly, 0.05);
      return;
    }
    if (p.ground) this.crack(p.ground, 1);
    p.vx += lost.x * 0.55;
    p.vy = p.ground ? -was.y * 0.5 : p.vy + lost.y * 0.55;
    p.ground = null;
    this.emit('crash', p, p.x - (lost.x / hard) * RADIUS * this.size, p.y - (lost.y / hard) * RADIUS * this.size);
  }

  private swing(p: Basher, dt: number): boolean {
    const rope = p.rope!;
    rope.time -= dt;
    if (rope.foe) Object.assign(rope, { x: rope.foe.x, y: rope.foe.y });
    if (!rope.pull) {
      if (rope.time <= 0) p.rope = null;
      return false;
    }
    const [dx, dy] = [rope.x - p.x, rope.y - p.y];
    const d = Math.hypot(dx, dy);
    if (d < RADIUS * 1.5 * this.size || rope.time <= 0) {
      p.rope = null;
      // Schwung über die Kante, damit man oben landet statt darunter.
      p.vy = -JUMP_SPEED * 0.66 * this.k;
      p.vx = rope.land * 210 * this.size;
      p.loose = 0.25;
      return false;
    }
    p.vx = (dx / d) * 1350 * this.k;
    p.vy = (dy / d) * 1350 * this.k;
    p.ground = null;
    p.air = 1;
    return true;
  }

  // ---------- Schlagen ----------
  protected fire(p: Basher): void {
    if (p.disc) this.leaveDisc(p);
    // Ein etwas zu früher Druck zählt, sobald die Figur wieder kann.
    p.held = 0;
    p.wantsBlow = 0.16;
  }

  private free = (p: Basher): boolean => !p.out && !p.disc && p.stunned <= 0 && p.freeze <= 0 && p.fly <= 0 && this.phase !== 'countdown' && this.phase !== 'won';

  private strike(p: Basher): void {
    p.wantsBlow = 0;
    p.shield = 0;
    const aim = aimDirection({ ...p, look: 0 });
    if (p.input.dir && Math.abs(aim.x) > 0.3) p.dir = aim.x > 0 ? 1 : -1;
    // Mit einem Joystick dreht sich niemand rechtzeitig um: Steht nur hinten jemand, schlägt man dorthin.
    else if (Math.abs(p.input.x) < 0.2) {
      const near = this.players.filter((q) => q !== p && !q.out && distance(p, q) < 125 * this.size);
      if (near.length && near.every((q) => (q.x - p.x) * p.dir < 0)) p.dir = p.dir === 1 ? -1 : 1;
    }
    const steep = 0.62;
    const kind: BlowKind = aim.y < -steep ? 'up' : aim.y > steep ? (p.ground ? 'sweep' : 'stomp')
      : p.dash >= SPRINT && p.ground ? 'ram' : p.chain.n >= 2 && p.chain.time > 0 ? 'finish' : 'jab';
    if (kind === 'finish') p.chain.n = 0;
    p.blow = { kind, age: 0, dir: p.dir, hit: new Set() };
    p.rest = BLOWS[kind].time + BLOWS[kind].rest;
    p.dash = 0;
    if (kind === 'ram') Object.assign(p, { vx: p.dir * 980 * this.k, loose: 0.24 });
    else if (kind === 'stomp') Object.assign(p, { vy: 1250 * this.k, vx: p.vx * 0.4 });
    else if (kind === 'up' && !p.ground) p.vy = Math.min(p.vy, -330 * this.k);
    else if (kind === 'jab' || kind === 'finish') p.vx += p.dir * 170 * this.k;
    this.emit('swing', p);
  }

  /** Mitte der Faust. */
  fist(p: Basher): Vec2 {
    const { kind, dir } = p.blow!;
    const { at } = BLOWS[kind];
    return { x: p.x + at.x * dir * this.size, y: p.y + at.y * this.size };
  }

  private swingAt(p: Basher, dt: number): void {
    const blow = p.blow!;
    const spec = BLOWS[blow.kind];
    blow.age += dt;
    if (blow.kind === 'stomp' && p.ground) {
      p.blow = null;
      this.slam(p, p.ground);
      return;
    }
    if (blow.age > spec.time) {
      p.blow = null;
      return;
    }
    const at = this.fist(p);
    const reach = spec.reach * this.size;
    for (const q of this.players) {
      if (q === p || q.out || blow.hit.has(q) || distance(at, q) > reach + RADIUS * this.size * 0.9 || !this.open(p, q)) continue;
      blow.hit.add(q);
      if (this.clash(p, q)) return;
      this.land(p, q, blow.kind, blow.dir);
      if (blow.kind === 'stomp') {
        p.blow = null;
        p.push = { x: 0, y: -620 * this.k };
        p.doubled = false;
        return;
      }
    }
    for (const d of this.drops) {
      if (d.kind !== 'bomb' || blow.hit.has(d) || distance(at, d) > reach + 24 * this.size) continue;
      blow.hit.add(d);
      const v = (blow.kind === 'ram' || blow.kind === 'finish' ? 1350 : 1050) * this.k;
      Object.assign(d, { vx: spec.dir.x * blow.dir * v, vy: spec.dir.y * v * (Math.abs(spec.dir.x) > 0.5 ? 0.42 : 1), on: false, by: p, age: 0, fuse: Math.min(d.fuse, 1.6) });
      p.freeze = 0.05;
      p.push = { x: p.vx, y: p.vy };
      this.emit('crash', p, d.x, d.y);
    }
    this.machines?.hit(at.x, at.y, reach * 0.8, spec.damage * 2 * dt / spec.time + 1);
  }

  /** Zwei Fäuste treffen sich: Beide prallen ohne Schaden zurück. */
  private clash(p: Basher, q: Basher): boolean {
    if (!q.blow || q.blow.kind === 'stomp' || p.blow!.kind === 'stomp' || q.blow.dir === p.blow!.dir || q.blow.kind === 'up' || p.blow!.kind === 'up') return false;
    if (q.shield > 0) return false;
    const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    for (const [a, b] of [[p, q], [q, p]]) {
      a.blow = null;
      a.rest = 0.25;
      this.launch(a, Math.sign(a.x - b.x || 1) * 480 * this.k, -240 * this.k, 0.07, 0.12);
    }
    this.traces.push({ kind: 'ring', ...mid, nx: 0, ny: 0, age: 0, life: 0.3, big: 90 * this.size, color: -1 });
    this.emit('block', p, mid.x, mid.y);
    return true;
  }

  private land(p: Basher, q: Basher, kind: BlowKind, dir: 1 | -1, share = 1): void {
    if (q.shield > 0 || q.disc) {
      this.emit('block', p, q.x, q.y);
      return;
    }
    const spec = BLOWS[kind];
    const heavy = p.hammer > 0 ? 1.45 : 1;
    if (p.hammer > 0) p.hammer--;
    const damage = spec.damage * heavy * share * this.level.rules.damage;
    this.warm(q, p, damage);
    let { x, y } = spec.dir;
    // Wer am Boden steht, wird vom Stampfer hochgeworfen statt in das Brett gedrückt.
    if (kind === 'stomp' && q.ground) y = -0.9;
    const v = ((spec.power + spec.growth * q.heat) * p.build.power * heavy * share * this.boost * this.k) / q.build.weight;
    const pause = 0.045 + Math.min(0.12, v / 13000);
    this.launch(q, x * dir * v, y * v, pause, 0.14 + v / (2300 * this.k));
    q.from = { x: q.x, y: q.y };
    q.hitBy = { player: p, time: 5 };
    p.freeze = pause;
    p.push = { x: p.vx * 0.4, y: p.ground ? 0 : Math.min(p.vy, -120 * this.k) };
    p.chain = { n: p.chain.time > 0 ? p.chain.n + 1 : 1, time: 0.9 };
    this.emit(v > 850 * this.k ? 'smash' : 'hit', q);
    if (v > 850 * this.k) this.traces.push({ kind: 'ring', x: q.x, y: q.y, nx: 0, ny: 0, age: 0, life: 0.35, big: Math.min(260, v / 7) * this.size, color: p.style });
  }

  private warm(q: Basher, by: Basher | null, damage: number): void {
    q.heat = Math.min(999, q.heat + damage);
    q.flash = 0.18;
    if (by && by !== q && this.phase === 'play') by.run.damage += damage;
  }

  private launch(q: Basher, vx: number, vy: number, pause: number, fly: number): void {
    const top = 2300 * this.k;
    const v = Math.max(1, Math.hypot(vx, vy) / top);
    Object.assign(q, { push: { x: vx / v, y: vy / v }, freeze: pause, fly, rope: null, ground: null, blow: null, dash: 0, was: null, held: 0, stunned: pause + fly });
  }

  /** Stampfer am Boden: Stoßwelle nach beiden Seiten, der Steg darunter leidet. */
  private slam(p: Basher, on: Platform): void {
    const reach = 125 * this.size;
    this.traces.push({ kind: 'ring', x: p.x, y: p.y + RADIUS * this.size, nx: 0, ny: -1, age: 0, life: 0.35, big: reach, color: p.style });
    this.emit('slam', p, p.x, p.y + RADIUS * this.size);
    for (const q of this.players) {
      if (q === p || q.out || Math.abs(q.x - p.x) > reach || Math.abs(q.y - p.y) > 60 * this.size || !this.open(p, q)) continue;
      this.land(p, q, 'stomp', q.x < p.x ? -1 : 1, 0.75);
    }
    this.crack(on, 1);
  }

  // ---------- Greifhaken ----------
  /** Ob kein festes Möbel dazwischen steht; Bretter lassen Haken und Fäuste durch. */
  private open(a: Vec2, b: Vec2): boolean {
    return this.level.solids.every((s) => {
      const { box } = s;
      if (Math.max(a.x, b.x) < box.x || Math.min(a.x, b.x) > box.x + box.w || Math.max(a.y, b.y) < box.y || Math.min(a.y, b.y) > box.y + box.h) return true;
      return s.edges.every((e) => crossing(a, b, e) === null);
    });
  }

  /** Woran der Haken jetzt hängen bliebe: Gegner in Zielrichtung oder die beste erreichbare Kante. */
  grab(p: Basher): Hold | null {
    const reach = HOOK_REACH * this.k;
    const aim = aimDirection({ ...p, look: 0 });
    const idle = !p.input.dir && Math.abs(p.input.aim) < 0.2;
    const falling = !p.ground;
    // Wer stürzt und nur zur Seite drückt, will nach oben zur nächsten Kante.
    const want = falling && idle ? { x: p.dir * 0.72, y: -0.7 } : aim;
    let best: (Hold & { cost: number }) | null = null;
    const offer = (hold: Hold, tx: number, ty: number, wide: number, extra: number): void => {
      const [dx, dy] = [tx - p.x, ty - p.y];
      const d = Math.hypot(dx, dy);
      if (d > reach || d < 40 * this.size) return;
      const turn = Math.acos(Math.max(-1, Math.min(1, (dx * want.x + dy * want.y) / d)));
      const cost = d * (1 + turn * 1.3) + extra;
      if (turn > wide || (best && best.cost <= cost)) return;
      if (this.open(p, { x: p.x + dx * 0.94, y: p.y + dy * 0.94 })) best = { ...hold, cost };
    };
    for (const q of this.players) {
      if (q === p || q.out || q.disc || q.power?.id === 'ghost') continue;
      // Im Sturz geht die rettende Kante vor.
      offer({ x: q.x, y: q.y, land: 0, foe: q }, q.x, q.y, 0.5, falling && idle ? 400 : -120);
    }
    const limit = this.abyss - 20 * this.size;
    for (const f of this.level.platforms) {
      if (f === p.ground) continue;
      for (const [end, land] of [[f.a, 1], [f.b, -1]] as const) {
        // An festen Möbeln hängt man außen vor der Ecke, durch dünne Bretter geht es hindurch.
        const inset = this.thin(f, end.x + land * 14 * this.size) ? Math.min(12 * this.size, (f.b.x - f.a.x) / 2) : -RADIUS * 0.95 * this.size;
        const [x, y] = [end.x + land * inset, end.y];
        if (y < limit) offer({ x, y: y - RADIUS * 0.4 * this.size, land, foe: null }, x, y, falling && idle ? 1.5 : 0.7, 0);
      }
    }
    return best;
  }

  private throwHook(p: Basher): void {
    p.held = -9;
    p.hookWait = 0.8;
    p.hooks--;
    p.shield = 0;
    const hold = this.grab(p);
    this.emit('rope', p);
    if (!hold) {
      const aim = aimDirection({ ...p, look: 0 });
      const reach = HOOK_REACH * 0.6 * this.k;
      p.rope = { x: p.x + aim.x * reach, y: p.y + aim.y * reach, time: 0.16, pull: false, foe: null, land: 0 };
      return;
    }
    const { foe } = hold;
    if (!foe) {
      // Gerettet heißt: vom Gegner hinausgeschubst und ohne Boden darunter.
      if (p.hitBy && !p.ground && this.overAbyss(p)) {
        p.run.saves++;
        this.mark(p, 'saves');
      }
      Object.assign(p, { rope: { x: hold.x, y: hold.y, time: 0.75, pull: true, foe: null, land: hold.land }, blow: null });
      return;
    }
    p.rope = { x: foe.x, y: foe.y, time: 0.22, pull: false, foe, land: 0 };
    if (foe.shield > 0) return this.emit('block', p, foe.x, foe.y);
    // Der Gezogene kommt genau vor der Faust an.
    this.warm(foe, p, 4 * this.level.rules.damage);
    foe.hitBy = { player: p, time: 5 };
    foe.from = { x: foe.x, y: foe.y };
    const d = Math.max(1, distance(p, foe));
    const v = Math.min(1500, 420 + d * 2.1) * this.k;
    this.launch(foe, ((p.x - foe.x) / d) * v, ((p.y - foe.y) / d) * v - 260 * this.k, 0.05, Math.min(0.42, 0.12 + d / (1700 * this.k)));
    this.emit('hit', foe);
  }

  /** Ob unter einer Figur kein Halt mehr kommt. */
  overAbyss(p: Vec2): boolean {
    return !this.level.platforms.some((f) => p.x > f.a.x - 10 && p.x < f.b.x + 10 && yAt(f, p.x) > p.y && yAt(f, p.x) < this.abyss);
  }

  // ---------- Schaden von anderswo ----------
  protected harm(p: Basher, damage: number, vx: number, vy: number): void {
    if (p.hurtWait > 0 || p.out || p.shield > 0 || p.disc || this.phase === 'won' || this.phase === 'countdown') return;
    p.hurtWait = 0.5;
    const by = this.bombBy;
    this.warm(p, by, damage * 0.45 * this.level.rules.damage);
    const f = (0.75 + p.heat / 95) * this.boost;
    if (by && by !== p) p.hitBy = { player: by, time: 5 };
    p.from = { x: p.x, y: p.y };
    this.launch(p, vx * f, vy * f, 0.05, 0.16 + (Math.hypot(vx, vy) * f) / (2600 * this.k));
    this.emit('hit', p);
  }

  protected burn(p: Basher): void {
    this.warm(p, null, 14);
    p.safe = 0.5;
    p.doubled = false;
    this.launch(p, p.vx * 0.5, -JUMP_SPEED * 1.15 * this.k, 0.04, 0.2);
    this.emit('burn', p);
  }

  protected heal(p: Basher, amount: number): boolean {
    if (p.heat <= 0) return false;
    p.heat = Math.max(0, p.heat - amount);
    return true;
  }

  protected giveWeapon(p: Basher): boolean {
    if (p.hammer) return false;
    p.hammer = 3;
    return true;
  }

  protected giveShield(p: Basher, seconds: number): void {
    p.shield = Math.max(p.shield, seconds);
  }

  protected blast(x: number, y: number, radius: number, damage: number, owner: Basher | null): void {
    const before = this.bombBy;
    this.bombBy = owner;
    if (owner) this.players.forEach((p) => { p.hurtWait = 0; });
    super.blast(x, y, radius, damage, owner);
    this.bombBy = before;
    this.traces.push({ kind: 'ring', x, y, nx: 0, ny: 0, age: 0, life: 0.4, big: radius * this.k, color: -1 });
    for (const f of this.level.platforms) {
      const at = { x: Math.min(f.b.x, Math.max(f.a.x, x)), y: 0 };
      at.y = yAt(f, at.x);
      if (distance(at, { x, y }) < radius * 0.6 * this.k) this.crack(f, STEG_HP);
    }
  }

  // ---------- Stege ----------
  private crack(f: Platform, n: number): void {
    // Echte Möbel halten, nur Stege aus Licht brechen. In der Lobby bleibt alles heil.
    if (!f.helper || this.phase !== 'play' || !this.whole.includes(f)) return;
    const c = this.cracks.get(f) ?? { hp: STEG_HP, gone: 0, flash: 0 };
    this.cracks.set(f, c);
    c.hp -= n;
    c.flash = 0.25;
    const left = this.level.platforms.filter((q) => q !== f && !q.small && yAt(q, q.a.x) < this.abyss - 40);
    if (c.hp > 0) return;
    // Ganz ohne Halt wäre das Spiel nur noch Glück.
    if (left.length < 2) {
      c.hp = 1;
      return;
    }
    c.gone = STEG_BACK;
    this.level.platforms = this.level.platforms.filter((q) => q !== f);
    this.players.forEach((p) => { if (p.ground === f) p.ground = null; });
    this.drops.forEach((d) => { d.on = false; });
    for (const k of [0.2, 0.5, 0.8]) this.events.push({ type: 'snap', x: f.a.x + (f.b.x - f.a.x) * k, y: f.a.y + (f.b.y - f.a.y) * k, player: null });
  }

  private mend(dt: number): void {
    for (const [f, c] of this.cracks) {
      c.flash = Math.max(0, c.flash - dt);
      if (c.gone <= 0 || (c.gone -= dt) > 0) continue;
      this.cracks.delete(f);
      // Reihenfolge wie im ganzen Level, damit nichts springt.
      this.level.platforms = this.whole.filter((q) => q === f || this.level.platforms.includes(q));
    }
  }

  // ---------- Rauswurf ----------
  private bounds(p: Basher): void {
    const { box } = this.level;
    const r = RADIUS * this.size;
    if (p.y + r * 0.4 > this.abyss) return this.ko(p, 0, -1);
    const over = p.x < box.x + r ? { nx: 1, ny: 0 } : p.x > box.x + box.w - r ? { nx: -1, ny: 0 } : p.y < box.y + r ? { nx: 0, ny: 1 } : null;
    if (!over) return;
    const { nx, ny } = over;
    const into = -(p.vx * nx + p.vy * ny);
    const [x, y] = [nx ? (nx > 0 ? box.x : box.x + box.w) : p.x, ny ? box.y : p.y];
    const thrown = p.fly > 0 || (p.loose > 0 && p.hitBy !== null);
    if (thrown && into > BREAK * this.k) {
      this.traces.push({ kind: 'crack', x, y, nx, ny, age: 0, life: 2.4, big: 190 * this.size, color: p.style });
      return this.ko(p, nx, ny);
    }
    // Die Wand hält: zurück ins Spiel, mit einem Riss als Warnung.
    p.x = Math.min(box.x + box.w - r, Math.max(box.x + r, p.x));
    p.y = Math.max(box.y + r, p.y);
    if (into <= 0) return;
    if (thrown && into > 330 * this.k) {
      this.traces.push({ kind: 'crack', x, y, nx, ny, age: 0, life: 0.8, big: (50 + into / 12) * this.size, color: p.style });
      this.emit('crash', p, x, y);
      p.vx += nx * into * 1.6;
      p.vy += ny * into * 1.5;
      p.was = null;
      return;
    }
    p.vx += nx * into;
    p.vy += ny * into;
  }

  private ko(p: Basher, nx: number, ny: number): void {
    const by = p.hitBy?.player ?? null;
    const far = by ? distance(p.from, p) / (METER * this.size) : 0;
    this.traces.push({ kind: 'beam', x: p.x, y: ny === -1 ? this.abyss : p.y, nx, ny, age: 0, life: 0.75, big: 1, color: p.style });
    Object.assign(p, { out: true, respawn: 1.3, blow: null, rope: null, fly: 0, freeze: 0, trail: [] });
    this.emit('out', p);
    if (this.phase !== 'play') return;
    p.lives--;
    p.run.falls++;
    if (by) {
      by.run.outs++;
      by.score++;
      by.run.far = Math.max(by.run.far, far);
      this.mark(by, 'outs');
    }
    this.news = { by, who: p, far, age: 0, n: ++this.count };
    this.settle();
  }

  private settle(): void {
    if (this.phase !== 'play') return;
    const alive = this.players.filter((q) => q.lives > 0);
    if (!alive.length) this.toLobby();
    // Wer ohne Computer allein übt, spielt einfach weiter.
    else if (alive.length === 1 && this.marks.size > 1) {
      for (const q of this.players) if (q.run.far > 0) this.mark(q, 'flight', Math.round(q.run.far * 10) / 10);
      this.win(alive[0]);
      this.timer = 11;
      this.slow = 1;
    }
  }

  // ---------- Kisten ----------
  private moveDrops(dt: number): void {
    const every = this.level.rules.drops;
    this.nextDrop -= dt;
    if (every > 0 && this.nextDrop <= 0 && this.phase === 'play') {
      this.nextDrop = every * (0.7 + this.random() * 0.6);
      const spots = perches(this.level, this.size, this.abyss);
      if (this.drops.length < 3 && spots.length) {
        const at = spots[Math.floor(this.random() * spots.length)];
        const dice = this.random();
        const kind: DropKind = dice < 0.4 ? 'bomb' : dice < 0.72 ? 'hammer' : 'cool';
        const y = Math.max(this.level.box.y + 20, at.y - 420 * this.size);
        const open = this.open({ x: at.x, y }, at);
        this.drops.push({ kind, x: at.x, y: open ? y : at.y - 30 * this.size, vx: 0, vy: 0, on: false, fuse: 14, by: null, age: 0 });
      }
    }
    const half = 22 * this.size;
    this.drops = this.drops.filter((d) => {
      d.age += dt;
      d.fuse -= dt;
      const hot = d.by !== null;
      if (!d.on) {
        const from = { x: d.x, y: d.y };
        d.vy = hot ? d.vy + 1100 * dt : Math.min(210, d.vy + 600 * dt);
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        const wall = !this.open(from, d);
        for (const f of this.level.platforms) {
          if (d.vy < 0 || d.x < f.a.x || d.x > f.b.x) continue;
          const y = yAt(f, d.x);
          if (from.y + half > y + 4 || d.y + half < y) continue;
          d.y = y - half;
          if (hot && d.vy > 260) d.vy *= -0.45;
          else [d.on, d.vx, d.vy] = [true, 0, 0];
        }
        if (hot && wall) d.fuse = 0;
      }
      const { box } = this.level;
      if (d.kind === 'bomb') {
        const touched = hot && !d.on && this.players.some((p) => !p.out && !(p === d.by && d.age < 0.35) && distance(p, d) < (RADIUS + 24) * this.size);
        if (d.fuse <= 0 || touched) {
          this.blast(d.x, d.y, 185, 52, d.by);
          return false;
        }
      } else {
        const p = this.players.find((q) => !q.out && !q.disc && distance(q, d) < (RADIUS + 28) * this.size);
        if (p) {
          if (d.kind === 'hammer') p.hammer = 3;
          else p.heat = Math.max(0, p.heat - 50);
          this.emit('pickup', p);
          return false;
        }
        if (d.fuse <= 0) return false;
      }
      return d.y < this.abyss + 30 && d.x > box.x - 40 && d.x < box.x + box.w + 40;
    });
  }

  protected tick(dt: number): void {
    if (this.phase === 'play') {
      const { surge } = this.level.rules;
      this.surge = surge > 0 ? this.elapsed - surge : -Infinity;
      const bot = this.players.find((p) => p.token === BOT);
      if (bot) think(this, bot, this.mind, dt);
    }
    for (const p of this.players) {
      for (const key of ['rest', 'shield', 'hurtWait', 'hookWait', 'flash', 'wantsBlow'] as const) p[key] = Math.max(0, p[key] - dt);
      p.chain.time -= dt;
      if (p.hitBy && (p.hitBy.time -= dt) <= 0) p.hitBy = null;
      if (p.out) {
        if (p.lives <= 0 && this.phase !== 'lobby') continue;
        if ((p.respawn -= dt) <= 0) this.comeBack(p);
        continue;
      }
      if (p.ground) {
        p.doubled = false;
        p.hooks = p.build.hooks;
        // Wer sich gefangen hat, fällt danach aus eigener Schuld.
        if (p.hitBy && p.fly <= 0) p.hitBy.time = Math.min(p.hitBy.time, 1.2);
        p.dash = Math.abs(p.input.x) > 0.85 && Math.sign(p.vx) === Math.sign(p.input.x) ? p.dash + dt : 0;
      }
      const active = this.free(p) && !p.rope?.pull;
      if (active && p.wanted < 0.12 && p.air >= 0.09 && !p.doubled && !p.wall && p.vy > -JUMP_SPEED * 0.75 * this.k) {
        Object.assign(p, { doubled: true, wanted: 1, vy: -JUMP_SPEED * 0.95 * Math.sqrt(this.size * this.level.rules.jump), blow: null });
        this.emit('jump', p);
      }
      p.held = p.input.trigger ? p.held + dt : 0;
      if (active && p.held > HOLD && p.hooks > 0 && p.hookWait <= 0) this.throwHook(p);
      else if (active && p.wantsBlow > 0 && p.rest <= 0) this.strike(p);
      if (p.blow) this.swingAt(p, dt);
      const fast = p.fly > 0 && p.freeze <= 0;
      p.spin = fast ? p.spin + dt * Math.sign(p.vx || 1) * Math.min(16, Math.hypot(p.vx, p.vy) / 90) : 0;
      if (fast && (!p.trail.length || distance(p.trail[p.trail.length - 1], p) > 16 * this.size)) p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > (fast ? 13 : 0)) p.trail.shift();
      if (this.phase !== 'won' || fast) this.bounds(p);
      // Nach dem Sieg fällt niemand mehr, der Sieger hüpft über dem Abgrund.
      else if (p.y + RADIUS * this.size > this.abyss - 20) p.vy = -900 * this.k;
    }
    this.mend(dt);
    this.moveDrops(dt);
    if (this.news) this.news.age += dt;
    this.traces = this.traces.filter((m) => (m.age += dt) < m.life);
    this.settle();
  }
}
