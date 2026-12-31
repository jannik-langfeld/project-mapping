import { apply, contains, invert, isConvex, type Mat3, type Vec2 } from '../geometry';
import type { ScanMap } from './stripes';

/** Ein Kamerapixel (u, v) und sein Punkt im Beamerbild. `x` ist mit dem Seitenverhältnis gestreckt, damit Abstände stimmen. */
interface Pair { u: number; v: number; x: number; y: number }

/** Abweichung, bis zu der ein Punkt noch auf derselben Ebene liegt: rund 13 Pixel bei 1080 Zeilen. */
const TOLERANCE = 0.012;

/** Beste projektive Abbildung von der Kamera zum Beamer für eine ebene Fläche. */
export function fitPlane(pairs: Pair[]): Mat3 | null {
  if (pairs.length < 4) return null;
  const mean = (read: (p: Pair) => number): number => pairs.reduce((s, p) => s + read(p), 0) / pairs.length;
  const [mu, mv] = [mean((p) => p.u), mean((p) => p.v)];
  const spread = mean((p) => Math.hypot(p.u - mu, p.v - mv));
  if (spread < 1e-6) return null;
  // Normalgleichungen mit acht Unbekannten; ohne Verschieben und Teilen wäre die Rechnung zu ungenau.
  const m = Array.from({ length: 8 }, () => new Float64Array(9));
  const put = (row: number[], value: number): void => {
    for (let i = 0; i < 8; i++) {
      if (!row[i]) continue;
      for (let j = 0; j < 8; j++) m[i][j] += row[i] * row[j];
      m[i][8] += row[i] * value;
    }
  };
  for (const p of pairs) {
    const u = (p.u - mu) / spread;
    const v = (p.v - mv) / spread;
    put([u, v, 1, 0, 0, 0, -u * p.x, -v * p.x], p.x);
    put([0, 0, 0, u, v, 1, -u * p.y, -v * p.y], p.y);
  }
  for (let c = 0; c < 8; c++) {
    let best = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    if (Math.abs(m[best][c]) < 1e-10) return null;
    [m[c], m[best]] = [m[best], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = m[r][c] / m[c][c];
      for (let j = c; j < 9; j++) m[r][j] -= k * m[c][j];
    }
  }
  const [a, b, c, d, e, f, g, h] = m.map((row, i) => row[8] / row[i]);
  const s = 1 / spread;
  return [
    a * s, b * s, c - (a * mu + b * mv) * s,
    d * s, e * s, f - (d * mu + e * mv) * s,
    g * s, h * s, 1 - (g * mu + h * mv) * s,
  ];
}

const miss = (m: Mat3, p: Pair): number => {
  const q = apply(m, { x: p.u, y: p.v });
  return Math.hypot(q.x - p.x, q.y - p.y);
};

/** Sucht die Ebene, auf der die meisten Punkte liegen, und übergeht dabei alles, was davor oder dahinter steht. */
export function findPlane(pairs: Pair[], random = Math.random): { plane: Mat3; share: number } | null {
  let best: Mat3 | null = null;
  let most = 0;
  const few = pairs.length > 600 ? Array.from({ length: 600 }, () => pairs[Math.floor(random() * pairs.length)]) : pairs;
  for (let i = 0; i < 160; i++) {
    const m = fitPlane(Array.from({ length: 4 }, () => pairs[Math.floor(random() * pairs.length)]));
    if (!m) continue;
    let n = 0;
    for (const p of few) if (miss(m, p) < TOLERANCE) n++;
    if (n > most) { most = n; best = m; }
  }
  for (let i = 0; i < 3 && best; i++) best = fitPlane(pairs.filter((p) => miss(best!, p) < TOLERANCE)) ?? best;
  return best && { plane: best, share: pairs.filter((p) => miss(best!, p) < TOLERANCE).length / pairs.length };
}

export class Room {
  /** Die größte Ebene im Bild, fast immer die Wand. */
  readonly wall: Mat3 | null;

  constructor(readonly map: ScanMap, private aspect: number, private random = Math.random) {
    this.wall = findPlane(this.pairs([{ x: 0, y: 0 }, { x: map.width, y: 0 }, { x: map.width, y: map.height }, { x: 0, y: map.height }]), random)?.plane ?? null;
  }

