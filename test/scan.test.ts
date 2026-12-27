import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../src/geometry';
import { Finder, type Photo } from '../src/scan/outline';
import { readPhone } from '../src/net/protocol';
import { ordered, Room } from '../src/scan/place';
import { coverage, Decoder, FIRST, isLit, shift, STEPS, stripesOf, WHITE } from '../src/scan/stripes';

/** Nachgebautes Zimmer: Wand, Schrank davor, offenes Regal mit Büchern und ein flaches Bild. Maße in Metern. */
type P3 = [number, number, number];
interface Box { x: number; y: number; w: number; h: number; z: number; color(x: number, y: number): P3 }
const W = 640;
const H = 360;
const ASPECT = 16 / 9;
const WALL = 3;
const stripes = (x: number, y: number): P3 => (Math.sin(x * 90) + Math.sin(y * 9) > 0.3 ? [170, 60, 50] : [60, 110, 170]);
const CABINET: Box = { x: -1, y: 0.1, w: 0.6, h: 0.65, z: 2.6, color: () => [150, 110, 80] };
const SHELF: Box = { x: 0.35, y: -0.2, w: 0.6, h: 0.9, z: 2.7, color: (x, y) => ((x - 0.35) % 0.3 < 0.03 || (y + 0.2) % 0.29 < 0.03 ? [190, 180, 160] : stripes(x, y)) };
const PICTURE: Box = { x: -0.55, y: -0.65, w: 0.7, h: 0.45, z: WALL - 0.005, color: (x, y) => (x < -0.52 || x > 0.12 || y < -0.62 || y > -0.23 ? [40, 38, 36] : stripes(x, y / 3)) };
const BOXES = [CABINET, SHELF, PICTURE];
/** Beamer im Ursprung, Kamera steht daneben, höher und schaut leicht zurück. */
const PROJECTOR: P3 = [0, 0, 0];
const CAMERA: P3 = [0.9, -0.25, 0.1];
const TURN = -0.27;

const toProjector = ([x, y, z]: P3): Vec2 => ({ x: x / z / 1.3 + 0.5, y: (y / z / 1.3) * ASPECT + 0.5 });
const toCamera = (p: P3): Vec2 => {
  const [dx, dy, dz] = p.map((v, i) => v - CAMERA[i]);
  const x = dx * Math.cos(TURN) - dz * Math.sin(TURN);
  const z = dx * Math.sin(TURN) + dz * Math.cos(TURN);
  return { x: (x / z / 1.7 + 0.5) * W, y: (dy / z / 1.7) * W + H / 2 };
};
const corners = (b: Box, to: (p: P3) => Vec2): Vec2[] => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => to([x, y, b.z]));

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
const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = (): number => (random() + random() - 1) * 3;

function scan() {
  const spot = new Float32Array(W * H * 2).fill(-1);
  const colors = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const cx = (((i % W) + 0.5) / W - 0.5) * 1.7;
    const cy = ((Math.floor(i / W) + 0.5 - H / 2) / W) * 1.7;
    const d: P3 = [cx * Math.cos(TURN) + Math.sin(TURN), cy, -cx * Math.sin(TURN) + Math.cos(TURN)];
    const { p, color } = hit(CAMERA, d);
    colors.set(color, i * 3);
    const q = toProjector(p);
    // Schatten: Der Beamer trifft auf dem Weg dorthin etwas anderes.
    const first = hit(PROJECTOR, p).p;
    if (q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1 && Math.abs(first[2] - p[2]) < 0.01) spot.set([q.x, q.y], i * 2);
  }
  const shot = (n: number): { luma: Float32Array; photo: Photo } => {
    const luma = new Float32Array(W * H);
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      const [x, y] = [spot[i * 2], spot[i * 2 + 1]];
      const { axis, bits } = n > WHITE ? stripesOf(n) : { axis: 'x', bits: 1 };
      const on = x >= 0 && isLit(n, Math.floor((axis === 'x' ? x : y) * (1 << bits)));
      const light = 0.15 + (on ? 0.7 : 0.02);
      const grain = noise();
      for (let c = 0; c < 3; c++) data[i * 4 + c] = colors[i * 3 + c] * light + grain;
      luma[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
    }
    return { luma, photo: { width: W, height: H, data } };
  };
  const decoder = new Decoder(W, H);
  for (let n = FIRST; n < STEPS; n++) decoder.add(n, shot(n).luma);
  const map = decoder.finish();
  const room = new Room(map, ASPECT, random);
  const white = shot(WHITE);
  return { map, room, finder: new Finder(white.photo, room), white, again: shot(WHITE) };
}

