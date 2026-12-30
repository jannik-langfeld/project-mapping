import type { Vec2 } from '../geometry';

/** Fertige Formen im Einheitsquadrat, oben links ist 0/0. Die vier Ecken der Fläche verzerren sie perspektivisch. */
export interface Form {
  id: string;
  name: string;
  /** Regler für die eine Größe, die an dieser Form einstellbar ist. */
  amount?: { label: string; def: number };
  /** Erster Umriss außen, weitere sind Löcher. */
  rings: (amount: number) => Vec2[][];
}

const v = (x: number, y: number): Vec2 => ({ x, y });
/** Bogen in Bogenmaß, 0 zeigt nach rechts, positiv läuft im Uhrzeigersinn. */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return v(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  });
const round = (cx: number, cy: number, rx: number, ry: number, n: number): Vec2[] => arc(cx, cy, rx, ry, 0, Math.PI * 2, n).slice(0, n);
const corners = (n: number, turn = -Math.PI / 2): Vec2[] => stretch(round(0, 0, 1, 1, n).map((_, i) => v(Math.cos(turn + (i / n) * Math.PI * 2), Math.sin(turn + (i / n) * Math.PI * 2))));
/** Zieht einen Umriss so, dass er das Quadrat ganz ausfüllt. */
function stretch(points: Vec2[]): Vec2[] {
  const [x0, x1] = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))];
  const [y0, y1] = [Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y))];
  return points.map((p) => v((p.x - x0) / (x1 - x0), (p.y - y0) / (y1 - y0)));
}
const fixed = (...points: [number, number][]) => (): Vec2[][] => [points.map(([x, y]) => v(x, y))];
const P = Math.PI;

export const FORMS: Form[] = [
  {
    id: 'rounded', name: 'Abgerundet', amount: { label: 'Rundung', def: 0.4 },
    rings: (k) => {
      const r = Math.max(0.01, k * 0.5);
      return [[...arc(1 - r, r, r, r, -P / 2, 0, 7), ...arc(1 - r, 1 - r, r, r, 0, P / 2, 7), ...arc(r, 1 - r, r, r, P / 2, P, 7), ...arc(r, r, r, r, P, P * 1.5, 7)]];
    },
  },
  { id: 'triangle', name: 'Dreieck', amount: { label: 'Spitze', def: 0.5 }, rings: (k) => [[v(k, 0), v(1, 1), v(0, 1)]] },
  { id: 'gable', name: 'Haus', amount: { label: 'Dachhöhe', def: 0.4 }, rings: (k) => [[v(0.5, 0), v(1, k), v(1, 1), v(0, 1), v(0, k)]] },
  {
    id: 'arch', name: 'Rundbogen', amount: { label: 'Bogenhöhe', def: 0.45 },
    rings: (k) => { const h = Math.max(0.02, k); return [[...arc(0.5, h, 0.5, h, P, P * 2, 18), v(1, 1), v(0, 1)]]; },
  },
  { id: 'half', name: 'Halbkreis', rings: () => [arc(0.5, 1, 0.5, 1, P, P * 2, 22)] },
  { id: 'quarter', name: 'Viertelkreis', rings: () => [[v(0, 1), ...arc(0, 1, 1, 1, -P / 2, 0, 14)]] },
  { id: 'hexagon', name: 'Sechseck', rings: () => [corners(6, 0)] },
  { id: 'octagon', name: 'Achteck', rings: () => [corners(8, P / 8)] },
  {
    id: 'star', name: 'Stern', amount: { label: 'Zacken', def: 0.45 },
    rings: (k) => [stretch(Array.from({ length: 10 }, (_, i) => { const a = -P / 2 + (i * P) / 5; const r = i % 2 ? 1 - Math.max(0.05, Math.min(0.9, k * 1.1 + 0.1)) : 1; return v(Math.cos(a) * r, Math.sin(a) * r); }))],
  },
  {
    id: 'heart', name: 'Herz',
    rings: () => [stretch(Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * P * 2; return v(16 * Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))); }))],
  },
  {
    id: 'frame', name: 'Rahmen', amount: { label: 'Breite', def: 0.25 },
    rings: (k) => { const w = Math.max(0.02, Math.min(0.48, k / 2)); return [[v(0, 0), v(1, 0), v(1, 1), v(0, 1)], [v(w, w), v(1 - w, w), v(1 - w, 1 - w), v(w, 1 - w)]]; },
  },
  {
    id: 'ring', name: 'Ring', amount: { label: 'Breite', def: 0.35 },
    rings: (k) => { const r = 0.5 - Math.max(0.02, Math.min(0.48, k / 2)); return [round(0.5, 0.5, 0.5, 0.5, 40), round(0.5, 0.5, r, r, 32)]; },
  },
  {
    id: 'corner', name: 'Winkel', amount: { label: 'Breite', def: 0.4 },
    rings: (k) => { const w = Math.max(0.05, Math.min(0.95, k)); return [[v(0, 0), v(w, 0), v(w, 1 - w), v(1, 1 - w), v(1, 1), v(0, 1)]]; },
  },
  {
    id: 'cross', name: 'Kreuz', amount: { label: 'Breite', def: 0.34 },
    rings: (k) => {
      const [a, b] = [0.5 - Math.max(0.04, Math.min(0.96, k)) / 2, 0.5 + Math.max(0.04, Math.min(0.96, k)) / 2];
      return [[v(a, 0), v(b, 0), v(b, a), v(1, a), v(1, b), v(b, b), v(b, 1), v(a, 1), v(a, b), v(0, b), v(0, a), v(a, a)]];
    },
  },
  {
    id: 'arrow', name: 'Pfeil', amount: { label: 'Spitze', def: 0.45 },
    rings: (k) => { const x = 1 - Math.max(0.05, Math.min(0.95, k)); return [[v(0, 0.28), v(x, 0.28), v(x, 0), v(1, 0.5), v(x, 1), v(x, 0.72), v(0, 0.72)]]; },
  },
  { id: 'bolt', name: 'Blitz', rings: fixed([0.55, 0], [0, 0.58], [0.42, 0.58], [0.25, 1], [1, 0.38], [0.56, 0.38], [0.9, 0]) },
  { id: 'moon', name: 'Mond', rings: () => [stretch([...arc(0.5, 0.5, 0.5, 0.5, -P * 0.36, -P * 1.64, 26), ...arc(0.72, 0.5, 0.42, 0.42, P * 0.44, P * 1.56, 18).slice(1, -1)])] },
  { id: 'drop', name: 'Tropfen', rings: () => [stretch([v(0.5, 0), ...arc(0.5, 0.66, 0.34, 0.34, -P * 0.17, P * 1.17, 24)])] },
  {
    id: 'cloud', name: 'Wolke',
    rings: () => [stretch([...arc(0.2, 0.72, 0.2, 0.22, P / 2, P * 1.42, 8), ...arc(0.42, 0.36, 0.23, 0.32, P * 1.08, P * 1.78, 9), ...arc(0.7, 0.42, 0.16, 0.24, P * 1.3, P * 1.95, 6), ...arc(0.82, 0.72, 0.18, 0.22, P * 1.6, P * 2.5, 9)])],
  },
];

export const formById = (id: unknown): Form | undefined => FORMS.find((f) => f.id === id);