  private pairs(outline: Vec2[], hole?: Vec2[]): Pair[] {
    const { width, height, x, y } = this.map;
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(...xs))), Math.min(width, Math.ceil(Math.max(...xs)))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(...ys))), Math.min(height, Math.ceil(Math.max(...ys)))];
    const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 8000)));
    const out: Pair[] = [];
    for (let v = y0; v < y1; v += step) {
      for (let u = x0; u < x1; u += step) {
        const i = v * width + u;
        if (Number.isNaN(x[i])) continue;
        const p = { x: u + 0.5, y: v + 0.5 };
        if (contains(outline, p) && !(hole && contains(hole, p))) out.push({ u: p.x, v: p.y, x: x[i] * this.aspect, y: y[i] });
      }
    }
    return out;
  }

  /** Abstand jedes Pixels von der Wand, gemessen als Sprung der Streifen in Bildhöhen. NaN ohne Licht. */
  offsets(): { x: Float32Array; y: Float32Array } {
    const { width, x, y } = this.map;
    const out = { x: new Float32Array(x.length).fill(NaN), y: new Float32Array(x.length).fill(NaN) };
    if (!this.wall) return out;
    for (let i = 0; i < x.length; i++) {
      if (Number.isNaN(x[i])) continue;
      const q = apply(this.wall, { x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 });
      out.x[i] = x[i] * this.aspect - q.x;
      out.y[i] = y[i] - q.y;
    }
    return out;
  }

  /** Behält von einem Stück nur die Ebene, auf der das meiste liegt, also die Vorderseite ohne Seitenwand. */
  front(mask: Uint8Array, count: number): Uint8Array | null {
    const { width, x, y } = this.map;
    const step = Math.max(1, Math.floor(count / 3000));
    const pairs: Pair[] = [];
    let seen = 0;
    const pair = (i: number): Pair => ({ u: (i % width) + 0.5, v: Math.floor(i / width) + 0.5, x: x[i] * this.aspect, y: y[i] });
    for (let i = 0; i < mask.length; i++) if (mask[i] && !Number.isNaN(x[i]) && seen++ % step === 0) pairs.push(pair(i));
    const found = pairs.length < 60 ? null : findPlane(pairs, this.random);
    return found && mask.map((v, i) => (v && !Number.isNaN(x[i]) && miss(found.plane, pair(i)) < TOLERANCE * 0.6 ? 1 : 0));
  }

  /** Rechnet vier Ecken auf dem Foto in Punkte des Beamerbilds um. */
  toBeamer(corners: Vec2[]): Vec2[] | null {
    const middle = { x: corners.reduce((s, p) => s + p.x, 0) / 4, y: corners.reduce((s, p) => s + p.y, 0) / 4 };
    const scaled = (k: number): Vec2[] => corners.map((p) => ({ x: middle.x + (p.x - middle.x) * k, y: middle.y + (p.y - middle.y) * k }));
    // Bei offenen Regalen liegt nur der Rand vorne, deshalb zählt zuerst ein Streifen am Rand entlang.
    const tries: [Pair[], number][] = [
      [this.pairs(scaled(0.97), scaled(0.8)), 0.6],
      [this.pairs(scaled(0.97)), 0.3],
      // Sehr dunkle oder glänzende Dinge werfen kein Licht zurück; dann hilft die Umgebung.
      [this.pairs(scaled(1.5), corners), 0.3],
    ];
    let plane: Mat3 | null = null;
    for (const [pairs, enough] of tries) {
      if (pairs.length < 60) continue;
      const found = findPlane(pairs, this.random);
      if (found && found.share >= enough) { plane = found.plane; break; }
    }
    plane ??= this.wall;
    if (!plane) return null;
    const m = plane;
    const depth = (p: Vec2): number => m[6] * p.x + m[7] * p.y + m[8];
    // Liegt eine Ecke rechnerisch hinter dem Beamer, ist die Ebene unbrauchbar.
    if (corners.some((p) => depth(p) * depth(middle) <= 0)) return null;
    const out = corners.map((p) => apply(m, p)).map((p) => ({ x: p.x / this.aspect, y: p.y }));
    if (out.some((p) => !(p.x > -1 && p.x < 2 && p.y > -1 && p.y < 2)) || !isConvex(out)) return null;
    return ordered(out);
  }

  /** Der wichtigste Hinweis, was beim nächsten Scan besser ginge, oder null. */
  advice(): string | null {
    const { width, height } = this.map;
    const f = this.frame();
    if (!f) return null;
    if (f.some((p) => p.x < -3 || p.y < -3 || p.x > width + 3 || p.y > height + 3)) return 'Das Beamerbild war nicht ganz zu sehen. Geh mit dem Handy weiter weg.';
    if (Math.max(...f.map((p) => p.x)) - Math.min(...f.map((p) => p.x)) < width * 0.5) return 'Das Beamerbild war klein im Foto. Näher heran wird es genauer.';
    const { x, y } = this.offsets();
    let lit = 0;
    let raised = 0;
    for (let i = 0; i < x.length; i += 3) if (!Number.isNaN(x[i])) { lit++; if (Math.hypot(x[i], y[i]) > 0.012) raised++; }
    return raised < lit * 0.02 ? 'Die Kamera sah kaum Tiefe. Stehen Möbel vor der Wand, stell das Handy weiter neben den Beamer.' : null;
  }

  /** Umriss des Beamerbilds auf der Wand, in Kamerapixeln. */
  frame(): Vec2[] | null {
    const back = this.wall && invert(this.wall);
    return back && [{ x: 0, y: 0 }, { x: this.aspect, y: 0 }, { x: this.aspect, y: 1 }, { x: 0, y: 1 }].map((p) => apply(back, p));
  }
}

/** Reihenfolge wie im Bedienfenster: oben links, dann im Uhrzeigersinn. */
export function ordered(q: Vec2[]): Vec2[] {
  const cx = q.reduce((s, p) => s + p.x, 0) / q.length;
  const cy = q.reduce((s, p) => s + p.y, 0) / q.length;
  const around = [...q].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const first = around.reduce((best, p, i) => (p.x + p.y < around[best].x + around[best].y ? i : best), 0);
  return [...around.slice(first), ...around.slice(0, first)];
}
