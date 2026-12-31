import { distance, type Vec2 } from '../geometry';
import { ordered, type Room } from './place';
import type { ScanMap } from './stripes';

export interface Photo {
  width: number;
  height: number;
  /** Farben wie aus `getImageData`. */
  data: Uint8ClampedArray;
}

/** Nimmt das Foto, auf dem im Beamerlicht am wenigsten überstrahlt oder im Dunkeln verschwindet. */
export function bestPhoto(photos: Photo[], map: ScanMap): Photo {
  const usable = ({ data }: Photo): number => {
    let n = 0;
    for (let i = 0; i < map.x.length; i += 3) {
      if (Number.isNaN(map.x[i])) continue;
      const [lo, hi] = [Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]), Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])];
      if (hi > 25 && lo < 235 && hi < 253) n++;
    }
    return n;
  };
  return photos.map((photo) => ({ photo, n: usable(photo) })).reduce((a, b) => (b.n > a.n * 1.03 ? b : a)).photo;
}

/** Ab diesem Sprung der Streifen steht etwas vor der Wand (Anteil der Bildhöhe, rund 11 Pixel). */
const RAISED = 0.01;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Findet zu einem angetippten Punkt den Umriss des Möbels oder Bilds. Einmal vorbereiten, dann beliebig oft tippen. */
export class Finder {
  private width: number;
  private height: number;
  private color: Float32Array;
  private edge: Float32Array;
  private offset: { x: Float32Array; y: Float32Array };
  private lit: Uint8Array;
  private things: Uint8Array;

  constructor(photo: Photo, private room: Room) {
    this.width = photo.width;
    this.height = photo.height;
    const n = this.width * this.height;
    this.color = new Float32Array(n * 3);
    for (let c = 0; c < 3; c++) {
      const plane = new Float32Array(n);
      for (let i = 0; i < n; i++) plane[i] = photo.data[i * 4 + c];
      const soft = this.blur(plane, 1);
      for (let i = 0; i < n; i++) this.color[i * 3 + c] = soft[i];
    }
    const raw = room.offsets();
    this.lit = Uint8Array.from(raw.x, (v) => (Number.isNaN(v) ? 0 : 1));
    this.offset = { x: this.blur(raw.x, 3), y: this.blur(raw.y, 3) };
    this.edge = this.edges();
    this.things = this.notWall();
  }

  /** Mittelt über ein Quadrat und lässt fehlende Werte aus. */
  private blur(source: Float32Array, r: number): Float32Array {
    const { width: w, height: h } = this;
    const pass = (sum: Float32Array, count: Float32Array, step: number, lines: number, jump: number, length: number): [Float32Array, Float32Array] => {
      const s = new Float32Array(sum.length);
      const c = new Float32Array(sum.length);
      for (let l = 0; l < lines; l++) {
        let a = 0;
        let b = 0;
        const at = (i: number): number => l * jump + i * step;
        for (let i = 0; i < length + r; i++) {
          if (i < length) { a += sum[at(i)]; b += count[at(i)]; }
          if (i > 2 * r) { a -= sum[at(i - 2 * r - 1)]; b -= count[at(i - 2 * r - 1)]; }
          if (i >= r) { s[at(i - r)] = a; c[at(i - r)] = b; }
        }
      }
      return [s, c];
    };
    const first = pass(source.map((v) => (Number.isNaN(v) ? 0 : v)), source.map((v) => (Number.isNaN(v) ? 0 : 1)), 1, h, w, w);
    const [s, c] = pass(...first, w, w, 1, h);
    return s.map((v, i) => (Number.isNaN(source[i]) || c[i] < 1 ? NaN : v / c[i]));
  }

