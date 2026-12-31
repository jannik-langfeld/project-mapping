import { distance, type Vec2 } from '../geometry';
import { Arena, JUMP_SPEED, RADIUS, type Player } from './arena';
import { lookDirection, moveLook } from './brawl';
import { crowd, FOES, isBoss, planWave, toughness, type FoeKind, type WavePlan } from './foes';
import { goodOf, GOODS, GUNS, TRAPS, type GoodId, type GunId, type Offer, type TrapId } from './goods';
import { crossing, isClear, yAt, type Level } from './level';
import { Paths } from './paths';

/** So viele Gegner sind höchstens zugleich im Bild, der Rest wartet in den Rissen. */
export const MOST_FOES = 42;
const MOST_TRAPS = 5;
/** Sekunden, bis eine Figur am Boden für diese Welle ausfällt. */
export const BLEED = 22;
const REVIVE = 2;
/** Was der Notstrom kostet, wenn alle am Boden liegen, als Anteil des Reaktors. */
const RESCUE_COST = 0.25;
export const REACTOR = { half: 46, height: 120 };

export interface Guard extends Player {
  hp: number;
  gun: GunId;
  /** Gekaufte Stufen für Schaden und Panzerung. */
  boost: number;
  armor: number;
  money: number;
  /** Gekaufte Falle, die noch aufgestellt werden muss. */
  carry: TrapId | null;
  ready: boolean;
  cooldown: number;
  wantsShot: number;
  look: number;
  shield: number;
  hurtWait: number;
  /** Sekunden seit dem letzten Treffer; danach erholt man sich. */
  calm: number;
  /** Sekunden am Boden, bis man ausfällt; 0 heißt nicht am Boden. */
  down: number;
  /** Fortschritt der Wiederbelebung von 0 bis 1. */
  help: number;
  run: { kills: number; helps: number; downs: number; damage: number; traps: number };
}
export interface Foe {
  kind: FoeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  max: number;
  dir: 1 | -1;
  /** Brett, auf dem ein Läufer steht. */
  on: number;
  leap: { t: number; time: number; to: number; a: Vec2; b: Vec2; high: number } | null;
  age: number;
  /** Zeit, bis er ganz aus dem Riss gekrochen ist. */
  rise: number;
  wait: number;
  think: number;
  prey: Guard | null;
  /** Steht und zielt. */
  halt: boolean;
  flash: number;
  cold: number;
  /** Zünder des Sprengers. */
  fuse: number;
  pace: number;
  slot: number;
  /** Nur Bosse: was gerade kommt und wie lange noch. */
  act: { id: 'fan' | 'brood' | 'beam'; left: number; aim: Vec2 } | null;
  acts: number;
}
export interface Shot { kind: 'bullet' | 'pellet' | 'rocket' | 'tracer'; x: number; y: number; vx: number; vy: number; life: number; damage: number; owner: Guard | null }
export interface Orb { x: number; y: number; vx: number; vy: number; life: number; damage: number }
export interface Ray { points: Vec2[]; life: number; color: string; wild: boolean; width: number }
export interface Built { kind: TrapId; x: number; y: number; on: number; hp: number; owner: Guard; wait: number; aim: number; flash: number }
export interface Rift { x: number; y: number; on: number; wake: number }
export interface Heart { x: number; y: number; life: number }

/** Welle: gemeinsam einen Reaktor gegen Maschinen verteidigen, dazwischen einkaufen und Fallen stellen. */
export class Wave extends Arena<Guard> {
  readonly id = 'wave';
  readonly coop = true;
  protected rivals = false;
  stage: 'build' | 'fight' = 'build';
  wave = 1;
  /** Geschaffte Wellen. */
  cleared = 0;
  left = 0;
  plan: WavePlan = { kinds: [], twist: null, boss: null };
  reactor = { x: 0, y: 0, hp: 0, max: 1, flash: 0 };
  foes: Foe[] = [];
  shots: Shot[] = [];
  orbs: Orb[] = [];
  rays: Ray[] = [];
  built: Built[] = [];
  rifts: Rift[] = [];
  hearts: Heart[] = [];
  /** Sekunden, bis der Notstrom alle zurückholt; 0 ohne Notlage. */
  rescue = 0;
  saved = false;
  private queue: WavePlan['kinds'] = [];
  private clock = 0;
  private alarm = 0;
  private crew = 1;
  private paths: Paths | null = null;
  /** Wer kurz die Verbindung verliert, bekommt Waffe und Schrott zurück. */
  private away = new Map<string, Guard>();

  constructor(level: Level, size: number, random?: () => number) {
    super(level, size, random);
    this.reactor.max = this.reactor.hp = level.rules.reactor;
    this.placeReactor();
  }

  get waves(): number { return this.level.rules.waves; }
  get boss(): Foe | null { return this.foes.find((f) => isBoss(f.kind)) ?? null; }
  /** Gegner, die in dieser Welle noch kommen oder schon da sind. */
  get remaining(): number { return this.queue.length + this.foes.length; }
  maxHp = (p: Guard): number => this.level.rules.health + 40 * p.armor;

  protected create(base: Player): Guard {
    const known = this.away.get(base.token);
    this.away.delete(base.token);
    const fresh: Guard = {
      ...base, hp: this.level.rules.health, gun: 'blaster', boost: 0, armor: 0, money: this.wage(), carry: null, ready: false, cooldown: 0, wantsShot: 0,
      look: 0, shield: 1.5, hurtWait: 0, calm: 0, down: 0, help: 0, run: { kills: 0, helps: 0, downs: 0, damage: 0, traps: 0 },
    };
    if (!known || this.phase !== 'play') return fresh;
    const { gun, boost, armor, money, carry, run, score } = known;
    const p = { ...fresh, gun, boost, armor, money, carry, run, score };
    for (const b of this.built) if (b.owner === known) b.owner = p;
    return { ...p, hp: this.maxHp(p) };
  }

  /** Wer später einsteigt, bekommt so viel Schrott, dass er mithalten kann. */
  private wage(): number { return this.phase === 'play' ? 200 + 130 * (this.wave - 1) : 200; }

  leave(token: string): void {
    const p = this.players.find((q) => q.token === token);
    if (p && this.phase === 'play') this.away.set(token, p);
    super.leave(token);
  }

  protected prepare(): void {
    this.reset();
    this.players.forEach((p) => {
      Object.assign(p, {
        gun: 'blaster', boost: 0, armor: 0, money: this.wage(), carry: null, ready: false, cooldown: 0, shield: 1.5, down: 0, help: 0, out: false, stunned: 0,
        hp: this.level.rules.health, run: { kills: 0, helps: 0, downs: 0, damage: 0, traps: 0 },
      });
    });
    this.relocate();
    this.nextWave(1);
  }

