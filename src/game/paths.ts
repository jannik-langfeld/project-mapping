import type { Vec2 } from '../geometry';
import { FIGURE_RADIUS, hop, isClear, yAt, type Level } from './level';

/** Weg eines Bretts zum Ziel: hinlaufen bis `from`, dann auf Brett `next` springen und bei `to` landen. */
export interface Step { next: number; from: number; to: number }
const CELL = 32;

/**
 * Wege aller Gegner zu einem Ziel, einmal je Level berechnet. Im Spiel wird nur noch nachgeschlagen,
 * deshalb kostet auch ein großer Schwarm fast nichts.
 */
export class Paths {
  steps: (Step | null)[] = [];
  /** Weglänge je Brett, unendlich ohne Weg. */
  far: number[] = [];
  private cols: number;
  private rows: number;
  private open: boolean[] = [];
  private flow: number[] = [];

  constructor(private level: Level, private size: number, goal: Vec2, readonly home: number) {
    this.walk(goal);
    this.cols = Math.ceil(level.width / CELL);
    this.rows = Math.ceil(level.height / CELL);
    this.fly(goal);
  }

  private walk(goal: Vec2): void {
    const { platforms } = this.level;
    this.steps = platforms.map(() => null);
    this.far = platforms.map(() => Infinity);
    if (!platforms[this.home]) return;
    /** Wo man auf dem Brett weiterläuft. */
    const exit = platforms.map(() => goal.x);
    this.far[this.home] = 0;
    const done = new Set<number>();
    for (;;) {
      let at = -1;
      platforms.forEach((_, i) => { if (!done.has(i) && this.far[i] < Infinity && (at < 0 || this.far[i] < this.far[at])) at = i; });
      if (at < 0) return;
      done.add(at);
      platforms.forEach((from, i) => {
        if (done.has(i)) return;
        const h = hop(this.level, from, platforms[at], this.size);
        if (!h) return;
        const cost = this.far[at] + Math.abs(h.to - exit[at]) + Math.abs(h.to - h.from) + 120;
        if (cost >= this.far[i]) return;
        this.far[i] = cost;
        this.steps[i] = { next: at, ...h };
        exit[i] = h.from;
      });
    }
  }

  private fly(goal: Vec2): void {
    const n = this.cols * this.rows;
    // Frei ist ein Feld nur, wenn auch seine Ecken frei sind.
    const r = Math.max(CELL * 0.71, FIGURE_RADIUS * 0.8 * this.size);
    this.open = Array.from({ length: n }, (_, i) => isClear(this.level.solids, ((i % this.cols) + 0.5) * CELL, (Math.floor(i / this.cols) + 0.5) * CELL, r));
    this.flow = Array<number>(n).fill(Infinity);
    const start = this.nearest(goal, (i) => this.open[i]);
    if (start < 0) return;
    this.flow[start] = 0;
    const queue = [start];
    for (const i of queue) {
      for (const j of this.around(i)) {
        if (this.flow[j] < Infinity) continue;
        this.flow[j] = this.flow[i] + 1;
        queue.push(j);
      }
    }
  }

  private around(i: number): number[] {
    const x = i % this.cols;
    return [x > 0 ? i - 1 : -1, x < this.cols - 1 ? i + 1 : -1, i - this.cols, i + this.cols].filter((j) => this.open[j]);
  }

  private cell(p: Vec2): number {
    const x = Math.min(this.cols - 1, Math.max(0, Math.floor(p.x / CELL)));
    return Math.min(this.rows - 1, Math.max(0, Math.floor(p.y / CELL))) * this.cols + x;
  }

  private middle = (i: number): Vec2 => ({ x: ((i % this.cols) + 0.5) * CELL, y: (Math.floor(i / this.cols) + 0.5) * CELL });

  private nearest(p: Vec2, ok: (i: number) => boolean): number {
    let [best, d] = [-1, Infinity];
    for (let i = 0; i < this.open.length; i++) {
      if (!ok(i)) continue;
      const m = this.middle(i);
      const v = Math.hypot(m.x - p.x, m.y - p.y);
      if (v < d) [best, d] = [i, v];
    }
    return best;
  }

  /** Ob ein Flieger hier sein darf und von hier zum Ziel kommt. */
  free = (p: Vec2): boolean => this.flow[this.cell(p)] < Infinity;

  /** Flugrichtung zum Ziel um alle Möbel herum, mit Länge 1. */
  heading(p: Vec2): Vec2 {
    const at = this.cell(p);
    let to = at;
    if (this.flow[at] === Infinity) to = this.nearest(p, (i) => this.flow[i] < Infinity);
    else {
      // Schräg geht es nur, wenn beide Nachbarn frei sind, sonst schnitte der Weg eine Möbelecke.
      for (const j of this.around(at)) {
        if (this.flow[j] < this.flow[to]) to = j;
        const turn = Math.abs(j - at) === 1 ? this.cols : 1;
        for (const s of [-turn, turn]) {
          const k = j + s;
          if (this.open[k] && this.open[at + s] && this.flow[k] < this.flow[to] && Math.abs((k % this.cols) - (at % this.cols)) <= 1) to = k;
        }
      }
    }
    if (to < 0) return { x: 0, y: 0 };
    const m = this.middle(to);
    const d = Math.max(1, Math.hypot(m.x - p.x, m.y - p.y));
    return { x: (m.x - p.x) / d, y: (m.y - p.y) / d };
  }

  /** Brett direkt unter einem Punkt, sonst das nächstgelegene. */
  static under(level: Level, p: Vec2, usable: (i: number) => boolean = () => true): number {
    let [best, d] = [-1, Infinity];
    level.platforms.forEach((f, i) => {
      if (!usable(i)) return;
      const x = Math.min(f.b.x, Math.max(f.a.x, p.x));
      const drop = yAt(f, x) - p.y;
      // Über dem Punkt zählt nur im Notfall.
      const v = Math.abs(x - p.x) * 3 + (drop < -8 ? 2000 - drop : drop);
      if (v < d) [best, d] = [i, v];
    });
    return best;
  }
}