  /** Stärke der Farbkanten. */
  private edges(): Float32Array {
    const { width: w, height: h, color } = this;
    const out = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        let sum = 0;
        for (let c = 0; c < 3; c++) {
          sum += Math.abs(color[(i + 1) * 3 + c] - color[(i - 1) * 3 + c]) + Math.abs(color[(i + w) * 3 + c] - color[(i - w) * 3 + c]);
        }
        out[i] = sum / 3;
      }
    }
    return out;
  }

  /** Alles, was von `start` aus zusammenhängt; `ok` prüft jeden Schritt von Pixel zu Pixel. */
  private grow(start: number, ok: (to: number, from: number) => boolean): { mask: Uint8Array; count: number } {
    const { width: w, height: h } = this;
    const mask = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    mask[start] = 1;
    queue[0] = start;
    let end = 1;
    for (let k = 0; k < end; k++) {
      const i = queue[k];
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of AROUND) {
        if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
        const j = i + dx + dy * w;
        if (!mask[j] && ok(j, i)) { mask[j] = 1; queue[end++] = j; }
      }
    }
    return { mask, count: end };
  }

  /** Größte glatte Fläche an der Wand ist die Wand selbst; der beleuchtete Rest sind Möbel und Bilder. */
  private notWall(): Uint8Array {
    const { edge, lit, offset } = this;
    const flat = (i: number): boolean => lit[i] === 1 && edge[i] < 9 && Math.hypot(offset.x[i], offset.y[i]) < RAISED;
    const seen = new Uint8Array(lit.length);
    let wall: Uint8Array = seen;
    let most = 0;
    for (let i = 0; i < lit.length; i += 7) {
      if (seen[i] || !flat(i)) continue;
      const found = this.grow(i, flat);
      for (let j = 0; j < seen.length; j++) if (found.mask[j]) seen[j] = 1;
      if (found.count > most) { most = found.count; wall = found.mask; }
      if (most > lit.length / 3) break;
    }
    return lit.map((v, i) => (v && !wall[i] ? 1 : 0));
  }

  /** Vier Ecken in Fotopixeln oder null, wenn sich nichts Klares abzeichnet. */
  tap(at: Vec2): Vec2[] | null {
    const { width: w, height: h, color, edge, lit, offset } = this;
    const x = Math.round(Math.min(w - 2, Math.max(1, at.x)));
    const y = Math.round(Math.min(h - 2, Math.max(1, at.y)));
    const start = y * w + x;
    const masks: { mask: Uint8Array; count: number; bonus: number }[] = [];
    if (lit[start] && Math.hypot(offset.x[start], offset.y[start]) > RAISED) {
      // Steht vor der Wand: so weit wachsen, wie die Streifen ohne Sprung weiterlaufen.
      const raised = this.grow(start, (j, i) => lit[j] === 1 && Math.hypot(offset.x[j], offset.y[j]) > RAISED
        && Math.hypot(offset.x[j] - offset.x[i], offset.y[j] - offset.y[i]) < 0.003);
      masks.push({ ...raised, bonus: 0.1 });
      const front = this.room.front(raised.mask, raised.count);
      if (front?.[start]) masks.push({ mask: front, count: raised.count, bonus: 0.14 });
    }
    if (this.things[start]) masks.push({ ...this.grow(start, (j) => this.things[j] === 1), bonus: 0.04 });
    for (const tolerance of [16, 28, 44]) {
      const base = [0, 1, 2].map((c) => color[start * 3 + c]);
      masks.push({ ...this.grow(start, (j) => edge[j] < tolerance
        && Math.abs(color[j * 3] - base[0]) + Math.abs(color[j * 3 + 1] - base[1]) + Math.abs(color[j * 3 + 2] - base[2]) < tolerance * 3), bonus: 0 });
    }
    let best: Vec2[] | null = null;
    let score = 0.72;
    for (const { mask, count, bonus } of masks) {
      if (count < w * h * 0.0008 || count > w * h * 0.6) continue;
      const clean = this.open(mask, 2, start);
      const quad = clean && quadAround(hull(clean, w));
      if (!clean || !quad) continue;
      const size = area(quad);
      // Löcher wie Bücher oder dunkle Fächer zählen halb mit, sonst verlieren volle Regale gegen einzelne Buchrücken.
      const filled = clean.reduce((s, v) => s + v, 0) / size;
      const whole = area(hull(clean, w)) / size;
      const value = (filled + whole) / 2 + bonus;
      if (value > score) { score = value; best = quad; }
    }
    return best && this.snap(ordered(best), w / 110);
  }

  /** Zieht ein grob aufgezogenes Rechteck an die nächsten Kanten. */
  around(a: Vec2, b: Vec2): Vec2[] {
    const [x0, x1, y0, y1] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
    const rough = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    let q = rough;
    // Erst die nächste Kante grob finden, dann in kleineren Schritten genau darauf ausrichten.
    for (let reach = Math.min(x1 - x0, y1 - y0) * 0.25, enough = 30; reach > 3; reach /= 2.2, enough = Infinity) q = this.pull(q, reach, enough);
    return this.pull(q, 3, Infinity);
  }

  /** Verschiebt jede Seite um höchstens `reach` Pixel dorthin, wo sich Farbe oder Tiefe entlang der ganzen Seite ändert. */
  private snap(q: Vec2[], reach: number): Vec2[] {
    return this.pull(this.pull(q, reach, 30), 3, Infinity);
  }

  /** Über `enough` zählt nur noch die Nähe, sonst gewinnt die Außenkante einer Seitenwand gegen die Vorderkante. */
  private pull(q: Vec2[], reach: number, enough: number): Vec2[] {
    const step = reach < 5 ? 0.75 : Math.max(1, reach / 10);
    const sides = q.map((a, i) => {
      const b = q[(i + 1) % 4];
      const len = Math.max(1, distance(a, b));
      const n = { x: (b.y - a.y) / len, y: (a.x - b.x) / len };
      const moved = (s: number, t: number): [Vec2, Vec2] => [{ x: a.x + n.x * s, y: a.y + n.y * s }, { x: b.x + n.x * t, y: b.y + n.y * t }];
      let best = moved(0, 0);
      let most = 4;
      for (let s = -reach; s <= reach; s += step) {
        for (let t = -reach; t <= reach; t += step) {
          const [p, r] = moved(s, t);
          const value = Math.min(enough, this.contrast(p, r, n, Math.max(1.5, step))) * (1 - (0.35 * (Math.abs(s) + Math.abs(t))) / (2 * reach));
          if (value > most) { most = value; best = [p, r]; }
        }
      }
      return best;
    });
    const out = sides.map(([c, d], i) => {
      const [a, b] = sides[(i + 3) % 4];
      const det = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / det;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    });
    return out.every((p, i) => distance(p, q[i]) < reach * 2.5) ? out : q;
  }

  /** Unterschied zwischen beiden Seiten einer Linie. Gemittelt wird vor dem Betrag, damit Muster und Buchrücken sich aufheben. */
  private contrast(a: Vec2, b: Vec2, n: Vec2, far: number): number {
    const { width: w, height: h, color, offset, lit } = this;
    const sum = [0, 0, 0, 0, 0, 0];
    const count = 32;
    for (let k = 0; k < count; k++) {
      const t = 0.06 + (0.88 * k) / (count - 1);
      const at = (d: number): number => {
        const x = Math.floor(a.x + (b.x - a.x) * t + n.x * d);
        const y = Math.floor(a.y + (b.y - a.y) * t + n.y * d);
        return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
      };
      const [i, j] = [at(far), at(-far)];
      if (i < 0 || j < 0) continue;
      for (let c = 0; c < 3; c++) sum[c] += color[i * 3 + c] - color[j * 3 + c];
      if (lit[i] && lit[j]) {
        // Ein Sprung von einem Hundertstel der Bildhöhe zählt so viel wie eine deutliche Farbkante.
        sum[3] += (offset.x[i] - offset.x[j]) * 2000;
        sum[4] += (offset.y[i] - offset.y[j]) * 2000;
      } else sum[5] += (lit[i] - lit[j]) * 20;
    }
    return Math.hypot(...sum.map((v) => v / count));
  }

  /** Entfernt dünne Ausläufer und behält das Stück um den angetippten Punkt. */
  private open(mask: Uint8Array, r: number, start: number): Uint8Array | null {
    const { width: w } = this;
    const count = this.blur(Float32Array.from(mask), r);
    const core = count.map((v) => (v > 0.999 ? 1 : 0));
    let seed = -1;
    for (let d = 0; d <= 12 && seed < 0; d++) {
      for (let dy = -d; dy <= d && seed < 0; dy++) for (let dx = -d; dx <= d; dx++) if (core[start + dx + dy * w]) { seed = start + dx + dy * w; break; }
    }
    if (seed < 0) return null;
    const piece = this.grow(seed, (j) => core[j] === 1).mask;
    return Uint8Array.from(this.blur(Float32Array.from(piece), r), (v) => (v > 1e-4 ? 1 : 0));
  }
}

