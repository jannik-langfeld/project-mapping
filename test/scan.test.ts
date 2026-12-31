import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../src/geometry';
import { readPhone } from '../src/net/protocol';
import { bestPhoto, Finder } from '../src/scan/outline';
import { ordered, Room } from '../src/scan/place';
import { packScan, unpackScan } from '../src/scan/save';
import { coverage, Decoder, FIRST, isLit, shift, STEPS, stripesOf, WHITE } from '../src/scan/stripes';
import { ASPECT, CABINET, CLEAN, corners, film, H, litBy, lumaOf, PICTURE, random, REAL, SHELF, toCamera, toProjector, W, WALL, type Camera } from './room';

function scan(cam: Camera) {
  const shoot = film(cam);
  const decoder = new Decoder(W, H);
  const before = lumaOf(shoot(litBy(WHITE)));
  for (let n = FIRST; n < STEPS; n++) decoder.add(n, lumaOf(shoot(litBy(n))));
  const after = lumaOf(shoot(litBy(WHITE)));
  const photos = [1, 0.38, 0.13].map((level) => shoot(() => level));
  const map = decoder.finish();
  const room = new Room(map, ASPECT, random);
  const photo = bestPhoto(photos, map);
  return { cam, map, room, photo, photos, before, after, finder: new Finder(photo, room) };
}
const clean = scan(CLEAN);
const real = scan(REAL);
const bright = scan({ ...REAL, auto: 260 });
const off = (a: Vec2[], b: Vec2[]): number => Math.max(...a.map((p, i) => Math.hypot((p.x - b[i].x) * ASPECT, p.y - b[i].y))) * 1080;

describe('Handy-Scan', () => {
  it('gibt benachbarten Streifen Nummern, die sich in genau einem Muster unterscheiden', () => {
    const normal = Array.from({ length: STEPS }, (_, n) => n).filter((n) => n >= FIRST && !stripesOf(n).inverse && stripesOf(n).axis === 'x');
    for (let cell = 1; cell < 256; cell++) expect(normal.filter((n) => isLit(n, cell) !== isLit(n, cell - 1))).toHaveLength(1);
  });

  it('findet das Beamerbild im Kamerabild', () => {
    expect(coverage(clean.map)).toBeGreaterThan(0.3);
    const frame = clean.room.frame()!;
    const truth = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => toCamera([(x - 0.5) * 1.3 * WALL, ((y - 0.5) / ASPECT) * 1.3 * WALL, WALL]));
    frame.forEach((p, i) => expect(Math.hypot(p.x - truth[i].x, p.y - truth[i].y)).toBeLessThan(2.5));
  });

  for (const [name, box] of [['Schrank', CABINET], ['Regal', SHELF], ['Bild', PICTURE]] as const) {
    for (const [kind, scanned, hand, tap] of [['sauber', clean, 4, 20], ['wie mit echtem Handy', real, 7, 30], ['überbelichtet', bright, 7, 30]] as const) {
      it(`${name}, ${kind}: Ecken und Tipp sitzen im Beamerbild`, () => {
        const seen = corners(box, (p) => toCamera(p, scanned.cam.bend));
        expect(off(scanned.room.toBeamer(seen)!, corners(box, toProjector))).toBeLessThan(hand);
        const found = scanned.finder.tap({ x: (seen[0].x + seen[2].x) / 2 + 3, y: (seen[0].y + seen[2].y) / 2 + 5 });
        expect(found).not.toBeNull();
        expect(off(scanned.room.toBeamer(found!)!, corners(box, toProjector))).toBeLessThan(tap);
      });
    }
  }

  it('zieht ein grob aufgezogenes Viereck an die Kanten', () => {
    const [a, , c] = corners(PICTURE, (p) => toCamera(p, REAL.bend));
    const found = real.finder.around({ x: c.x + 5, y: c.y + 6 }, { x: a.x - 7, y: a.y - 5 });
    expect(off(real.room.toBeamer(found)!, corners(PICTURE, toProjector))).toBeLessThan(12);
  });

  it('nimmt bei Überbelichtung ein dunkleres Foto', () => {
    expect(clean.photos.indexOf(clean.photo)).toBe(0);
    expect(bright.photos.indexOf(bright.photo)).toBeGreaterThan(0);
  });

  it('gibt nur Hinweise, wenn etwas besser ginge', () => {
    // Im nachgebauten Zimmer ragt das Beamerbild unten aus dem Foto. Mit Rand darunter wäre alles zu sehen.
    expect(clean.room.advice()).toContain('nicht ganz zu sehen');
    const taller = (a: Float32Array): Float32Array => { const out = new Float32Array(W * (H + 40)).fill(NaN); out.set(a); return out; };
    const whole = { width: W, height: H + 40, x: taller(clean.map.x), y: taller(clean.map.y) };
    expect(new Room(whole, ASPECT, random).advice()).toBeNull();
  });

  it('lässt sich als Bild sichern und wieder lesen', () => {
    const back = unpackScan(packScan(real.photo, real.map));
    expect(back.photo.data).toEqual(real.photo.data);
    for (let i = 0; i < real.map.x.length; i += 97) {
      if (Number.isNaN(real.map.x[i])) expect(back.map.x[i]).toBeNaN();
      else expect(Math.hypot(back.map.x[i] - real.map.x[i], back.map.y[i] - real.map.y[i])).toBeLessThan(0.0003);
    }
  });

  it('lehnt unbrauchbare Ecken ab und ordnet brauchbare', () => {
    expect(clean.room.toBeamer([{ x: 300, y: 100 }, { x: 310, y: 100 }, { x: 320, y: 100 }, { x: 330, y: 100 }])).toBeNull();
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
    for (const s of [clean, real, bright]) expect(shift(s.before, s.after, W)).toBeLessThan(2);
    const moved = real.after.map((_, i) => real.after[Math.max(0, i - 5)]);
    expect(shift(real.before, moved, W)).toBeGreaterThan(3);
  });
});
