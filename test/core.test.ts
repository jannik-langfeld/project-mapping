import { describe, expect, it } from 'vitest';
import { apply, contains, invert, isConvex, squareToQuad } from '../src/geometry';
import { createSurface, emptyMap, parseMap, shapeOf } from '../src/model';

const quad = [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.2, y: 0.7 }];
const unit = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

describe('Perspektive', () => {
  it('legt die Ecken des Quadrats auf die Ecken der Fläche und zurück', () => {
    const m = squareToQuad(quad)!;
    const back = invert(m)!;
    unit.forEach((u, i) => {
      const p = apply(m, u);
      expect(p.x).toBeCloseTo(quad[i].x);
      expect(p.y).toBeCloseTo(quad[i].y);
      expect(apply(back, p).x).toBeCloseTo(u.x);
      expect(apply(back, p).y).toBeCloseTo(u.y);
    });
  });

  it('erkennt eingedrückte und verdrehte Vierecke', () => {
    expect(isConvex(quad)).toBe(true);
    expect(isConvex([quad[0], quad[1], { x: 0.3, y: 0.3 }, quad[3]])).toBe(false);
    expect(isConvex([quad[0], quad[2], quad[1], quad[3]])).toBe(false);
  });
});

describe('Flächen', () => {
  it('nimmt bei eingedrücktem Viereck den Umriss statt einer kaputten Perspektive', () => {
    const s = createSurface('quad', [quad[0], quad[1], { x: 0.3, y: 0.3 }, quad[3]], []);
    expect(shapeOf(s, 16 / 9)!.toUv.every(Number.isFinite)).toBe(true);
  });

  it('zeichnet Flächen ohne Ausdehnung nicht', () => {
    expect(shapeOf(createSurface('quad', Array(4).fill({ x: 0.5, y: 0.5 }), []), 1)).toBeNull();
  });

  it('macht aus einem Kreis einen Umriss innerhalb des Vierecks', () => {
    const shape = shapeOf(createSurface('ellipse', unit, []), 1)!;
    expect(contains(shape.outline, { x: 540, y: 540 })).toBe(true);
    expect(contains(shape.outline, { x: 20, y: 20 })).toBe(false);
  });
});

describe('Raum laden', () => {
  it('übersteht Sichern und Öffnen', () => {
    const map = emptyMap('Wohnzimmer');
    map.surfaces.push(createSurface('quad', quad, []));
    const loaded = parseMap(JSON.parse(JSON.stringify(map)));
    expect(loaded).toEqual({ ...map, surfaces: [{ ...map.surfaces[0], id: loaded.surfaces[0].id }] });
  });

  it('lehnt fremde Dateien ab und verwirft kaputte Flächen', () => {
    expect(() => parseMap({ foo: 1 })).toThrow('keine gültige Raumkarte');
    expect(() => parseMap(null)).toThrow();
    const map = parseMap({
      version: 1,
      name: 'x',
      surfaces: [null, { points: [] }, { kind: 'quad', points: quad, color1: 'url(x)', speed: 'schnell', effect: 'gibtsnicht' }],
    });
    expect(map.surfaces).toHaveLength(1);
    expect(map.surfaces[0]).toMatchObject({ speed: 1, effect: 'neon', color1: '#ff2bd6' });
  });
});
