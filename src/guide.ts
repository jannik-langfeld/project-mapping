import type { Vec2 } from './geometry';
import { shapeOf, VIRTUAL_HEIGHT, type Surface } from './model';

export interface GuideOptions {
  active: boolean;
  /** Mit ausgewählt, aber ohne Griffe. */
  with?: boolean;
  corner: number | null;
  /** Pixel je CSS-Pixel. */
  ratio: number;
}

/** Zeichnet Umriss und Griffe einer Fläche, in der Vorschau wie auf der Wand. */
export function drawGuide(ctx: CanvasRenderingContext2D, s: Surface, o: GuideOptions): void {
  const { width, height } = ctx.canvas;
  const shape = shapeOf(s, width / height);
  const k = height / VIRTUAL_HEIGHT;
  const path = (pts: Vec2[], unit: Vec2): void => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x * unit.x, p.y * unit.y) : ctx.moveTo(p.x * unit.x, p.y * unit.y)));
    ctx.closePath();
  };
  const stroke = (color: string, w: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w * o.ratio;
    ctx.stroke();
  };
  if (shape) {
    path(shape.outline, { x: k, y: k });
    if (o.active) stroke('rgba(0,0,0,.7)', 4);
    stroke(o.active ? '#fff' : o.with ? '#22e0ff' : 'rgba(255,255,255,.3)', o.active || o.with ? 1.5 : 1);
  }
  if (!o.active) return;
  if (s.kind === 'ellipse') {
    path(s.points, { x: width, y: height });
    ctx.setLineDash([5 * o.ratio, 5 * o.ratio]);
    stroke('rgba(255,255,255,.5)', 1);
    ctx.setLineDash([]);
  }
  s.points.forEach((p, i) => {
    const on = i === o.corner;
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, (on ? 9 : 6) * o.ratio, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#22e0ff' : '#fff';
    ctx.fill();
    stroke('#000', 2);
  });
}

export function drawCross(ctx: CanvasRenderingContext2D, p: Vec2, ratio: number): void {
  const { width, height } = ctx.canvas;
  ctx.strokeStyle = '#22e0ff';
  ctx.lineWidth = 2 * ratio;
  ctx.beginPath();
  ctx.moveTo(p.x * width - 18 * ratio, p.y * height);
  ctx.lineTo(p.x * width + 18 * ratio, p.y * height);
  ctx.moveTo(p.x * width, p.y * height - 18 * ratio);
  ctx.lineTo(p.x * width, p.y * height + 18 * ratio);
  ctx.stroke();
}