export function area(q: Vec2[]): number {
  return Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
}

/** Straff gespanntes Band um alle Pixel der Maske. */
function hull(mask: Uint8Array, w: number): Vec2[] {
  const points: Vec2[] = [];
  for (let y = 0; y * w < mask.length; y++) {
    const row = mask.subarray(y * w, (y + 1) * w);
    const a = row.indexOf(1);
    if (a < 0) continue;
    const b = row.lastIndexOf(1) + 1;
    points.push({ x: a, y }, { x: a, y: y + 1 }, { x: b, y }, { x: b, y: y + 1 });
  }
  points.sort((p, q) => p.x - q.x || p.y - q.y);
  const half = (list: Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(points), ...half(points.reverse())];
}

/** Lässt so lange die unwichtigste Kante weg und verlängert ihre Nachbarn, bis vier übrig sind. */
function quadAround(points: Vec2[]): Vec2[] | null {
  let q = points;
  while (q.length > 4) {
    let best: { i: number; p: Vec2; cost: number } | null = null;
    for (let i = 0; i < q.length; i++) {
      const [a, b, c, d] = [q[(i + q.length - 1) % q.length], q[i], q[(i + 1) % q.length], q[(i + 2) % q.length]];
      const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - d.x, c.y - d.y];
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((c.x - b.x) * vy - (c.y - b.y) * vx) / det;
      const s = ((c.x - b.x) * uy - (c.y - b.y) * ux) / det;
      if (t < 0 || s < 0) continue;
      const p = { x: b.x + ux * t, y: b.y + uy * t };
      const cost = area([b, p, c]);
      if (!best || cost < best.cost) best = { i, p, cost };
    }
    if (!best) return null;
    const { i, p } = best;
    const next = (i + 1) % q.length;
    q = q.flatMap((v, k) => (k === i ? [p] : k === next ? [] : [v]));
  }
  return q.length === 4 ? q : null;
}
