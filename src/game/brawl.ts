import { distance, type Vec2 } from '../geometry';
import { Arena, BOT, IDLE, JUMP_SPEED, RADIUS, type Player } from './arena';
import { crossing, hop, isClear, yAt } from './level';

export type WeaponId = 'blaster' | 'bazooka' | 'grenade' | 'laser' | 'confetti' | 'hook';
export interface Weapon {
  name: string;
  color: string;
  /** Schüsse, bis wieder der Blaster dran ist. */
  ammo: number;
  cooldown: number;
}
export const WEAPONS: Record<WeaponId, Weapon> = {
  blaster: { name: 'Blaster', color: '#ffffff', ammo: Infinity, cooldown: 0.32 },
  bazooka: { name: 'Bazooka', color: '#ff7a3c', ammo: 3, cooldown: 0.8 },
  grenade: { name: 'Granaten', color: '#8dff5a', ammo: 4, cooldown: 0.6 },
  laser: { name: 'Laser', color: '#ff4ad8', ammo: 4, cooldown: 0.7 },
  confetti: { name: 'Konfettikanone', color: '#ffe14a', ammo: 5, cooldown: 0.55 },
  hook: { name: 'Enterhaken', color: '#7fd4ff', ammo: 8, cooldown: 0.5 },
};
const CRATE_WEAPONS = (Object.keys(WEAPONS) as WeaponId[]).filter((w) => w !== 'blaster');


export interface Fighter extends Player {
  hp: number;
  lives: number;
  weapon: WeaponId;
  ammo: number;
  cooldown: number;
  respawn: number;
  /** Blinkt und ist unverwundbar. */
  shield: number;
  hook: { x: number; y: number; time: number } | null;
  wantsShot: number;
  /** Geglättete Zielrichtung, mit der gezeichnet und geschossen wird. */
  look: number;
  hurtWait: number;
  /** Wer zuletzt getroffen hat; ihm gehört der Abschuss, auch wenn erst die Lava den Rest erledigt. */
  hitBy: { player: Fighter; time: number } | null;
}

export const GRENADE_SPEED = 1050;

type Aimer = Pick<Fighter, 'input' | 'dir' | 'look'>;
/** Zielrichtung: waagerecht in Blickrichtung, mit dem Joystick stufenlos bis ganz nach oben oder unten. */
export function aimDirection(p: Aimer): Vec2 {
  if (p.input.dir) return p.input.dir;
  const angle = (p.input.aim * Math.PI) / 2;
  return { x: Math.cos(angle) * p.dir, y: Math.sin(angle) };
}

export const lookDirection = (p: Aimer): Vec2 => ({ x: Math.cos(p.look) * p.dir, y: Math.sin(p.look) });

/** Füllt die Lücken zwischen zwei Nachrichten vom Handy, damit die Waffe gleitet statt zu springen. */
export function moveLook(p: Aimer, dt: number): void {
  const target = aimDirection(p);
  if (p.input.dir && Math.abs(target.x) > 0.05) {
    const facing = target.x > 0 ? 1 : -1;
    p.dir = facing;
  }
  const angle = Math.atan2(target.y, Math.max(0, target.x * p.dir));
  // Der eine Joystick von Controller 1 zielt nur nebenbei, dort gleitet die Waffe etwas ruhiger.
  p.look += (angle - p.look) * (1 - Math.exp(-dt / (p.input.controller === 1 ? 0.05 : 0.025)));
}

export interface Shot {
  kind: 'bullet' | 'rocket' | 'grenade' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  owner: Fighter;
}
export interface Beam { a: Vec2; b: Vec2; life: number; color: string }
export interface Crate { x: number; y: number; vy: number; on: boolean; item: WeaponId | 'heart' }

/** Möbelkrieg: Treffer kosten Energie, leere Energie kostet ein Leben, der Letzte gewinnt. */
export class Brawl extends Arena<Fighter> {
  readonly id = 'brawl';
  protected withBot = true;
  shots: Shot[] = [];
  beams: Beam[] = [];
  crates: Crate[] = [];
  private nextCrate = 3;
  private botThinks = 0;
  /** Von wem die laufende Explosion stammt. */
  private source: Fighter | null = null;

