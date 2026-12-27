/**
 * Streifenmuster im Gray-Code: Jeder Punkt des Beamerbilds bekommt über die Zeit eine eigene Folge aus hell und dunkel.
 * Zu jedem Muster folgt das Gegenteil. So zählt nur, welches der beiden Bilder heller war, egal welche Farbe das Möbel hat.
 */
export const BITS_X = 8;
export const BITS_Y = 7;
export const BLACK = 0;
export const WHITE = 1;
export const FIRST = 2;
export const STEPS = FIRST + 2 * (BITS_X + BITS_Y);

/** Welche Streifenbreite Schritt `n` zeigt, erst alle Spalten, dann alle Zeilen. */
export function stripesOf(n: number): { axis: 'x' | 'y'; bits: number; bit: number; inverse: boolean } {
  const k = (n - FIRST) >> 1;
  const inverse = (n - FIRST) % 2 === 1;
  return k < BITS_X ? { axis: 'x', bits: BITS_X, bit: k, inverse } : { axis: 'y', bits: BITS_Y, bit: k - BITS_X, inverse };
}

/** Ob Streifen `cell` in Schritt `n` leuchtet; Bit 0 ist das gröbste. */
export function isLit(n: number, cell: number): boolean {
  if (n < FIRST) return n === WHITE;
  const { bits, bit, inverse } = stripesOf(n);
  const gray = cell ^ (cell >> 1);
  return (((gray >> (bits - 1 - bit)) & 1) === 1) !== inverse;
}

export function drawStripes(ctx: CanvasRenderingContext2D, n: number): void {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = n === WHITE ? '#fff' : '#000';
  ctx.fillRect(0, 0, width, height);
  if (n < FIRST) return;
  const { axis, bits } = stripesOf(n);
  const count = 1 << bits;
  const size = axis === 'x' ? width : height;
  ctx.fillStyle = '#fff';
  for (let i = 0; i < count; i++) {
    if (!isLit(n, i)) continue;
    const from = Math.round((i * size) / count);
    const to = Math.round(((i + 1) * size) / count);
    if (axis === 'x') ctx.fillRect(from, 0, to - from, height);
    else ctx.fillRect(0, from, width, to - from);
  }
}

/** Zu jedem Kamerapixel der Punkt im Beamerbild, der dort zu sehen ist. NaN heißt: vom Beamer nicht beleuchtet. */
export interface ScanMap {
  width: number;
  height: number;
  /** Anteile des Beamerbilds von 0 bis 1. */
  x: Float32Array;
  y: Float32Array;
}

/** Unter diesem Helligkeitsunterschied zwischen Muster und Gegenteil gilt ein Pixel als unbeleuchtet. */
const MIN_RANGE = 7;
/** So viele der feinsten Streifen dürfen verschwimmen, dann bleibt die Stelle eben etwas gröber. */
const SOFT_BITS = 2;

/** Setzt die Kamerabilder zur Zuordnung zusammen. Jedes Muster kommt direkt vor seinem Gegenteil. */
export class Decoder {
  private before: Float32Array | null = null;
  /** Unterschied zwischen Muster und Gegenteil, je Streifenbreite ein Bild. */
  private diffs = { x: [] as Int16Array[], y: [] as Int16Array[] };

  constructor(private width: number, private height: number) {}

  add(step: number, luma: Float32Array): void {
    const { axis, bit, inverse } = stripesOf(step);
    if (!inverse) { this.before = luma; return; }
    const { before } = this;
    if (before) this.diffs[axis][bit] = Int16Array.from(luma, (v, i) => Math.round((before[i] - v) * 8));
  }

  finish(): ScanMap {
    const coarse = [...this.diffs.x.slice(0, -SOFT_BITS), ...this.diffs.y.slice(0, -SOFT_BITS)];
    const range = new Float32Array(this.width * this.height);
    for (const d of coarse) for (let i = 0; i < range.length; i++) range[i] += Math.abs(d[i]) / coarse.length;
    const x = this.read(this.diffs.x, range);
    const y = this.read(this.diffs.y, range);
    for (let i = 0; i < x.length; i++) if (Number.isNaN(x[i]) || Number.isNaN(y[i])) x[i] = y[i] = NaN;
    return { width: this.width, height: this.height, x, y };
  }

  private read(diffs: Int16Array[], range: Float32Array): Float32Array {
    const out = new Float32Array(range.length).fill(NaN);
    for (let i = 0; i < out.length; i++) {
      if (range[i] < MIN_RANGE * 8) continue;
      let code = 0;
      let depth = 0;
      // An einer Streifenkante ist genau ein grobes Muster unklar, mehr heißt Störung.
      let unclear = 0;
      for (; depth < diffs.length; depth++) {
        const d = diffs[depth][i];
        if (Math.abs(d) < range[i] * 0.25) {
          if (depth >= diffs.length - SOFT_BITS) break;
          unclear++;
        }
        code = (code << 1) | ((d > 0 ? 1 : 0) ^ (code & 1));
      }
      if (unclear < 2) out[i] = (code + 0.5) / (1 << depth);
    }
    return out;
  }
}

/** Anteil der Kamerapixel, die eine Stelle im Beamerbild gefunden haben. */
export function coverage(map: ScanMap): number {
  let n = 0;
  for (const v of map.x) if (!Number.isNaN(v)) n++;
  return n / map.x.length;
}

/** Wie viele Pixel sich das Bild zwischen zwei gleich beleuchteten Aufnahmen ungefähr verschoben hat. */
export function shift(a: Float32Array, b: Float32Array, width: number): number {
  const sum = (l: Float32Array): number => l.reduce((s, v) => s + v, 0);
  // Die Kamera belichtet nicht immer gleich hell.
  const gain = sum(a) / Math.max(1, sum(b));
  // Je Richtung zählen nur Kanten quer dazu; an den anderen fällt ein Wackeln nicht auf.
  return Math.max(...[1, width].map((step) => {
    const moved: number[] = [];
    for (let i = width; i < a.length - width; i++) {
      const slope = Math.abs(a[i + step] - a[i - step]) / 2;
      if (slope > 8) moved.push(Math.abs(a[i] - b[i] * gain) / slope);
    }
    return moved.length < 50 ? 0 : moved.sort((p, q) => p - q)[moved.length >> 1];
  }));
}
