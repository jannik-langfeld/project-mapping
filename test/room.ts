import type { Vec2 } from '../src/geometry';
import type { Photo } from '../src/scan/outline';
import { isLit, stripesOf, WHITE } from '../src/scan/stripes';

/** Nachgebautes Zimmer: Wand, Schrank davor, offenes Regal mit Büchern und ein flaches Bild. Maße in Metern. */
export type P3 = [number, number, number];
export interface Box { x: number; y: number; w: number; h: number; z: number; color(x: number, y: number): P3 }
export const W = 640;
export const H = 360;
export const ASPECT = 16 / 9;
export const WALL = 3;
const stripes = (x: number, y: number): P3 => (Math.sin(x * 90) + Math.sin(y * 9) > 0.3 ? [170, 60, 50] : [60, 110, 170]);
export const CABINET: Box = { x: -1, y: 0.1, w: 0.6, h: 0.65, z: 2.6, color: () => [150, 110, 80] };
export const SHELF: Box = { x: 0.35, y: -0.2, w: 0.6, h: 0.9, z: 2.7, color: (x, y) => ((x - 0.35) % 0.3 < 0.03 || (y + 0.2) % 0.29 < 0.03 ? [190, 180, 160] : stripes(x, y)) };
export const PICTURE: Box = { x: -0.55, y: -0.65, w: 0.7, h: 0.45, z: WALL - 0.005, color: (x, y) => (x < -0.52 || x > 0.12 || y < -0.62 || y > -0.23 ? [40, 38, 36] : stripes(x, y / 3)) };
export const BOXES = [CABINET, SHELF, PICTURE];
/** Beamer im Ursprung, Kamera steht daneben, höher und schaut leicht zurück. */
const PROJECTOR: P3 = [0, 0, 0];
const CAMERA: P3 = [0.9, -0.25, 0.1];
const TURN = -0.27;

export const toProjector = ([x, y, z]: P3): Vec2 => ({ x: x / z / 1.3 + 0.5, y: (y / z / 1.3) * ASPECT + 0.5 });
const straight = (p: P3): Vec2 => {
  const [dx, dy, dz] = p.map((v, i) => v - CAMERA[i]);
  const x = dx * Math.cos(TURN) - dz * Math.sin(TURN);
  const z = dx * Math.sin(TURN) + dz * Math.cos(TURN);
  return { x: x / z, y: dy / z };
};
/** Bildpunkt der Kamera; `bend` ist die Tonnenverzeichnung der Linse. */
export const toCamera = (p: P3, bend = 0): Vec2 => {
  const { x, y } = straight(p);
  const k = 1 + bend * (x * x + y * y);
  return { x: ((x * k) / 1.7 + 0.5) * W, y: ((y * k) / 1.7) * W + H / 2 };
};
export const corners = (b: Box, to: (p: P3) => Vec2): Vec2[] => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => to([x, y, b.z]));

/** Erster Treffer eines Strahls: Vorderseiten, Seitenwände der Möbel und die Wand. */
function hit(from: P3, d: P3): { p: P3; color: P3 } {
  let t = (WALL - from[2]) / d[2];
  let color: P3 = [205, 205, 200];
  const at = (s: number): P3 => [from[0] + d[0] * s, from[1] + d[1] * s, from[2] + d[2] * s];
  for (const b of BOXES) {
    const front = (b.z - from[2]) / d[2];
    const p = at(front);
    if (front > 0 && front < t && p[0] > b.x && p[0] < b.x + b.w && p[1] > b.y && p[1] < b.y + b.h) { t = front; color = b.color(p[0], p[1]); }
    for (const [axis, side] of [[0, b.x], [0, b.x + b.w], [1, b.y], [1, b.y + b.h]] as const) {
      const s = (side - from[axis]) / d[axis];
      const q = at(s);
      const other = axis ? q[0] > b.x && q[0] < b.x + b.w : q[1] > b.y && q[1] < b.y + b.h;
      if (s > 0 && s < t && q[2] > b.z && other) { t = s; color = [95, 75, 60]; }
    }
  }
  return { p: at(t), color };
}

let seed = 7;
export const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = (): number => (random() + random() + random() + random() - 2) * 1.7;