  protected create(base: Player): Fighter {
    return {
      ...base, hp: this.level.rules.health, lives: this.phase === 'lobby' ? this.level.rules.lives : 0, out: this.phase !== 'lobby',
      weapon: 'blaster', ammo: Infinity, cooldown: 0, respawn: 0, shield: 1.5, hook: null, wantsShot: 0, look: 0, hurtWait: 0, hitBy: null,
    };
  }

  protected prepare(): void {
    this.clear();
    this.players.forEach((p) => this.refill(p));
  }

  protected reset(): void {
    this.clear();
    this.players.forEach((p) => {
      this.refill(p);
      this.spawn(p);
    });
  }

  private clear(): void {
    this.shots = [];
    this.beams = [];
    this.crates = [];
    this.nextCrate = 3;
  }

  private refill(p: Fighter): void {
    Object.assign(p, { hp: this.level.rules.health, lives: this.level.rules.lives, out: false, respawn: 0, shield: 1.5, hook: null, stunned: 0, hitBy: null });
    this.arm(p, 'blaster');
  }

  private arm(p: Fighter, weapon: WeaponId): void {
    p.weapon = weapon;
    p.ammo = WEAPONS[weapon].ammo;
    p.cooldown = 0;
  }

  private center = (p: Fighter): Vec2 => ({ x: p.x, y: p.y });
  private targets = (p: Fighter): Fighter[] => this.players.filter((q) => q !== p && !q.out);

  /** Ein kurzer Druck zählt auch, wenn die Waffe noch einen Moment braucht. */
  protected fire(p: Fighter): void {
    p.wantsShot = 0.18;
  }

  /** Hilft auf dem Handy: Zielt man fast auf einen Gegner, trifft man ihn auch. */
  private direction(p: Fighter): Vec2 {
    const dir = lookDirection(p);
    const near = this.targets(p)
      .map((q) => ({ dx: q.x - p.x, dy: q.y - p.y, d: distance(p, q) }))
      .filter((q) => q.d > 1 && q.d < 1100 && (q.dx * dir.x + q.dy * dir.y) / q.d > 0.985)
      .sort((a, b) => a.d - b.d)[0];
    return near && p.weapon !== 'grenade' ? { x: near.dx / near.d, y: near.dy / near.d } : dir;
  }

  private shoot(p: Fighter): void {
    p.wantsShot = 0;
    const dir = this.direction(p);
    const weapon = p.weapon;
    const k = Math.sqrt(this.size);
    p.cooldown = WEAPONS[weapon].cooldown * (p.power?.id === 'rapid' ? 0.45 : 1);
    p.shield = 0;
    const add = (kind: Shot['kind'], angle: number, speed: number): void => {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const d = { x: dir.x * c - dir.y * s, y: dir.x * s + dir.y * c };
      this.shots.push({ kind, x: p.x + d.x * RADIUS * this.size, y: p.y + d.y * RADIUS * this.size, vx: d.x * speed * k, vy: d.y * speed * k, age: 0, owner: p });
    };
    if (weapon === 'blaster') add('bullet', 0, 1250);
    else if (weapon === 'bazooka') {
      add('rocket', 0, 950);
      this.shove(p, -dir.x * 260, -dir.y * 260);
    } else if (weapon === 'grenade') add('grenade', 0, GRENADE_SPEED);
    else if (weapon === 'confetti') for (let i = 0; i < 7; i++) add('confetti', (i - 3) * 0.09 + (this.random() - 0.5) * 0.06, 1000 + this.random() * 250);
    else if (weapon === 'laser') this.shootLaser(p, dir);
    else this.throwHook(p, dir);
    this.emit('shot', p);
    if (--p.ammo <= 0) this.arm(p, 'blaster');
  }

