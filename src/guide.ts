import type { Vec2 } from './geometry';
import { bendable, onArc } from './map/edit';
import { shapeOf, VIRTUAL_HEIGHT, type Surface } from './model';

export interface GuideOptions {
  active: boolean;
  /** Mit ausgewählt, aber ohne Griffe. */
  with?: boolean;
  corner: number | null;
  /** Pixel je CSS-Pixel. */
  ratio: number;
  /** Größe des ganzen Bilds in Pixeln, falls die Leinwand nur einen Ausschnitt zeigt. */
  size?: { width: number; height: number };
  /** Zeigt Griffe in den Kantenmitten zum Biegen. */
  bends?: boolean;
  /** Feines Kreuz statt Punkt, damit die Ecke darunter zu sehen ist. */
  fine?: boolean;
}

/** Kantenmitten, an denen man eine Kante rund zieht. Sehr kurze Kanten bekommen keinen Griff. `width` und `height` sind das ganze Bild. */
export function bendHandles(s: Surface, width: number, height: number, least: number): { edge: number; p: Vec2 }[] {
  if (!bendable(s)) return [];
  const at = s.points.map((p) => ({ x: p.x * width, y: p.y * height }));
  return at.flatMap((a, edge) => {
    if (s.kind === 'line' && edge === at.length - 1) return [];
    const b = at[(edge + 1) % at.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) < least) return [];
    const m = onArc(a, b, s.bends?.[edge] ?? 0, 0.5);
    return [{ edge, p: { x: m.x / width, y: m.y / height } }];
  });
}

/** Zeichnet Umriss und Griffe einer Fläche, in der Vorschau wie auf der Wand. */
export function drawGuide(ctx: CanvasRenderingContext2D, s: Surface, o: GuideOptions): void {
  const { width, height } = o.size ?? ctx.canvas;
  const shape = shapeOf(s, width / height);
  const k = height / VIRTUAL_HEIGHT;
  const path = (pts: Vec2[], unit: Vec2): void => {
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x * unit.x, p.y * unit.y) : ctx.moveTo(p.x * unit.x, p.y * unit.y)));
    ctx.closePath();
  };
  const stroke = (color: string, w: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w * o.ratio;
    ctx.stroke();
  };
  if (shape) {
    ctx.beginPath();
    for (const ring of [shape.outline, ...shape.holes]) path(ring, { x: k, y: k });
    if (o.active) stroke('rgba(0,0,0,.7)', 4);
    stroke(o.active ? '#fff' : o.with ? '#22e0ff' : 'rgba(255,255,255,.3)', o.active || o.with ? 1.5 : 1);
  }
  if (!o.active) return;
  if (s.kind === 'ellipse' || s.kind === 'shape') {
    ctx.beginPath();
    path(s.points, { x: width, y: height });
    ctx.setLineDash([5 * o.ratio, 5 * o.ratio]);
    stroke('rgba(255,255,255,.5)', 1);
    ctx.setLineDash([]);
  }
  if (o.bends) {
    for (const { p } of bendHandles(s, width / o.ratio, height / o.ratio, 44)) {
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, 4 * o.ratio, 0, Math.PI * 2);
      ctx.fillStyle = '#10131a';
      ctx.fill();
      stroke('#22e0ff', 1.5);
    }
  }
  // Bei gemalten Umrissen mit vielen Punkten wären große Griffe im Weg.
  const dot = s.points.length > 16 ? 4 : 6;
  s.points.forEach((p, i) => {
    const on = i === o.corner;
    if (o.fine && on) return drawCross(ctx, p, o.ratio, { width, height });
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, (on ? dot * 1.5 : dot) * o.ratio, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#22e0ff' : '#fff';
    ctx.fill();
    stroke('#000', 2);
  });
}

/** Fadenkreuz mit freier Mitte. */
export function drawCross(ctx: CanvasRenderingContext2D, p: Vec2, ratio: number, size: { width: number; height: number } = ctx.canvas): void {
  const [x, y] = [p.x * size.width, p.y * size.height];
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(x + dx * 4 * ratio, y + dy * 4 * ratio);
    ctx.lineTo(x + dx * 20 * ratio, y + dy * 20 * ratio);
  }
  ctx.strokeStyle = '#22e0ff';
  ctx.lineWidth = 1.5 * ratio;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - ratio / 2, y - ratio / 2, ratio, ratio);
}

/** Nummerierte Marken, die beim Neuanpassen auf die echten Ecken gezogen werden. */
export function drawMarks(ctx: CanvasRenderingContext2D, marks: { x: number; y: number; on: boolean; set: boolean }[], ratio: number, size: { width: number; height: number } = ctx.canvas): void {
  const { width, height } = size;
  marks.forEach((m, i) => {
    const [x, y] = [m.x * width, m.y * height];
    const color = m.on ? '#22e0ff' : m.set ? '#5cf08c' : '#ffd23c';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 * ratio;
    ctx.beginPath();
    ctx.arc(x, y, 16 * ratio, 0, Math.PI * 2);
    ctx.moveTo(x - 26 * ratio, y);
    ctx.lineTo(x + 26 * ratio, y);
    ctx.moveTo(x, y - 26 * ratio);
    ctx.lineTo(x, y + 26 * ratio);
    ctx.stroke();
    // Am Bildrand rückt die Zahl nach innen.
    const side = (at: number, size: number): number => (at > size / 2 ? -1 : 1) * 32 * ratio;
    ctx.fillStyle = color;
    ctx.font = `700 ${26 * ratio}px 'Segoe UI', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.set ? '✓' : String(i + 1), x + side(x, width), y + side(y, height));
  });
}
