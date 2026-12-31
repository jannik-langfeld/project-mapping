import type { Vec2 } from '../geometry';
import { Arena, JUMP_SPEED, RADIUS, type Player } from './arena';
import { yAt, type Platform } from './level';

/** Regalklettern: Wer zuerst fünf Sterne holt, gewinnt. */
export class Climb extends Arena {
  readonly id = 'climb';
  star: Vec2 | null = null;
  private starOn: Platform | null = null;

  protected create(base: Player): Player {
    return base;
  }
  protected prepare(): void {
    this.reset();
  }
  protected reset(): void {
    this.star = null;
    this.starOn = null;
  }
  protected begin(): void {
    this.placeStar();
  }
  protected relocate(): void {
    if (this.star) this.placeStar();
  }
  protected burn(p: Player): void {
    this.emit('burn', p);
    this.spawn(p);
    p.stunned = 0.8;
  }

  protected harm(p: Player, _damage: number, vx: number, vy: number): void {
    if (p.safe > 0) return;
    this.emit('hit', p);
    Object.assign(p, { vx, vy: vy - 120, loose: 0.4, ground: null, stunned: 0.45, safe: 1.1 });
  }

  /** Der nächste Stern liegt nie direkt neben jemandem oder neben dem letzten, sonst gäbe es ihn geschenkt. */
  private placeStar(): void {
    const old = this.star;
    for (let i = 0; i < 12; i++) {
      this.pickStar();
      const { star } = this;
      if (old && Math.hypot(old.x - star!.x, old.y - star!.y) < 300) continue;
      if (this.players.every((p) => Math.hypot(p.x - star!.x, p.y - star!.y) > 160 * this.size)) return;
    }
  }

  private pickStar(): void {
    const { platforms, lost, box } = this.level;
    const free = platforms.filter((p) => !p.small && !lost.platforms.includes(p));
    const high = free.filter((p) => p !== this.starOn && !p.floor);
    // Gibt es nichts Erhöhtes, liegen die Sterne wenigstens überall auf dem Boden.
    const options = high.length ? high : free;
    // Echte Möbel zählen mehr als ergänzte Stufen, und oben mehr als unten.
    const weights = options.map((p) => (p.helper ? 0.4 : 2) * (1.2 - Math.min(p.a.y, p.b.y) / this.level.height));
    let r = this.random() * weights.reduce((a, b) => a + b, 0);
    let at = 0;
    while (at < options.length - 1 && (r -= weights[at]) > 0) at++;
    this.starOn = options[at] ?? this.level.platforms[0];
    const { a, b } = this.starOn;
    const x = Math.min(box.x + box.w - 40, Math.max(box.x + 40, a.x + (b.x - a.x) * (0.15 + 0.7 * this.random())));
    this.star = { x, y: Math.max(box.y + 30, yAt(this.starOn, x) - 62 * this.size) };
  }

  protected tick(): void {
    this.collidePlayers();
    for (const p of this.players) {
      if (this.phase !== 'play' || !this.star) return;
      if (Math.hypot(p.x - this.star.x, p.y - this.star.y) > (RADIUS + 26) * this.size) continue;
      p.score++;
      this.mark(p, 'stars');
      this.emit('star', p);
      if (p.score >= this.level.rules.stars) {
        this.star = null;
        // Je Stern gerechnet, damit Runden mit mehr oder weniger Sternen vergleichbar bleiben.
        this.mark(p, 'pace', this.elapsed / p.score);
        this.win(p);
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