  /** Erste getroffene Kante auf dem Weg; ergänzte Stufen lassen Schüsse durch. */
  private wall(a: Vec2, b: Vec2, helpers = false): { t: number; edge: { a: Vec2; b: Vec2 } } | null {
    let hit: { t: number; edge: { a: Vec2; b: Vec2 } } | null = null;
    for (const edge of helpers ? [...this.level.edges, ...this.level.platforms.filter((p) => p.helper)] : this.level.edges) {
      const t = crossing(a, b, edge);
      if (t !== null && (!hit || t < hit.t)) hit = { t, edge };
    }
    return hit;
  }

  private along(p: Fighter, dir: Vec2, reach: number, helpers = false): { a: Vec2; b: Vec2; free: boolean } {
    const a = this.center(p);
    const end = { x: a.x + dir.x * reach, y: a.y + dir.y * reach };
    const hit = this.wall(a, end, helpers);
    return { a, b: hit ? { x: a.x + dir.x * reach * hit.t, y: a.y + dir.y * reach * hit.t } : end, free: !hit };
  }

  private onLine(p: Fighter, a: Vec2, b: Vec2): { q: Fighter; d: number }[] {
    const len = Math.max(1, distance(a, b));
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    return this.targets(p)
      .map((q) => ({ q, d: (q.x - a.x) * d.x + (q.y - a.y) * d.y, off: Math.abs((q.x - a.x) * d.y - (q.y - a.y) * d.x) }))
      .filter((h) => h.d > 0 && h.d < len + RADIUS * this.size && h.off < RADIUS * 1.15 * this.size)
      .sort((x, y) => x.d - y.d);
  }

  private shootLaser(p: Fighter, dir: Vec2): void {
    const { a, b } = this.along(p, dir, 2600);
    for (const { q } of this.onLine(p, a, b)) this.hurt(q, 38, dir.x * 420, dir.y * 420 - 150, p);
    const steps = Math.ceil(distance(a, b) / 30);
    for (let i = 1, left = 3; i <= steps && left > 0; i++) {
      if (this.machines?.hit(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, 6, 38)) left--;
    }
    this.beams.push({ a, b, life: 0.3, color: WEAPONS.laser.color });
  }

  private throwHook(p: Fighter, dir: Vec2): void {
    // Möbel gehen vor; ergänzte Stufen zählen nur, wenn dahinter nichts zum Festhalten ist.
    const real = this.along(p, dir, 800);
    const { a, b, free } = real.free ? this.along(p, dir, 800, true) : real;
    const caught = this.onLine(p, a, b)[0];
    if (caught) {
      this.hurt(caught.q, 12, -dir.x * 1000, -dir.y * 1000 - 250, p);
      this.beams.push({ a, b: this.center(caught.q), life: 0.25, color: WEAPONS.hook.color });
      return;
    }
    if (free) this.beams.push({ a, b, life: 0.2, color: WEAPONS.hook.color });
    else p.hook = { ...b, time: 0.9 };
  }