  protected reset(): void {
    this.foes = [];
    this.shots = [];
    this.orbs = [];
    this.rays = [];
    this.built = [];
    this.rifts = [];
    this.hearts = [];
    this.queue = [];
    this.plan = { kinds: [], twist: null, boss: null };
    this.away.clear();
    this.rescue = 0;
    this.cleared = 0;
    this.saved = false;
    this.stage = 'build';
    this.wave = 1;
    this.placeReactor();
    this.reactor.max = this.reactor.hp = this.level.rules.reactor;
    this.players.forEach((p) => {
      Object.assign(p, { out: false, down: 0, help: 0, carry: null, hp: this.maxHp(p) });
      if (this.phase === 'lobby') this.spawn(p);
    });
  }

  // ---------- Raum ----------
  private placeReactor(): number {
    const { level, size } = this;
    const { platforms, box, lost } = level;
    const own = level.elements.find((e) => e.type === 'reactor' && !lost.elements.has(e.id));
    const usable = (i: number): boolean => !platforms[i].small && !platforms[i].helper && !lost.platforms.includes(platforms[i]);
    if (own) {
      const on = Paths.under(level, { x: own.x, y: own.y - 4 });
      Object.assign(this.reactor, { x: own.x, y: own.y });
      return on;
    }
    const mid = box.x + box.w / 2;
    const need = REACTOR.half * size;
    const spots = platforms.flatMap((f, i) => {
      if (!usable(i) || !f.floor) return [];
      const lo = f.a.x + need;
      const hi = f.b.x - need;
      if (hi < lo) return [];
      return Array.from({ length: 13 }, (_, k) => lo + ((hi - lo) * k) / 12).map((x) => {
        const y = yAt(f, x);
        const airy = isClear(level.solids, x, y - need * 1.6, need * 0.9);
        return { i, x, y, cost: Math.abs(x - mid) + (airy ? 0 : 5000) };
      });
    }).sort((a, b) => a.cost - b.cost);
    if (spots.length) {
      Object.assign(this.reactor, { x: spots[0].x, y: spots[0].y });
      return spots[0].i;
    }
    const i = Math.max(0, platforms.findIndex((_, k) => usable(k)));
    const f = platforms[i];
    const x = (f.a.x + f.b.x) / 2;
    Object.assign(this.reactor, { x, y: yAt(f, x) });
    return i;
  }

  protected relocate(): void {
    const home = this.placeReactor();
    if (this.phase === 'lobby') return;
    const { level, size } = this;
    this.paths = new Paths(level, size, { x: this.reactor.x, y: this.reactor.y - 90 * size }, home);
    const { far } = this.paths;
    for (const f of this.foes) {
      if (FOES[f.kind].flies) continue;
      f.leap = null;
      f.on = Paths.under(level, f, (i) => far[i] < Infinity);
    }
    for (const b of this.built) {
      b.on = Paths.under(level, { x: b.x, y: b.y - 4 });
      const at = level.platforms[b.on];
      b.x = Math.min(at.b.x, Math.max(at.a.x, b.x));
      b.y = yAt(at, b.x);
    }
    if (this.rifts.length) this.openRifts();
  }

  /** Risse in den Möbelkanten, aus denen die Welle kommt. Man sieht sie schon in der Bauzeit. */
  private openRifts(): void {
    const { level, size, reactor } = this;
    const { platforms } = level;
    const want = Math.min(5, 2 + Math.floor(this.wave / 3) + (this.crew > 2 ? 1 : 0));
    const all = platforms.flatMap((f, on) => {
      if ((this.paths?.far[on] ?? Infinity) === Infinity || f.small || level.lost.platforms.includes(f)) return [];
      const inset = Math.min(30 * size, (f.b.x - f.a.x) / 2);
      return [f.a.x + inset, (f.a.x + f.b.x) / 2, f.b.x - inset].map((x) => {
        const y = yAt(f, x);
        return { x, y, on, d: Math.hypot(x - reactor.x, y - reactor.y), score: this.random() - (f.helper ? 0.6 : 0) };
      });
    });
    const far = Math.max(0, ...all.map((r) => r.d));
    const near = Math.min(480 * size, far * 0.6);
    const picked: Rift[] = [];
    for (const r of all.filter((v) => v.d >= near).sort((a, b) => b.score - a.score)) {
      if (picked.length < want && picked.every((q) => Math.hypot(q.x - r.x, q.y - r.y) > 230 * size)) picked.push({ x: r.x, y: r.y, on: r.on, wake: 0 });
    }
    this.rifts = picked;
  }

  // ---------- Ablauf ----------
  private nextWave(n: number): void {
    this.wave = n;
    this.stage = 'build';
    this.left = this.level.rules.build;
    this.crew = Math.max(1, this.players.length);
    this.plan = planWave(n, this.waves, this.crew, this.level.rules.threat, this.random);
    this.players.forEach((p) => { p.ready = false; });
    this.openRifts();
  }

  private fight(): void {
    this.stage = 'fight';
    this.clock = 0;
    // Wer erst in der Bauzeit dazukam, zählt für die Stärke der Welle schon mit.
    const crew = Math.max(1, this.players.length);
    if (crew !== this.crew) {
      this.crew = crew;
      this.plan = { ...planWave(this.wave, this.waves, crew, this.level.rules.threat, this.random), twist: this.plan.twist };
    }
    this.queue = [...this.plan.kinds];
    const r = this.reactor;
    this.events.push({ type: 'alarm', x: r.x, y: r.y - 60 * this.size, player: null });
  }

  private clear(): void {
    this.cleared = this.wave;
    this.orbs = [];
    if (this.wave >= this.waves) return this.finish(true);
    this.reactor.hp = Math.min(this.reactor.max, this.reactor.hp + this.reactor.max * 0.08);
    for (const b of this.built) b.hp = Math.min(TRAPS[b.kind].hp, b.hp + TRAPS[b.kind].hp * 0.3);
    for (const p of this.players) {
      p.money += 90 + 20 * this.wave;
      if (p.out) this.raise(p, 0.6);
    }
    this.rescue = 0;
    this.nextWave(this.wave + 1);
  }

