import { expect, it } from 'vitest';
import { Pace } from '../src/pace';

/** Spielt zehn Sekunden mit einer Bildlücke, die von der Auflösung abhängt. */
const run = (gap: (scale: number, i: number) => number): Pace => {
  const pace = new Pace();
  for (let i = 0; i < 1200; i++) pace.tick(gap(pace.scale, i));
  return pace;
};

it('lässt ein flüssiges Bild scharf, auch mit einzelnen Aussetzern', () => {
  expect(run(() => 16.7).scale).toBe(1);
  expect(run((_, i) => (i % 40 ? 16.7 : 33)).scale).toBe(1);
  expect(run((_, i) => (i % 3 ? 16.7 : 900)).scale).toBe(1);
});

it('zeichnet gröber, bis es flüssig ist', () => {
  expect(run((scale) => (scale > 0.9 ? 33 : 16.7)).scale).toBe(0.8);
  expect(run((scale, i) => (scale > 0.9 ? 33 : scale > 0.7 && i % 2 ? 33 : 16.7)).scale).toBe(0.65);
});

it('bleibt scharf, wenn gröber nichts bringt', () => {
  expect(run(() => 33).scale).toBe(1);
});