export interface Camera {
  /** Umgebungslicht im Vergleich zum Beamer. */
  ambient: number;
  noise: number;
  bend: number;
  /** Unschärfe in Pixeln. */
  blur: number;
  /** Anteil des vorherigen Bilds, der nachzieht. */
  ghost: number;
  /** Zufälliges Verrücken durch den Bildstabilisator in Pixeln. */
  jitter: number;
  /** Belichtungsautomatik auf diese mittlere Helligkeit; 0 schaltet sie aus. */
  auto: number;
  /** Helle Streifen durch flimmerndes Beamerlicht. */
  flicker: number;
}
export const CLEAN: Camera = { ambient: 0.15, noise: 1, bend: 0, blur: 0, ghost: 0, jitter: 0, auto: 0, flicker: 0 };
/** So ungefähr filmt ein Handy in einem dunklen Zimmer. */
export const REAL: Camera = { ambient: 0.03, noise: 4, bend: -0.03, blur: 1, ghost: 0.12, jitter: 0.6, auto: 75, flicker: 0.08 };

const blurred = (a: Float32Array, r: number): Float32Array => {
  let out = a;
  for (let k = 0; k < r; k++) {
    for (const d of [3, W * 3]) {
      const from = out;
      out = from.map((v, i) => (2 * v + (from[i - d] ?? v) + (from[i + d] ?? v)) / 4);
    }
  }
  return out;
};

/** Filmt das Zimmer; `shoot` liefert das Kamerabild, während der Beamer mit der Helligkeit `light(x, y)` leuchtet. */
export function film(cam: Camera) {
  const spot = new Float32Array(W * H * 2).fill(-1);
  const colors = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const dx = (((i % W) + 0.5) / W - 0.5) * 1.7;
    const dy = ((Math.floor(i / W) + 0.5 - H / 2) / W) * 1.7;
    let [cx, cy] = [dx, dy];
    for (let n = 0; n < 5; n++) { const k = 1 + cam.bend * (cx * cx + cy * cy); cx = dx / k; cy = dy / k; }
    const { p, color } = hit(CAMERA, [cx * Math.cos(TURN) + Math.sin(TURN), cy, -cx * Math.sin(TURN) + Math.cos(TURN)]);
    colors.set(color, i * 3);
    const q = toProjector(p);
    // Schatten: Der Beamer trifft auf dem Weg dorthin etwas anderes.
    const first = hit(PROJECTOR, p).p;
    if (q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1 && Math.abs(first[2] - p[2]) < 0.01) spot.set([q.x, q.y], i * 2);
  }
  let old: Float32Array | null = null;
  return (light: (x: number, y: number) => number): Photo => {
    let raw: Float32Array = new Float32Array(W * H * 3);
    const [jx, jy] = [0, 0].map(() => Math.round((random() - 0.5) * 2 * cam.jitter));
    const phase = random() * 7;
    let sum = 0;
    for (let i = 0; i < W * H; i++) {
      const from = Math.min(H - 1, Math.max(0, Math.floor(i / W) + jy)) * W + Math.min(W - 1, Math.max(0, (i % W) + jx));
      const [x, y] = [spot[from * 2], spot[from * 2 + 1]];
      const band = 1 + cam.flicker * Math.sin(Math.floor(i / W) / 20 + phase);
      const l = cam.ambient + (x >= 0 ? (0.02 + 0.7 * light(x, y)) * band : 0);
      for (let c = 0; c < 3; c++) sum += raw[i * 3 + c] = colors[from * 3 + c] * l;
    }
    raw = blurred(raw, cam.blur);
    if (old && cam.ghost) { const o = old; raw = raw.map((v, i) => v * (1 - cam.ghost) + o[i] * cam.ghost); }
    old = raw;
    const gain = cam.auto ? Math.min(25, cam.auto / (sum / raw.length)) : 1;
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) data[i * 4 + c] = raw[i * 3 + c] * gain + noise() * cam.noise;
    return { width: W, height: H, data };
  };
}
export const lumaOf = ({ data }: Photo): Float32Array => Float32Array.from({ length: W * H }, (_, i) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11);
export const litBy = (n: number) => (x: number, y: number): number => {
  const { axis, bits } = n > WHITE ? stripesOf(n) : { axis: 'x', bits: 1 };
  return isLit(n, Math.floor((axis === 'x' ? x : y) * (1 << bits))) ? 1 : 0;
};
