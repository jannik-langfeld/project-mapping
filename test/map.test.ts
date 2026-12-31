import { describe, expect, it } from 'vitest';
import { bounds, distance, type Vec2 } from '../src/geometry';
import { buildLevel } from '../src/game/level';
import { addPoint, areaOf, around, bendTo, bent, closedLoop, keepView, mirror, onArc, punch, simplify, snapPoint, split, straighten, toPolygon, turned, viewOf, WHOLE, zoomAt } from '../src/map/edit';
import { FORMS } from '../src/map/forms';
import { createSurface, emptyMap, MAX_OUTLINE, MAX_POINTS, MAX_SEGMENTS, parseMap, shapeOf, type Surface, type SurfaceKind } from '../src/model';
import { moveMap } from '../src/show/align';

const A = 16 / 9;
const box = (x: number, y: number, w: number, h: number): Vec2[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const make = (kind: SurfaceKind, points: Vec2[], more: Partial<Surface> = {}): Surface => ({ ...createSurface(kind, points, []), ...more });
const circle = (n: number, r: number, to = 1): Vec2[] => Array.from({ length: n }, (_, i) => ({ x: 500 + Math.cos((i / n) * to * Math.PI * 2) * r, y: 500 + Math.sin((i / n) * to * Math.PI * 2) * r }));

describe('Formen', () => {
  it('füllen das Quadrat und passen in den Shader', () => {
    for (const f of FORMS) for (const k of [0, f.amount?.def ?? 0.5, 1]) {
      const rings = f.rings(k);
      const b = bounds(rings[0]);
      for (const v of [b.x, b.y, 1 - b.w, 1 - b.h]) expect(Math.abs(v), `${f.id} ${k}`).toBeLessThan(0.02);
      expect(rings.flat().length).toBeLessThanOrEqual(MAX_SEGMENTS);
      expect(rings.flat().every((p) => Number.isFinite(p.x + p.y))).toBe(true);
    }
  });
  it('überleben Speichern, unbekannte werden zu freien Formen', () => {
    const map = { ...emptyMap(), surfaces: [make('shape', box(0.1, 0.1, 0.2, 0.2), { form: 'star', amount: 0.3 }), make('shape', box(0.1, 0.1, 0.2, 0.2), { form: 'gibtsnicht' })] };
    const [star, odd] = parseMap(JSON.parse(JSON.stringify(map))).surfaces;
    expect([star.kind, star.form, star.amount]).toEqual(['shape', 'star', 0.3]);
    expect([odd.kind, odd.form]).toEqual(['polygon', undefined]);
  });
  it('kaputte Krümmungen und Löcher aus Dateien fallen weg', () => {
    const bad = { ...make('quad', box(0, 0, 0.5, 0.5)), bends: [9, 'x', null], holes: [[{ x: 0.1, y: 0.1 }], 'x', box(0.1, 0.1, 0.1, 0.1)] };
    const [s] = parseMap({ ...emptyMap(), surfaces: [bad] }).surfaces;
    expect(s.bends).toEqual([1, 0, 0, 0]);
    expect(s.holes).toHaveLength(1);
  });
});

describe('Runde Kanten', () => {
  it('gehen durch den gezogenen Punkt und bleiben im Rahmen', () => {
    const [a, b] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const bend = bendTo(a, b, { x: 50, y: -40 });
    expect(onArc(a, b, bend, 0.5).y).toBeCloseTo(-40);
    expect(onArc(a, b, bend, 0).x).toBeCloseTo(0);
    expect(onArc(a, b, bend, 1).x).toBeCloseTo(100);
    expect(bendTo(a, b, { x: 50, y: 1 })).toBe(0);
    const many = circle(MAX_POINTS, 300);
    expect(bent(many, many.map(() => 1), true).length).toBeLessThanOrEqual(MAX_OUTLINE);
  });
  it('bleiben beim Einfügen einer Ecke ungefähr rund', () => {
    const s = make('polygon', box(0.2, 0.2, 0.4, 0.4), { bends: [0.4, 0, 0, 0] });
    const before = areaOf(shapeOf(s, A)!.outline);
    const [a, b] = [{ x: 0.2 * 1920, y: 0.2 * 1080 }, { x: 0.6 * 1920, y: 0.2 * 1080 }];
    const mid = onArc(a, b, 0.4, 0.5);
    addPoint(s, 0, { x: mid.x / 1920, y: mid.y / 1080 });
    expect(s.points).toHaveLength(5);
    expect(Math.abs(areaOf(shapeOf(s, A)!.outline) / before - 1)).toBeLessThan(0.05);
  });
});

describe('Malen', () => {
  it('schließt erst am Anfang, nicht vorher und nicht beim Zittern', () => {
    const line = circle(80, 200);
    for (let i = 4; i < 76; i++) expect(closedLoop(line.slice(0, i), 10, 300)).toBeNull();
    expect(closedLoop([...line, line[0]], 10, 300)).not.toBeNull();
    expect(closedLoop([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 2, y: -3 }], 1, 300)).toBeNull();
  });
  it('kreuzt der Strich sich selbst, fallen die Enden weg', () => {
    const loop = closedLoop([{ x: -50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 0, y: -40 }], 5, 300)!;
    expect(bounds(loop)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });
  it('ein Umriss mit tausend Punkten bleibt bearbeitbar und genau', () => {
    const out = simplify(circle(1000, 200), 1.3);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(Math.abs(areaOf(out) / (Math.PI * 40000) - 1)).toBeLessThan(0.02);
  });
  it('Begradigen macht aus einem krummen Kasten ein Viereck ab oben links', () => {
    const wobble = box(0.2, 0.2, 0.4, 0.4).flatMap((a, i, all) => { const b = all[(i + 1) % 4]; return [0, 0.25, 0.5, 0.75].map((k) => ({ x: a.x + (b.x - a.x) * k + (k ? 0.003 : 0), y: a.y + (b.y - a.y) * k })); }).reverse();
    const s = make('polygon', wobble);
    straighten(s, A);
    expect(s.kind).toBe('quad');
    expect(distance(s.points[0], { x: 0.2, y: 0.2 })).toBeLessThan(0.01);
    expect(distance(s.points[1], { x: 0.6, y: 0.2 })).toBeLessThan(0.01);
  });
});

describe('Bearbeiten', () => {
  const lean = [{ x: 0.1, y: 0.1 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.7 }, { x: 0.1, y: 0.9 }];
  it('Fächer füllen auch ein schräges Regal ohne Lücke bis zu den Ecken', () => {
    const parts = split(make('quad', lean), 3, 2, 0.1);
    expect(parts).toHaveLength(6);
    expect(distance(parts[0].points[0], lean[0])).toBeLessThan(1e-9);
    expect(distance(parts[5].points[2], lean[2])).toBeLessThan(1e-9);
    // Hinten, wo das Regal kleiner erscheint, sind auch die Fächer schmaler.
    const width = (s: Surface): number => s.points[1].x - s.points[0].x;
    expect(width(parts[2])).toBeLessThan(width(parts[0]));
  });
  it('zweimal spiegeln ergibt wieder dasselbe Bild, Text bleibt lesbar', () => {
    for (const kind of ['quad', 'polygon'] as const) for (const axis of ['x', 'y'] as const) {
      const s = make(kind, lean, { bends: [0.2, 0, -0.1, 0.3] });
      const before = areaOf(shapeOf(s, A)!.outline);
      const start = structuredClone(s);
      mirror(s, axis, { x: 500, y: 500 }, A);
      expect(areaOf(shapeOf(s, A)!.outline)).toBeCloseTo(before, 3);
      if (kind === 'quad') expect(s.points[0].x).toBeLessThan(s.points[1].x);
      mirror(s, axis, { x: 500, y: 500 }, A);
      s.points.forEach((p, i) => expect(distance(p, start.points[i])).toBeLessThan(1e-9));
      expect(s.bends).toEqual(start.bends);
    }
  });
  it('Drehen verzerrt trotz Breitbild nicht', () => {
    const move = turned({ x: 960, y: 540 }, 90, 1, A);
    const p = move({ x: (960 + 100) / 1920, y: 0.5 });
    expect(p.x * 1920).toBeCloseTo(960);
    expect(p.y * 1080).toBeCloseTo(640);
  });
  it('Löcher stanzen, mitwandern lassen und im Spiel fest bleiben', () => {
    const wall = make('quad', box(0.2, 0.4, 0.4, 0.4));
    const picture = make('shape', box(0.3, 0.5, 0.1, 0.1), { form: 'heart' });
    expect(around(picture, [wall, picture], A)).toBe(wall);
    expect(around(make('quad', box(0.1, 0.5, 0.2, 0.1)), [wall], A)).toBeNull();
    const map = { ...emptyMap(), autoSteps: false, surfaces: [wall] };
    const solid = buildLevel(map, A, 1);
    punch(wall, picture, A);
    expect(shapeOf(wall, A)!.holes).toHaveLength(1);
    expect(buildLevel(map, A, 1).solids).toEqual(solid.solids);
    const moved = moveMap(map, (p) => ({ x: p.x + 0.1, y: p.y })).surfaces[0];
    expect(moved.holes![0][0].x).toBeCloseTo(wall.holes![0][0].x + 0.1);
    toPolygon(wall, A);
    expect(shapeOf(wall, A)!.holes).toHaveLength(1);
  });
  it('rastet erst an Ecken, dann an Kanten und am Bildrand ein', () => {
    const other = [make('quad', box(0.2, 0.2, 0.2, 0.2))];
    expect(snapPoint({ x: 0.203, y: 0.204 }, other, A, 9).p).toEqual({ x: 0.2, y: 0.2 });
    expect(snapPoint({ x: 0.3, y: 0.204 }, other, A, 9).p.y).toBeCloseTo(0.2);
    expect(snapPoint({ x: 0.002, y: 0.6 }, other, A, 9).p).toEqual({ x: 0, y: 0.6 });
    expect(snapPoint({ x: 0.6, y: 0.6 }, other, A, 9).at).toBeNull();
  });
  it('gemalte Möbel bremsen den Levelbau nicht', () => {
    const blobs = [0, 1, 2, 3].map((n) => make('polygon', circle(64, 110).map((p, i) => ({ x: (p.x - 300 + n * 450 + (i % 3) * 4) / 1920, y: (p.y + (n % 2) * 150) / 1080 }))));
    const start = performance.now();
    buildLevel({ ...emptyMap(), surfaces: blobs }, A, 1);
    const time = performance.now() - start;
    console.info(`Levelbau mit vier gemalten Möbeln: ${Math.round(time)} ms`);
    expect(time).toBeLessThan(1500);
  });
});

describe('Zoom', () => {
  it('hält den Punkt unter dem Zeiger und bleibt im Bild', () => {
    const p = { x: 0.7, y: 0.3 };
    const v = zoomAt(WHOLE, p, 4);
    expect((p.x - v.x) * v.k).toBeCloseTo(0.7);
    expect(zoomAt(v, p, 1 / 100)).toEqual(WHOLE);
    expect(keepView({ k: 2, x: 3, y: -1 })).toEqual({ k: 2, x: 0.5, y: 0 });
    const near = viewOf(box(0.8, 0.8, 0.1, 0.1));
    expect(near.k).toBeCloseTo(7);
    expect(near.x).toBeLessThan(0.8);
  });
});
