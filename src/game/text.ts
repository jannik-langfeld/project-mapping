import { STYLE } from './style';

export function text(ctx: CanvasRenderingContext2D, words: string, x: number, y: number, px: number, color = '#fff', align: CanvasTextAlign = 'center'): void {
  ctx.font = `800 ${px}px ${STYLE.font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,.8)';
  ctx.lineWidth = px * 0.16;
  ctx.strokeText(words, x, y);
  ctx.fillStyle = color;
  ctx.fillText(words, x, y);
}