  private finish(saved: boolean): void {
    // Erst die Werte melden: Gezählt wird nur, solange noch gespielt wird.
    this.players.forEach((p) => this.mark(p, 'wave', this.cleared));
    this.saved = saved;
    this.phase = 'won';
    this.timer = 16;
    this.winner = null;
    this.shots = [];
    this.orbs = [];
    this.queue = [];
    if (saved) {
      for (const f of this.foes) this.events.push({ type: 'wreck', x: f.x, y: f.y, player: null });
      this.foes = [];
    } else {
      for (const k of [-1, 0, 1]) this.events.push({ type: 'boom', x: this.reactor.x + k * 60, y: this.reactor.y - 60 - 30 * (k + 1), player: null });
    }
    this.events.push({ type: 'win', x: this.reactor.x, y: this.reactor.y, player: saved ? this.players[0] ?? null : null });
  }

  // ---------- Laden ----------
  get open(): boolean { return this.phase === 'play' && this.stage === 'build'; }
  private stageOf = (p: Guard, id: GoodId): number => (id === 'power' ? p.boost : id === 'armor' ? p.armor : 0);

  offers(p: Guard): Offer[] {
    return GOODS.map(({ id, prices }) => {
      const level = this.stageOf(p, id);
      const price = prices[Math.min(level, prices.length - 1)];
      const full = (id === 'power' || id === 'armor') ? level >= prices.length : id === 'repair' ? this.reactor.hp >= this.reactor.max
        : id in TRAPS && this.built.filter((b) => b.owner === p).length + Number(p.carry !== null) >= MOST_TRAPS;
      return { id, price, level, state: p.gun === id ? 'own' : full ? 'full' : p.money < price ? 'poor' : 'ok' };
    });
  }

  buy(token: string, id: GoodId): boolean {
    const p = this.players.find((q) => q.token === token);
    if (!p || !this.open || this.paused) return false;
    const offer = this.offers(p).find((o) => o.id === id);
    if (offer?.state !== 'ok') return false;
    // Zwei Fallen zugleich trägt niemand: Die alte geht zum vollen Preis zurück.
    if (id in TRAPS && p.carry) p.money += goodOf(p.carry).prices[0];
    p.money -= offer.price;
    if (id in GUNS) p.gun = id as GunId;
    else if (id in TRAPS) p.carry = id as TrapId;
    else if (id === 'power') p.boost++;
    else if (id === 'armor') {
      p.armor++;
      p.hp += 40;
    } else this.reactor.hp = Math.min(this.reactor.max, this.reactor.hp + this.reactor.max * 0.25);
    this.emit('pickup', p);
    return true;
  }

  ready(token: string): void {
    const p = this.players.find((q) => q.token === token);
    if (p && this.open) p.ready = !p.ready;
  }

  /** Stellt die Falle dort auf, wo die Figur gerade steht. */
  private place(p: Guard): void {
    const on = p.ground ? this.level.platforms.indexOf(p.ground) : -1;
    if (!p.carry || on < 0) return;
    const y = yAt(this.level.platforms[on], p.x);
    if (this.built.some((b) => Math.hypot(b.x - p.x, b.y - y) < 58 * this.size) || (p.carry === 'turret' && on === this.paths?.home && Math.abs(p.x - this.reactor.x) < 70 * this.size)) return;
    this.built.push({ kind: p.carry, x: p.x, y, on, hp: TRAPS[p.carry].hp, owner: p, wait: 0, aim: p.dir > 0 ? 0 : Math.PI, flash: 0.3 });
    p.carry = null;
    p.cooldown = 0.3;
    this.emit('build', p, p.x, y);
  }

  // ---------- Schießen ----------
  protected fire(p: Guard): void {
    if (p.carry) this.place(p);
    else p.wantsShot = 0.18;
  }

  /** Hilft auf dem Handy: Zielt man fast auf einen Gegner, trifft man ihn auch. */
  private direction(p: Guard): Vec2 {
    const dir = lookDirection(p);
    let best: Foe | null = null;
    let least = Infinity;
    for (const f of this.foes) {
      const [dx, dy] = [f.x - p.x, f.y - p.y];
      const d = Math.hypot(dx, dy);
      if (d < 1 || d > 1100 || d >= least || (dx * dir.x + dy * dir.y) / d < 0.972) continue;
      [best, least] = [f, d];
    }
    return best ? { x: (best.x - p.x) / least, y: (best.y - p.y) / least } : dir;
  }

  private shoot(p: Guard): void {
    const gun = GUNS[p.gun];
    const dir = this.direction(p);
    const damage = gun.damage * (1 + 0.3 * p.boost);
    const k = Math.sqrt(this.size);
    p.wantsShot = 0;
    p.cooldown = gun.cooldown * (p.power?.id === 'rapid' ? 0.45 : 1);
    const muzzle = { x: p.x + dir.x * RADIUS * this.size, y: p.y + dir.y * RADIUS * this.size };
    const add = (kind: Shot['kind'], turn: number, speed: number, life: number): void => {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      this.shots.push({ kind, ...muzzle, vx: (dir.x * c - dir.y * s) * speed * k, vy: (dir.x * s + dir.y * c) * speed * k, life, damage, owner: p });
    };
    if (p.gun === 'scatter') for (let i = 0; i < 7; i++) add('pellet', (i - 3) * gun.spread, gun.speed * (0.9 + this.random() * 0.2), 0.36);
    else if (p.gun === 'launcher') {
      add('rocket', 0, gun.speed, 2);
      p.vx -= dir.x * 200;
      p.loose = Math.max(p.loose, 0.12);
    } else if (p.gun === 'lance') this.lance(p, dir, damage);
    else if (p.gun === 'arc') this.arc(p, dir, damage);
    else add('bullet', (this.random() - 0.5) * 2 * gun.spread, gun.speed, 1.4);
    this.emit('shot', p);
  }

  /** Strahl bis zur nächsten Kante; Anteil der Strecke `a` nach `b`. */
  private until(a: Vec2, b: Vec2): number {
    let t = 1;
    for (const e of this.level.edges) t = Math.min(t, crossing(a, b, e) ?? 1);
    return t;
  }

  private lance(p: Guard, dir: Vec2, damage: number): void {
    const reach = 2400;
    const t = this.until(p, { x: p.x + dir.x * reach, y: p.y + dir.y * reach });
    const long = reach * t;
    for (const f of [...this.foes]) {
      const along = (f.x - p.x) * dir.x + (f.y - p.y) * dir.y;
      const off = Math.abs((f.x - p.x) * dir.y - (f.y - p.y) * dir.x);
      if (along > 0 && along < long + 20 && off < (FOES[f.kind].radius + 9) * this.size) this.strike(f, damage, p, dir.x);
    }
    for (let i = 1, left = 3; i * 30 < long && left > 0; i++) if (this.machines?.hit(p.x + dir.x * i * 30, p.y + dir.y * i * 30, 6, damage)) left--;
    this.rays.push({ points: [{ x: p.x, y: p.y }, { x: p.x + dir.x * long, y: p.y + dir.y * long }], life: 0.22, color: GUNS.lance.color, wild: false, width: 6 });
  }