  protected carried(p: Fighter, dt: number): boolean {
    if (!p.hook) return false;
    p.hook.time -= dt;
    const dx = p.hook.x - p.x;
    const dy = p.hook.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < RADIUS * 1.15 * this.size || p.hook.time <= 0) {
      // Kleiner Schwung nach oben, damit man auf der Kante landet statt darunter.
      p.vy = dy <= RADIUS * this.size ? -JUMP_SPEED * 0.65 * Math.sqrt(this.size) : 0;
      p.loose = 0.3;
      p.hook = null;
      return false;
    }
    p.vx = (dx / d) * 1150;
    p.vy = (dy / d) * 1150;
    p.ground = null;
    return true;
  }

  private shove(p: Fighter, vx: number, vy: number): void {
    p.vx += vx;
    p.vy += vy;
    p.loose = 0.35;
    p.ground = null;
  }

  protected burn(p: Fighter): void {
    this.emit('burn', p);
    p.hook = null;
    p.vy = -JUMP_SPEED * 1.1 * Math.sqrt(this.size);
    p.safe = 0.5;
    this.hurt(p, 34, 0, 0);
  }

  hurt(p: Fighter, damage: number, vx: number, vy: number, by: Fighter | null = this.source): void {
    if (p.out || p.shield > 0 || this.phase === 'won') return;
    p.hook = null;
    this.shove(p, vx, vy);
    if (by && by !== p) p.hitBy = { player: by, time: 4 };
    p.hp -= damage * this.level.rules.damage;
    this.emit('hit', p);
    if (p.hp > 0) return;
    p.hp = 0;
    p.out = true;
    p.respawn = this.level.rules.respawn;
    this.emit('out', p);
    // Beim Aufwärmen in der Lobby kostet nichts ein Leben.
    if (this.phase !== 'play') return;
    p.lives--;
    if (p.hitBy) this.mark(p.hitBy.player, 'kills');
    p.hitBy = null;
  }

  protected harm(p: Fighter, damage: number, vx: number, vy: number): void {
    // Dauerhafte Gefahren sollen nicht in jedem Rechenschritt treffen.
    if (p.hurtWait > 0) return;
    const before = p.hp;
    this.hurt(p, damage, vx, vy);
    if (p.hp < before) p.hurtWait = 0.55;
  }

  protected heal(p: Fighter, amount: number): boolean {
    if (p.hp >= this.level.rules.health) return false;
    p.hp = Math.min(this.level.rules.health, p.hp + amount);
    return true;
  }

  protected giveWeapon(p: Fighter): boolean {
    if (p.weapon !== 'blaster') return false;
    this.arm(p, CRATE_WEAPONS[Math.floor(this.random() * CRATE_WEAPONS.length)]);
    return true;
  }

  protected giveShield(p: Fighter, seconds: number): void {
    p.shield = Math.max(p.shield, seconds);
  }

  protected blast(x: number, y: number, radius: number, damage: number, owner: Fighter | null): void {
    // Explosionen von Waffen treffen auch kurz nach einem anderen Treffer.
    if (owner) this.players.forEach((p) => { p.hurtWait = 0; });
    const before = this.source;
    this.source = owner;
    super.blast(x, y, radius, damage, owner);
    this.source = before;
  }

  protected tick(dt: number): void {
    this.think(dt);
    for (const p of this.players) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.shield = Math.max(0, p.shield - dt);
      p.wantsShot = Math.max(0, p.wantsShot - dt);
      p.hurtWait = Math.max(0, p.hurtWait - dt);
      if (p.hitBy && (p.hitBy.time -= dt) <= 0) p.hitBy = null;
      moveLook(p, dt);
      const ready = !p.out && !p.hook && p.cooldown === 0 && p.stunned === 0 && this.phase !== 'countdown' && this.phase !== 'won';
      if (ready && (p.input.trigger || p.wantsShot > 0)) this.shoot(p);
      if (!p.out || (p.lives <= 0 && this.phase !== 'lobby')) continue;
      p.respawn -= dt;
      if (p.respawn > 0) continue;
      p.out = false;
      p.hp = this.level.rules.health;
      p.shield = 2;
      p.hook = null;
      this.arm(p, 'blaster');
      this.spawn(p);
    }
    this.shots = this.shots.filter((s) => this.moveShot(s, dt));
    this.beams = this.beams.filter((b) => (b.life -= dt) > 0);
    this.moveCrates(dt);
    if (this.phase === 'play') {
      const alive = this.players.filter((p) => p.lives > 0);
      if (alive.length === 1) this.win(alive[0]);
      else if (!alive.length) this.toLobby();
    }
  }

  /** Bewegt ein Geschoss und meldet, ob es weiterfliegt. */
  private moveShot(s: Shot, dt: number): boolean {
    s.age += dt;
    const gravity = { bullet: 0, rocket: 180, grenade: 1500, confetti: 500 }[s.kind];
    s.vy += gravity * dt;
    const a = { x: s.x, y: s.y };
    const b = { x: s.x + s.vx * dt, y: s.y + s.vy * dt };
    const boom = (): boolean => {
      // Ein Stück vor der Wand zünden, sonst verdeckt die getroffene Kante alles.
      const v = Math.max(1, Math.hypot(s.vx, s.vy));
      const at = { x: s.x - (s.vx / v) * 4, y: s.y - (s.vy / v) * 4 };
      if (s.kind === 'rocket') this.blast(at.x, at.y, 150, 52, s.owner);
      if (s.kind === 'grenade') this.blast(at.x, at.y, 175, 62, s.owner);
      return false;
    };
    const hit = this.wall(a, b);
    if (hit) {
      const { t, edge } = hit;
      s.x = a.x + (b.x - a.x) * t;
      s.y = a.y + (b.y - a.y) * t;
      if (s.kind !== 'grenade') return boom();
      const len = distance(edge.a, edge.b);
      const n = { x: (edge.b.y - edge.a.y) / len, y: -(edge.b.x - edge.a.x) / len };
      const v = s.vx * n.x + s.vy * n.y;
      s.vx = (s.vx - 2 * v * n.x) * 0.6;
      s.vy = (s.vy - 2 * v * n.y) * 0.6;
      const side = v < 0 ? 1 : -1;
      s.x += n.x * side * 2;
      s.y += n.y * side * 2;
    } else {
      s.x = b.x;
      s.y = b.y;
    }
    if (s.kind === 'grenade' && s.age > 1.5) return boom();
    if (s.kind === 'confetti' && s.age > 0.45) return false;
    if (s.x < -80 || s.x > this.level.width + 80 || s.y < -900 || s.y > this.level.height + 80) return false;
    if (this.machines?.hit(s.x, s.y, 8 * this.size, s.kind === 'bullet' ? 17 : 9)) {
      return boom();
    }
    for (const p of this.targets(s.owner)) {
      if (Math.hypot(p.x - s.x, p.y - s.y) > (RADIUS + (s.kind === 'confetti' ? 6 : 10)) * this.size) continue;
      if (s.kind === 'rocket' || s.kind === 'grenade') return boom();
      const v = Math.hypot(s.vx, s.vy);
      const push = s.kind === 'bullet' ? 300 : 130;
      this.hurt(p, s.kind === 'bullet' ? 17 : 9, (s.vx / v) * push, (s.vy / v) * push - 60, s.owner);
      return false;
    }
    return true;
  }

  private moveCrates(dt: number): void {
    const every = this.level.rules.crates;
    this.nextCrate -= dt;
    if (every > 0 && this.nextCrate <= 0 && this.phase !== 'countdown' && this.phase !== 'won') {
      this.nextCrate = every * (0.75 + this.random() * 0.5);
      if (this.crates.length < 4) {
        const item = this.random() < 0.18 ? 'heart' : CRATE_WEAPONS[Math.floor(this.random() * CRATE_WEAPONS.length)];
        const { box, solids } = this.level;
        const x = box.x + box.w * (0.06 + 0.88 * this.random());
        // Kisten starten oben im Spielfeld, unter Decken an der ersten freien Stelle.
        let y = box.y;
        while (y < box.y + box.h && !isClear(solids, x, y, 26 * this.size)) y += 12;
        if (y < box.y + box.h) this.crates.push({ x, y, vy: 170, on: false, item });
      }
    }
    const half = 24 * this.size;
    this.crates = this.crates.filter((c) => {
      if (!c.on) {
        const from = c.y + half;
        c.y += c.vy * dt;
        for (const f of this.level.platforms) {
          if (c.x < f.a.x || c.x > f.b.x) continue;
          const y = yAt(f, c.x);
          if (from <= y && c.y + half >= y) {
            c.y = y - half;
            c.on = true;
          }
        }
      }
      const taker = this.players.find((p) => !p.out && Math.hypot(p.x - c.x, p.y - c.y) < (RADIUS + 28) * this.size);
      if (!taker) return true;
      if (c.item === 'heart') taker.hp = Math.min(this.level.rules.health, taker.hp + 50);
      else this.arm(taker, c.item);
      this.emit('pickup', taker);
      return false;
    });
  }

  protected relocate(): void {
    this.crates.forEach((c) => { c.on = false; });
  }

  private hops = new Map<string, { from: number; to: number } | null>();
  private hopsFor: unknown = null;
  /** Wohin der laufende Sprung des Computers führt. */
  private landing: number | null = null;

  /** Nächster Schritt des Computers über die Bretter zum Ziel, null auf demselben Brett. */
  private route(p: Fighter, goal: Vec2): { x: number; jump: boolean } | null {
    const { platforms } = this.level;
    if (!p.ground && this.landing !== null) return { x: this.landing, jump: false };
    this.landing = null;
    if (this.hopsFor !== this.level) {
      this.hops.clear();
      this.hopsFor = this.level;
    }
    const below = (v: Vec2): number => {
      let best = -1;
      platforms.forEach((f, i) => {
        if (v.x < f.a.x - 12 || v.x > f.b.x + 12 || yAt(f, v.x) < v.y - 4) return;
        if (best < 0 || yAt(f, v.x) < yAt(platforms[best], v.x)) best = i;
      });
      return best;
    };
    const [start, end] = [below(p), below(goal)];
    if (start < 0 || end < 0 || start === end) return null;
    const link = (i: number, j: number): { from: number; to: number } | null => {
      const key = `${i}-${j}`;
      let h = this.hops.get(key);
      if (h === undefined) this.hops.set(key, (h = hop(this.level, platforms[i], platforms[j], this.size)));
      return h;
    };
    const back = new Map([[start, -1]]);
    for (const i of back.keys()) {
      if (i === end) break;
      platforms.forEach((_, j) => { if (!back.has(j) && link(i, j)) back.set(j, i); });
    }
    if (!back.has(end)) return null;
    let next = end;
    while (back.get(next) !== start) next = back.get(next)!;
    const h = link(start, next)!;
    if (Math.abs(p.x - h.from) < 22) {
      const to = platforms[next];
      const inner = Math.min(14, (to.b.x - to.a.x) / 2);
      const up = yAt(to, h.to) < p.y + RADIUS * this.size - 8;
      this.landing = Math.min(to.b.x - inner, Math.max(to.a.x + inner, h.to));
      return { x: this.landing, jump: up || Math.abs(h.to - h.from) > 90 };
    }
    return { x: h.from, jump: false };
  }

  private think(dt: number): void {
    const bot = this.players.find((p) => p.token === BOT);
    if (!bot || bot.out || this.phase !== 'play') return;
    this.botThinks -= dt;
    if (this.botThinks > 0) return;
    this.botThinks = 0.1 + this.random() * 0.06;
    const enemy = this.targets(bot)[0];
    if (!enemy) return;
    const crate = bot.weapon === 'blaster' ? this.crates.find((c) => c.on) : undefined;
    const goal = crate ?? enemy;
    const step = this.route(bot, goal);
    const dx = (step?.x ?? goal.x) - bot.x;
    const close = !crate && !step && Math.abs(dx) < 280;
    const x = close ? (this.random() < 0.5 ? -0.8 : 0.8) : Math.abs(dx) < 14 ? 0 : Math.sign(dx) * Math.min(0.85, 0.3 + Math.abs(dx) / 120);
    const jump = step ? step.jump : goal.y < bot.y - 70 ? this.random() < 0.4 : this.random() < 0.12;
    const old = bot.input === IDLE ? { ...IDLE, jumps: 0, shots: 0 } : bot.input;
    const d = distance(bot, enemy);
    const shoot = d < 1000 && enemy.power?.id !== 'ghost' && this.sees(bot, enemy) && this.random() < [0, 0.16, 0.32, 0.5][this.level.rules.bot];
    // Mit etwas Streuung, sonst wäre er unschlagbar.
    const angle = Math.atan2(enemy.y - bot.y, Math.abs(enemy.x - bot.x)) + (this.random() - 0.5) * [0, 0.7, 0.36, 0.12][this.level.rules.bot];
    bot.input = old;
    this.input(BOT, {
      x: shoot && !step ? Math.sign(enemy.x - bot.x) * 0.5 : x, jump: true, jumps: old.jumps + Number(jump), trigger: false, shots: old.shots + Number(shoot),
      dir: null, controller: 1, aim: Math.max(-1, Math.min(1, angle / (Math.PI / 2))),
    });
  }
}