const scanned = scan();
const off = (a: Vec2[], b: Vec2[]): number => Math.max(...a.map((p, i) => Math.hypot((p.x - b[i].x) * ASPECT, p.y - b[i].y))) * 1080;

describe('Handy-Scan', () => {
  it('gibt benachbarten Streifen Nummern, die sich in genau einem Muster unterscheiden', () => {
    const normal = Array.from({ length: STEPS }, (_, n) => n).filter((n) => n >= FIRST && !stripesOf(n).inverse && stripesOf(n).axis === 'x');
    for (let cell = 1; cell < 256; cell++) expect(normal.filter((n) => isLit(n, cell) !== isLit(n, cell - 1))).toHaveLength(1);
  });

  it('findet das Beamerbild im Kamerabild', () => {
    expect(coverage(scanned.map)).toBeGreaterThan(0.3);
    const frame = scanned.room.frame()!;
    const truth = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => toCamera([(x - 0.5) * 1.3 * WALL, ((y - 0.5) / ASPECT) * 1.3 * WALL, WALL]));
    frame.forEach((p, i) => expect(Math.hypot(p.x - truth[i].x, p.y - truth[i].y)).toBeLessThan(2.5));
  });

  for (const [name, box] of [['Schrank', CABINET], ['Regal', SHELF], ['Bild', PICTURE]] as const) {
    it(`${name}: vier Ecken vom Foto sitzen im Beamerbild`, () => {
      expect(off(scanned.room.toBeamer(corners(box, toCamera))!, corners(box, toProjector))).toBeLessThan(4);
    });
    it(`${name}: ein Tipp in die Mitte findet den Umriss`, () => {
      const real = corners(box, toCamera);
      const found = scanned.finder.tap({ x: real.reduce((s, p) => s + p.x, 0) / 4 + 3, y: real.reduce((s, p) => s + p.y, 0) / 4 + 5 });
      expect(found).not.toBeNull();
      expect(Math.max(...found!.map((p, i) => Math.hypot(p.x - real[i].x, p.y - real[i].y)))).toBeLessThan(8);
      expect(off(scanned.room.toBeamer(found!)!, corners(box, toProjector))).toBeLessThan(25);
    });
  }

  it('lehnt unbrauchbare Ecken ab und ordnet brauchbare', () => {
    expect(scanned.room.toBeamer([{ x: 300, y: 100 }, { x: 310, y: 100 }, { x: 320, y: 100 }, { x: 330, y: 100 }])).toBeNull();
    const square = [{ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }];
    expect(ordered(square)).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
  });

  it('nimmt vom Handy nur vier gültige Ecken und echte Schritte an', () => {
    const [a, b, c, d] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const p = [a, b, c, d];
    expect(readPhone(JSON.stringify({ t: 'surface', p }))).toEqual({ t: 'surface', p });
    for (const bad of [[a, b, c], [a, b, c, d, a], [a, b, { x: 'x', y: 1 }, d], [a, b, { x: 99, y: 1 }, d], [a, b, null, d], null]) {
      expect(readPhone(JSON.stringify({ t: 'surface', p: bad }))).toBeNull();
      expect(readPhone(JSON.stringify({ t: 'outline', p: bad }))).toEqual({ t: 'outline', p: null });
    }
    expect(readPhone('{"t":"pattern","n":5}')).toEqual({ t: 'pattern', n: 5 });
    for (const n of [-2, 1.5, 99, '3']) expect(readPhone(JSON.stringify({ t: 'pattern', n }))).toBeNull();
  });

  it('merkt, ob das Handy gewackelt hat', () => {
    const { luma } = scanned.white;
    expect(shift(luma, scanned.again.luma, W)).toBeLessThan(0.5);
    const moved = luma.map((_, i) => luma[Math.max(0, i - 5)]);
    expect(shift(luma, moved, W)).toBeGreaterThan(1.5);
  });
});