  /** Blitz: trifft den nächsten Gegner in Blickrichtung und springt weiter, nie durch Möbel. */
  private arc(p: Guard, dir: Vec2, damage: number): void {
    const points: Vec2[] = [{ x: p.x, y: p.y }];
    const hit = new Set<Foe>();
    let at: Vec2 = p;
    for (let i = 0; i < 4; i++) {
      let next: Foe | null = null;
      let d = (i ? 230 : 520) * Math.sqrt(this.size);
      for (const f of this.foes) {
        const v = distance(f, at);
        if (hit.has(f) || v >= d || (!i && ((f.x - p.x) * dir.x + (f.y - p.y) * dir.y) / Math.max(1, v) < 0.8) || !this.sees(at, f)) continue;
        [next, d] = [f, v];
      }
      if (!next) break;
      hit.add(next);
      points.push({ x: next.x, y: next.y });
      this.strike(next, damage * (1 - 0.18 * i), p, 0);
      at = points[points.length - 1];
    }
    if (points.length === 1) {
      const t = this.until(p, { x: p.x + dir.x * 260, y: p.y + dir.y * 260 });
      const end = { x: p.x + dir.x * 260 * t, y: p.y + dir.y * 260 * t };
      points.push(end);
      this.machines?.hit(end.x, end.y, 30, damage);
    }
    this.rays.push({ points, life: 0.16, color: GUNS.arc.color, wild: true, width: 3 });
  }

  /** Schaden an einem Gegner. `push` ist die waagerechte Flugrichtung, 0 bei Treffern von überall her. */
  private strike(f: Foe, damage: number, by: Guard | null, push: number, trap = false): void {
    if (f.hp <= 0) return;
    // Der Brecher trägt vorn einen Schild: von hinten, von oben und mit Fallen ist er schwach.
    if (f.kind === 'brute' && Math.abs(push) > 0.35 && Math.sign(push) !== f.dir) {
      damage *= 0.3;
      this.events.push({ type: 'block', x: f.x + f.dir * 34 * this.size, y: f.y, player: null });
    }
    // Während ein Boss auflädt, liegt sein Kern frei.
    if (f.act) damage *= 1.6;
    if (f.rise > 0) damage *= 0.5;
    if (by) by.run.damage += Math.min(damage, f.hp);
    f.hp -= damage;
    f.flash = 0.09;
    if (f.hp <= 0) this.kill(f, by, trap);
  }

  private kill(f: Foe, by: Guard | null, trap: boolean): void {
    const info = FOES[f.kind];
    const pay = Math.max(1, Math.round((info.bounty * (this.plan.twist === 'steel' ? 1.5 : 1)) / crowd(this.crew)));
    // Alle bekommen dasselbe, damit niemand um Abschüsse streitet.
    for (const p of this.players) p.money += pay;
    if (by) {
      by.run.kills++;
      by.score++;
      if (trap) by.run.traps++;
      this.mark(by, 'kills');
    }
    this.events.push({ type: 'wreck', x: f.x, y: f.y, player: null });
    if (f.kind === 'bomber') this.explode(f.x, f.y, 130, 60, by, 18);
    if (isBoss(f.kind)) {
      this.explode(f.x, f.y, 330, 400, by, 0);
      for (let i = 0; i < 3; i++) this.events.push({ type: 'boom', x: f.x + (i - 1) * 70, y: f.y + (i % 2) * 50, player: null });
    }
    if (this.hearts.length < 4 && this.random() < (isBoss(f.kind) ? 1 : 0.06)) this.hearts.push({ x: f.x, y: f.y, life: 14 });
  }

  /** Explosion gegen Gegner; `hurts` ist der Schaden an Figuren, Raketen von Mitspielern schaden nie. */
  private explode(x: number, y: number, radius: number, damage: number, by: Guard | null, hurts: number, trap = false): void {
    const reach = radius * Math.sqrt(this.size);
    this.events.push({ type: 'boom', x, y, player: null });
    for (const f of [...this.foes]) {
      const d = Math.hypot(f.x - x, f.y - y) - FOES[f.kind].radius * this.size;
      if (d < reach && f.hp > 0 && this.sees({ x, y }, f)) this.strike(f, damage * (1 - 0.5 * Math.max(0, d / reach)), by, 0, trap);
    }
    if (!hurts) return;
    for (const p of this.players) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (!p.out && d < reach + RADIUS * this.size && this.sees({ x, y }, p)) this.hurt(p, hurts, ((p.x - x) / Math.max(1, d)) * 520, -300);
    }
  }

  /** Explodieren Fässer und Minen aus dem Level, trifft das auch die Gegner. */
  protected blast(x: number, y: number, radius: number, damage: number, owner: Guard | null): void {
    super.blast(x, y, radius, damage, owner);
    const reach = radius * Math.sqrt(this.size);
    for (const f of [...this.foes]) if (Math.hypot(f.x - x, f.y - y) < reach && this.sees({ x, y }, f)) this.strike(f, damage * 1.5, null, 0);
  }

  private moveShot(s: Shot, dt: number): boolean {
    if ((s.life -= dt) <= 0) return false;
    const b = { x: s.x + s.vx * dt, y: s.y + s.vy * dt };
    const t = this.until(s, b);
    const boom = (x: number, y: number): boolean => {
      if (s.kind === 'rocket') this.explode(x, y, 165, s.damage, s.owner, 0);
      return false;
    };
    if (t < 1) {
      const v = Math.max(1, Math.hypot(s.vx, s.vy));
      return boom(s.x + (b.x - s.x) * t - (s.vx / v) * 4, s.y + (b.y - s.y) * t - (s.vy / v) * 4);
    }
    s.x = b.x;
    s.y = b.y;
    if (s.x < -80 || s.x > this.level.width + 80 || s.y < -300 || s.y > this.level.height + 80) return false;
    for (const f of this.foes) {
      const r = (FOES[f.kind].radius + 7) * this.size;
      const [dx, dy] = [f.x - s.x, f.y - s.y];
      if (dx > r || dx < -r || dy > r || dy < -r || dx * dx + dy * dy > r * r || f.hp <= 0) continue;
      if (s.kind === 'rocket') return boom(s.x, s.y);
      this.strike(f, s.damage, s.owner, s.vx / Math.max(1, Math.hypot(s.vx, s.vy)), s.kind === 'tracer');
      return false;
    }
    if (this.machines?.hit(s.x, s.y, 8 * this.size, s.damage)) return boom(s.x, s.y);
    return true;
  }

  // ---------- Schaden an uns ----------
  protected burn(p: Guard): void {
    this.emit('burn', p);
    p.vy = -JUMP_SPEED * 1.1 * Math.sqrt(this.size);
    p.safe = 0.5;
    this.hurt(p, 25, 0, 0);
  }

  protected harm(p: Guard, damage: number, vx: number, vy: number): void {
    if (p.hurtWait > 0) return;
    this.hurt(p, damage, vx, vy);
    p.hurtWait = 0.55;
  }

  protected heal(p: Guard, amount: number): boolean {
    if (p.hp >= this.maxHp(p)) return false;
    p.hp = Math.min(this.maxHp(p), p.hp + amount);
    return true;
  }

  protected giveShield(p: Guard, seconds: number): void {
    p.shield = Math.max(p.shield, seconds);
  }

  hurt(p: Guard, damage: number, vx = 0, vy = 0): void {
    if (p.out || p.shield > 0 || this.phase === 'won') return;
    if (vx || vy) {
      p.vx += vx;
      p.vy += vy;
      p.loose = 0.25;
      p.ground = null;
    }
    p.hp -= damage * this.level.rules.damage;
    p.calm = 0;
    this.emit('hit', p);
    if (p.hp > 0) return;
    p.hp = 0;
    this.emit('out', p);
    // Beim Aufwärmen steht man gleich wieder auf.
    if (this.phase !== 'play') return this.raise(p, 1);
    p.out = true;
    p.down = BLEED;
    p.help = 0;
    p.vx = p.vy = 0;
    p.power = null;
    p.run.downs++;
  }

  private raise(p: Guard, share: number): void {
    // Wer schon ausgefallen war, kommt am Start wieder herein.
    const lost = p.down <= 0;
    Object.assign(p, { out: false, down: 0, help: 0, hp: this.maxHp(p) * share, shield: 2, vx: 0, vy: 0, ground: null });
    if (lost) this.spawn(p);
    this.emit('revive', p);
  }

  private hurtReactor(damage: number): void {
    const r = this.reactor;
    if (this.phase !== 'play' || r.hp <= 0) return;
    r.hp -= damage;
    if (this.alarm <= 0) {
      this.alarm = 0.5;
      r.flash = 0.12;
      this.events.push({ type: 'alarm', x: r.x, y: r.y - 60 * this.size, player: null });
    }
    if (r.hp > 0) return;
    r.hp = 0;
    this.finish(false);
  }

  // ---------- Takt ----------
  protected tick(dt: number): void {
    this.reactor.flash = Math.max(0, this.reactor.flash - dt);
    this.alarm -= dt;
    for (const p of this.players) this.guard(p, dt);
    this.shots = this.shots.filter((s) => this.moveShot(s, dt));
    this.rays = this.rays.filter((r) => (r.life -= dt) > 0);
    if (this.phase !== 'play') return;
    if (this.stage === 'build') {
      this.left -= dt;
      if (this.left <= 0 || (this.players.length > 0 && this.players.every((p) => p.ready))) this.fight();
    } else {
      this.arrive(dt);
    }
    const slow = this.players.some((p) => !p.out && p.power?.id === 'slow') ? 0.5 : 1;
    this.chill(dt);
    for (const f of this.foes) if (f.hp > 0) this.moveFoe(f, dt, slow);
    // Ein Treffer am Reaktor kann das Spiel mitten in der Schleife beenden.
    if ((this.phase as string) !== 'play') return;
    this.runTraps(dt);
    this.moveOrbs(dt);
    this.moveHearts(dt);
    this.foes = this.foes.filter((f) => f.hp > 0);
    this.built = this.built.filter((b) => b.hp > 0);
    if ((this.phase as string) !== 'play') return;
    this.rescueAll(dt);
    if (this.stage === 'fight' && !this.remaining) this.clear();
  }

  private guard(p: Guard, dt: number): void {
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.shield = Math.max(0, p.shield - dt);
    p.wantsShot = Math.max(0, p.wantsShot - dt);
    p.hurtWait = Math.max(0, p.hurtWait - dt);
    p.calm += dt;
    moveLook(p, dt);
    if (p.out) return this.lie(p, dt);
    if (p.calm > 5 && this.phase === 'play') p.hp = Math.min(this.maxHp(p), p.hp + 9 * dt);
    const ready = p.cooldown === 0 && p.stunned === 0 && !p.carry && this.phase !== 'countdown' && this.phase !== 'won';
    if (ready && (p.input.trigger || p.wantsShot > 0)) this.shoot(p);
  }

  /** Am Boden: herunterfallen, verbluten oder von Mitspielern aufgehoben werden. */
  private lie(p: Guard, dt: number): void {
    if (p.down <= 0) return;
    const r = RADIUS * this.size;
    const floor = this.level.platforms[Paths.under(this.level, p)];
    if (floor) p.y = Math.min(p.y + 900 * dt, Math.max(p.y, yAt(floor, Math.min(floor.b.x, Math.max(floor.a.x, p.x))) - r));
    const mate = this.players.find((q) => !q.out && Math.hypot(q.x - p.x, q.y - p.y) < 78 * this.size);
    if (!mate) {
      p.help = Math.max(0, p.help - dt * 0.5);
      p.down = Math.max(0, p.down - dt);
      return;
    }
    p.help += dt / REVIVE;
    if (p.help < 1) return;
    mate.run.helps++;
    this.mark(mate, 'helps');
    this.raise(p, 0.5);
  }

  /** Liegen alle, holt der Reaktor sie mit Notstrom zurück. Reicht er nicht, ist es vorbei. */
  private rescueAll(dt: number): void {
    if (!this.players.length || this.players.some((p) => !p.out)) {
      this.rescue = 0;
      return;
    }
    if (this.rescue === 0) this.rescue = 3.5;
    this.rescue -= dt;
    if (this.rescue > 0) return;
    this.rescue = 0;
    const cost = this.reactor.max * RESCUE_COST;
    if (this.reactor.hp <= cost) {
      this.reactor.hp = 0;
      return this.finish(false);
    }
    this.reactor.hp -= cost;
    this.reactor.flash = 0.3;
    this.players.forEach((p) => { p.down = 0; this.raise(p, 0.7); });
    // Eine Druckwelle verschafft Luft, sonst läge man sofort wieder am Boden.
    this.explode(this.reactor.x, this.reactor.y - 60 * this.size, 420, 45, null, 0);
  }

  // ---------- Gegner ----------
  private arrive(dt: number): void {
    this.clock += dt;
    for (const r of this.rifts) r.wake = Math.max(0, r.wake - dt);
    while (this.queue.length && this.queue[0].at <= this.clock && this.foes.length < MOST_FOES && this.rifts.length) {
      const next = this.queue.shift()!;
      const rift = this.rifts[Math.floor(this.random() * this.rifts.length)];
      rift.wake = 0.9;
      this.foes.push(this.foe(next.kind, rift, rift.on));
    }
  }

  private foe(kind: FoeKind, at: Vec2, on: number): Foe {
    const info = FOES[kind];
    const boss = isBoss(kind);
    const hp = info.hp * (boss ? crowd(this.crew) * [0.75, 1, 1.3][this.level.rules.threat - 1] : toughness(this.wave) * (this.plan.twist === 'steel' ? 1.45 : 1));
    return {
      kind, x: at.x, y: at.y - (info.flies ? info.radius + 14 : info.radius) * this.size, vx: 0, vy: 0, hp, max: hp, dir: at.x < this.reactor.x ? 1 : -1, on, leap: null, age: this.random() * 5,
      rise: boss ? 1.4 : 0.55, wait: info.rate * (0.5 + this.random() * 0.5), think: this.random() * 0.3, prey: null, halt: false, flash: 0, cold: 0, fuse: 0,
      pace: 0.88 + this.random() * 0.24, slot: this.random(), act: null, acts: 0,
    };
  }

  private chill(dt: number): void {
    for (const f of this.foes) f.cold = Math.max(0, f.cold - dt);
    for (const b of this.built) {
      if (b.kind !== 'frost') continue;
      const reach = 175 * this.size;
      for (const f of this.foes) {
        if (Math.hypot(f.x - b.x, f.y - b.y) > reach) continue;
        f.cold = 0.25;
        b.hp -= dt * 0.35;
      }
    }
  }

  private moveFoe(f: Foe, dt: number, slow: number): void {
    f.age += dt;
    f.flash = Math.max(0, f.flash - dt);
    if (f.rise > 0) {
      f.rise -= dt;
      return;
    }
    const pace = slow * (f.cold > 0 ? (isBoss(f.kind) ? 0.75 : 0.45) : 1);
    const step = dt * pace;
    f.wait = Math.max(0, f.wait - step);
    f.think -= dt;
    if (f.think <= 0) {
      f.think = 0.22 + this.random() * 0.1;
      f.prey = this.spot(f);
    }
    if (f.prey?.out || f.prey?.power?.id === 'ghost') f.prey = null;
    const speed = FOES[f.kind].speed * this.size * f.pace * (this.plan.twist === 'rush' ? 1.35 : 1) * (this.late && !isBoss(f.kind) ? 1.6 : 1);
    if (isBoss(f.kind)) this.runBoss(f, step, speed);
    else if (FOES[f.kind].flies) this.runDrone(f, step, speed);
    else this.runWalker(f, step, speed);
  }

  /** Nächste sichtbare Figur in Reichweite. */
  private spot(f: Foe): Guard | null {
    const { range, flies } = FOES[f.kind];
    const reach = (range || 230) * this.size;
    let best: Guard | null = null;
    let d = reach;
    for (const p of this.players) {
      if (p.out || p.power?.id === 'ghost') continue;
      const v = distance(p, f);
      // Nahkämpfer verfolgen nur, wer mit ihnen auf derselben Höhe steht.
      if (v >= d || (!range && !flies && Math.abs(p.y - f.y) > 60 * this.size) || !this.sees(f, p)) continue;
      [best, d] = [p, v];
    }
    return best;
  }

  private heart = (): Vec2 => ({ x: this.reactor.x, y: this.reactor.y - 62 * this.size });

  private spit(f: Foe, at: Vec2, speed: number, damage: number, turn = 0): void {
    const a = Math.atan2(at.y - f.y, at.x - f.x) + turn;
    const r = FOES[f.kind].radius * this.size * 0.8;
    const v = speed * Math.sqrt(this.size);
    this.orbs.push({ x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 3.5, damage });
  }

  /** Zieht sich eine Welle hin, stürmen die letzten Gegner los, statt sich irgendwo zu verstecken. */
  private get late(): boolean { return this.clock > (this.plan.kinds.at(-1)?.at ?? 0) + 40; }

  private runWalker(f: Foe, dt: number, speed: number): void {
    const { platforms } = this.level;
    const info = FOES[f.kind];
    const r = info.radius * this.size;
    if (f.fuse > 0) {
      f.fuse -= dt;
      if (f.fuse > 0) return;
      const near = Math.abs(f.x - this.reactor.x) < 150 * this.size && Math.abs(f.y - this.reactor.y) < 150 * this.size;
      f.hp = 0;
      this.explode(f.x, f.y, 150, 70, null, info.damage * 0.8);
      for (const b of this.built) if (Math.hypot(b.x - f.x, b.y - f.y) < 150 * this.size) b.hp -= 60;
      if (near) this.hurtReactor(info.damage);
      return;
    }
    if (f.leap) {
      const l = f.leap;
      l.t += dt / l.time;
      const k = Math.min(1, l.t);
      f.x = l.a.x + (l.b.x - l.a.x) * k;
      f.y = l.a.y + (l.b.y - l.a.y) * k - l.high * 4 * k * (1 - k);
      if (l.t < 1) return;
      f.on = l.to;
      f.leap = null;
    }
    const at = platforms[f.on];
    const paths = this.paths;
    if (!at || !paths) return;
    const home = f.on === paths.home;
    f.y = yAt(at, Math.min(at.b.x, Math.max(at.a.x, f.x))) - r;

    // Was im Weg steht, wird angegriffen: Figuren, Geschütze, zuletzt der Reaktor.
    const bite = (x: number, reach: number): boolean => Math.abs(x - f.x) < reach * this.size + r;
    const guard = this.players.find((p) => !p.out && p.power?.id !== 'ghost' && Math.abs(p.y - f.y) < 46 * this.size + r && bite(p.x, 20));
    const tower = this.built.find((b) => b.kind === 'turret' && b.on === f.on && bite(b.x, 18));
    const core = home && bite(this.reactor.x, REACTOR.half - 12 + f.slot * 64);
    if (info.range) {
      // Schützen bleiben stehen, sobald sie freie Sicht auf ein Ziel haben.
      const goal = f.prey ?? (distance(f, this.reactor) < info.range * this.size && this.sees(f, this.heart()) ? this.heart() : null);
      f.halt = goal !== null && (f.prey !== null || distance(f, this.reactor) < info.range * this.size * (0.45 + 0.4 * f.slot));
      if (goal) f.dir = goal.x > f.x ? 1 : -1;
      if (goal && f.wait === 0) {
        f.wait = info.rate;
        this.spit(f, goal, 430, info.damage, (this.random() - 0.5) * 0.12);
      }
      if (f.halt && !(this.late && !(home && Math.abs(f.x - this.reactor.x) < 200 * this.size))) return;
    }
    if (!info.range && (guard || tower || core)) {
      const x = guard?.x ?? tower?.x ?? this.reactor.x;
      f.dir = x > f.x ? 1 : -1;
      if (f.kind === 'bomber') {
        f.fuse = info.rate;
        return;
      }
      if (f.wait === 0) {
        f.wait = info.rate;
        const hard = f.kind === 'brute';
        // Ein ganzer Schwarm beißt nicht im selben Moment, sonst wäre man sofort am Boden.
        if (guard) {
          if (guard.hurtWait > 0) f.wait = 0.15;
          else {
            guard.hurtWait = 0.3;
            this.hurt(guard, info.damage, f.dir * (hard ? 700 : 260), hard ? -380 : -120);
          }
        } else if (tower) {
          tower.hp -= info.damage;
          tower.flash = 0.12;
        } else this.hurtReactor(info.damage);
      }
      return;
    }
    const step = paths.steps[f.on];
    const chase = f.prey && !home && Math.abs(f.prey.y - f.y) < 60 * this.size && f.prey.x > at.a.x && f.prey.x < at.b.x;
    const goal = chase ? f.prey!.x : home ? this.reactor.x : step ? step.from : f.x;
    const dx = goal - f.x;
    if (Math.abs(dx) > speed * dt + 1) {
      f.dir = dx > 0 ? 1 : -1;
      f.x += f.dir * speed * dt;
      f.vx = f.dir * speed;
    } else if (!home && !chase && step) {
      f.x = step.from;
      const to = platforms[step.next];
      const b = { x: step.to, y: yAt(to, step.to) - r };
      const up = Math.max(0, f.y - b.y);
      f.dir = b.x >= f.x ? 1 : -1;
      f.leap = { t: 0, time: 0.3 + (Math.abs(b.x - f.x) + Math.abs(b.y - f.y) * 0.7) / (620 * this.size), to: step.next, a: { x: f.x, y: f.y }, b, high: 26 * this.size + up * 0.18 };
    }
  }

  /** Bewegt einen Flieger gleitend; an Möbeln rutscht er entlang. */
  private glide(f: Foe, wish: Vec2, speed: number, dt: number): void {
    const k = Math.min(1, dt * 3.2);
    f.vx += (wish.x * speed - f.vx) * k;
    f.vy += (wish.y * speed - f.vy) * k;
    const stuck = !this.paths?.free(f);
    const { size } = this;
    const { box } = this.level;
    const go = (x: number, y: number): void => {
      if (!stuck && !this.paths!.free({ x, y })) return;
      f.x = Math.min(box.x + box.w - 24 * size, Math.max(box.x + 24 * size, x));
      f.y = Math.min(box.y + box.h - 24 * size, Math.max(box.y + 24 * size, y));
    };
    go(f.x + f.vx * dt, f.y);
    go(f.x, f.y + f.vy * dt);
    if (Math.abs(f.vx) > 12) f.dir = f.vx > 0 ? 1 : -1;
  }

  private runDrone(f: Foe, dt: number, speed: number): void {
    const info = FOES[f.kind];
    const core = this.heart();
    // Etwa die Hälfte jagt Figuren, der Rest hält auf den Reaktor zu.
    const seesCore = distance(f, core) < info.range * (this.late ? 0.5 : 0.8) * this.size && this.sees(f, core);
    const target: Vec2 | null = f.prey && (f.slot < 0.5 || !seesCore) ? f.prey : seesCore ? core : null;
    let wish = this.paths?.heading(f) ?? { x: 0, y: 0 };
    if (target) {
      // Auf Abstand kreisen, damit man sie treffen kann und sie nicht übereinander hängen.
      const d = Math.max(1, distance(f, target));
      const want = (190 + 150 * f.slot) * this.size;
      const away = Math.max(-1, Math.min(1, (d - want) / 120));
      const spin = Math.sin(f.age * 0.9 + f.slot * 9) * 0.7;
      const [nx, ny] = [(target.x - f.x) / d, (target.y - f.y) / d];
      wish = { x: nx * away - ny * spin, y: ny * away + nx * spin - 0.25 };
      if (f.wait === 0) {
        f.wait = info.rate * (0.85 + 0.3 * this.random());
        this.spit(f, target, 400, info.damage);
      }
    }
    this.glide(f, wish, speed, dt);
    if (target) f.dir = target.x > f.x ? 1 : -1;
  }

  /** Bosse kündigen jeden Angriff an. In dieser Zeit liegt der Kern frei und nimmt mehr Schaden. */
  private runBoss(f: Foe, dt: number, speed: number): void {
    const info = FOES[f.kind];
    const share = f.hp / f.max;
    const core = this.heart();
    if (f.act) {
      const { act } = f;
      act.left -= dt;
      this.glide(f, { x: 0, y: 0 }, speed, dt);
      if (act.left > 0) return;
      f.act = null;
      f.wait = info.rate * (0.55 + 0.45 * share);
      if (act.id === 'fan') {
        const n = f.kind === 'core' ? 9 : 5;
        for (let i = 0; i < n; i++) this.spit(f, act.aim, 380, info.damage, (i - (n - 1) / 2) * 0.17);
      } else if (act.id === 'brood') {
        const on = this.level.platforms.length ? Paths.under(this.level, f, (i) => this.paths!.far[i] < Infinity) : -1;
        for (let i = 0; i < Math.round(2 + 1.4 * crowd(this.crew)); i++) {
          if (this.foes.length >= MOST_FOES || on < 0) break;
          const fly = i % 3 === 2;
          const foe = this.foe(fly ? 'drone' : 'crawler', { x: f.x, y: f.y }, on);
          foe.y = f.y + 30 * this.size;
          foe.rise = 0;
          if (!fly) {
            const p = this.level.platforms[on];
            const x = Math.min(p.b.x, Math.max(p.a.x, f.x + (i - 2) * 50 * this.size));
            foe.leap = { t: 0, time: 0.6, to: on, a: { x: f.x, y: foe.y }, b: { x, y: yAt(p, x) - FOES.crawler.radius * this.size }, high: 20 };
          }
          this.foes.push(foe);
        }
      } else this.beam(f, act.aim);
      return;
    }
    const d = distance(f, core);
    const inSight = d < 700 * this.size && this.sees(f, core);
    const wish = inSight ? { x: Math.cos(f.age * 0.5) * 0.9 + (d > 420 * this.size ? (core.x - f.x) / d : 0), y: Math.sin(f.age * 0.8) * 0.5 + (d > 420 * this.size ? (core.y - f.y) / d : f.y > core.y - 170 * this.size ? -0.8 : 0) }
      : this.paths?.heading(f) ?? { x: 0, y: 0 };
    this.glide(f, wish, speed, dt);
    if (f.wait > 0) return;
    f.acts++;
    const list = f.kind === 'core' && share < 0.6 ? (['fan', 'beam', 'brood', 'beam'] as const) : (['fan', 'fan', 'brood'] as const);
    const id = list[f.acts % list.length];
    const target = f.prey ?? (inSight ? core : null);
    if (id !== 'brood' && !target) return;
    f.act = { id, left: id === 'beam' ? 1.15 : 0.75, aim: target ? { x: target.x, y: target.y } : core };
    f.dir = (target ?? core).x > f.x ? 1 : -1;
  }

  /** Der angekündigte Strahl des Schwarmkerns. Wer aus der Linie springt, bleibt heil. */
  private beam(f: Foe, aim: Vec2): void {
    const { end, dir, long } = this.beamLine(f, aim);
    const near = (p: Vec2, r: number): boolean => {
      const along = (p.x - f.x) * dir.x + (p.y - f.y) * dir.y;
      return along > 0 && along < long + r && Math.abs((p.x - f.x) * dir.y - (p.y - f.y) * dir.x) < r;
    };
    for (const p of this.players) if (near(p, (RADIUS + 12) * this.size)) this.hurt(p, 38, dir.x * 500, -260);
    for (const b of this.built) if (near({ x: b.x, y: b.y - 20 * this.size }, 36 * this.size)) b.hp -= 60;
    this.rays.push({ points: [{ x: f.x, y: f.y }, end], life: 0.45, color: '#ff2f5e', wild: false, width: 13 });
    if (near(this.heart(), 56 * this.size)) this.hurtReactor(36);
  }

  beamLine(f: Foe, aim: Vec2): { end: Vec2; dir: Vec2; long: number } {
    const d = Math.max(1, distance(f, aim));
    const dir = { x: (aim.x - f.x) / d, y: (aim.y - f.y) / d };
    const far = { x: f.x + dir.x * 2400, y: f.y + dir.y * 2400 };
    const long = 2400 * this.until(f, far);
    return { end: { x: f.x + dir.x * long, y: f.y + dir.y * long }, dir, long };
  }

  private moveOrbs(dt: number): void {
    const core = this.heart();
    const { size } = this;
    this.orbs = this.orbs.filter((o) => {
      if ((o.life -= dt) <= 0) return false;
      const b = { x: o.x + o.vx * dt, y: o.y + o.vy * dt };
      if (this.until(o, b) < 1) return false;
      Object.assign(o, b);
      for (const p of this.players) {
        if (p.out || Math.hypot(p.x - o.x, p.y - o.y) > (RADIUS + 9) * size) continue;
        this.hurt(p, o.damage, o.vx * 0.35, -60);
        return false;
      }
      for (const t of this.built) {
        if (t.kind !== 'turret' || Math.hypot(t.x - o.x, t.y - 24 * size - o.y) > 30 * size) continue;
        t.hp -= o.damage;
        t.flash = 0.12;
        return false;
      }
      if (Math.abs(o.x - core.x) < REACTOR.half * 0.8 * size && Math.abs(o.y - core.y) < 58 * size) {
        this.hurtReactor(o.damage);
        return false;
      }
      return true;
    });
  }

  private runTraps(dt: number): void {
    const { size } = this;
    for (const b of this.built) {
      b.flash = Math.max(0, b.flash - dt);
      b.wait = Math.max(0, b.wait - dt);
      const stands = (f: Foe, half: number): boolean => !FOES[f.kind].flies && f.rise <= 0 && Math.abs(f.x - b.x) < half * size && Math.abs(f.y + FOES[f.kind].radius * size - b.y) < 34 * size;
      if (b.kind === 'mine') {
        if (!this.foes.some((f) => f.hp > 0 && f.rise <= 0 && Math.hypot(f.x - b.x, f.y - b.y) < (FOES[f.kind].radius + 34) * size)) continue;
        b.hp = 0;
        this.explode(b.x, b.y - 8 * size, 185, 135, b.owner, 0, true);
      } else if (b.kind === 'zap') {
        if (b.wait > 0) continue;
        for (const f of this.foes) {
          if (f.hp <= 0 || !stands(f, 92 + FOES[f.kind].radius * 0.5) || b.hp <= 0) continue;
          b.wait = 0.35;
          b.flash = 0.2;
          b.hp -= 13;
          this.events.push({ type: 'zap', x: f.x, y: b.y - 10, player: null });
          this.strike(f, 20 * toughness(this.wave), b.owner, 0, true);
        }
      } else if (b.kind === 'turret') this.runTurret(b, dt);
    }
  }

  private runTurret(b: Built, dt: number): void {
    const { size } = this;
    const at = { x: b.x, y: b.y - 34 * size };
    let best: Foe | null = null;
    let d = 640 * size;
    for (const f of this.foes) {
      const v = distance(f, at);
      if (f.hp > 0 && f.rise <= 0 && v < d && (v < 60 || b.wait > 0 || this.sees(at, f))) [best, d] = [f, v];
    }
    if (!best) return;
    const want = Math.atan2(best.y - at.y, best.x - at.x);
    const turn = Math.atan2(Math.sin(want - b.aim), Math.cos(want - b.aim));
    b.aim += turn * Math.min(1, dt * 12);
    if (b.wait > 0 || Math.abs(turn) > 0.25) return;
    b.wait = 0.26;
    const v = 1300 * Math.sqrt(size);
    this.shots.push({ kind: 'tracer', x: at.x + Math.cos(b.aim) * 30 * size, y: at.y + Math.sin(b.aim) * 30 * size, vx: Math.cos(b.aim) * v, vy: Math.sin(b.aim) * v, life: 0.7, damage: 10 * toughness(this.wave), owner: b.owner });
  }

  private moveHearts(dt: number): void {
    const r = 20 * this.size;
    this.hearts = this.hearts.filter((h) => {
      if ((h.life -= dt) <= 0) return false;
      const floor = this.level.platforms[Paths.under(this.level, h)];
      if (floor) h.y = Math.min(h.y + 260 * dt, Math.max(h.y, yAt(floor, Math.min(floor.b.x, Math.max(floor.a.x, h.x))) - r));
      const p = this.players.find((q) => !q.out && Math.hypot(q.x - h.x, q.y - h.y) < (RADIUS + 24) * this.size);
      if (!p || !this.heal(p, 40)) return true;
      this.emit('pickup', p);
      return false;
    });
  }
}
