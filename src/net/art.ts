import { PLAYER_STYLES, type Player } from '../game/arena';
import { drawPlayer } from '../game/draw';
import { glow, ring } from '../game/style';
import type { SkinId } from '../game/skins';
import { el } from '../dom';

/** Symbole als Striche auf 24 mal 24, damit sie in jeder Größe scharf sind und nichts nachladen. */
const ICONS = {
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  end: 'M5 21V4h11l-2 4 2 4H5',
  stats: 'M4 20V12h4v8M10 20V4h4v16M16 20v-6h4v6M2 20h20',
  game: 'M7 8h10l4 9-3 2-3-4H9l-3 4-3-2zM8 10v4M6 12h4M16 11v.1M18 13v.1',
  pad: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 9a3 3 0 100 6 3 3 0 000-6z',
  name: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-5 4-7 8-7s8 2 8 7',
  aim: 'M12 5a7 7 0 100 14 7 7 0 000-14zM12 1v6M12 17v6M1 12h6M17 12h6',
  jump: 'M5 13l7-7 7 7M5 20l7-7 7 7',
  climb: 'M12 2l3 7 7 .6-5.4 4.6L18.300 21 12 17.200 5.700 21l1.700-6.800L2 9.600 9 9z',
  bash: 'M3 10l4-4 5 5-4 4zM12 11l7 7M14 4l1 3M19 6l-3 2M20 11l-3-1',
  brawl: 'M2 9h15l5 2v2h-9l-2 3H8l-1 4H3l2-7H2zM20 4v3',
  wave: 'M12 3l6 4v6c0 4-3 6.500-6 8-3-1.500-6-4-6-8V7zM12 8v5M9.500 10.500h5M1 20c2-2 3 0 5 0M18 20c2 0 3-2 5 0',
  tanks: 'M3 14h18l-2 5H5zM8 14l1-4h6l1 4M14 10l7-4',
};
export type IconName = keyof typeof ICONS;
export const icon = (name: IconName): SVGSVGElement => strokes(ICONS[name]);
export function strokes(d: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** Figur aus dem Spiel als Standbild. Sie schwebt per CSS, neu gezeichnet wird sie dafür nicht. */
export function paintSoldier(canvas: HTMLCanvasElement, skin: SkinId, style: number, dir: 1 | -1 = 1): void {
  const k = 3;
  canvas.width = 110 * k;
  canvas.height = 130 * k;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { color } = PLAYER_STYLES[style];
  ctx.scale(k, k);
  glow(ctx, 55, 70, 55, color, 0.35);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke(ring(55, 116, 34, 0, Math.PI * 2, 7));
  // Mit Fahrtwind weht der Schal, statt schlaff herunterzuhängen.
  const pose = { style, skin, x: 55, y: 72, vx: 0, vy: 1100, dir, ground: {}, stunned: 0 } as unknown as Player;
  drawPlayer(ctx, pose, 1.6, 0.4);
}
export const soldier = (skin: SkinId, style: number, dir: 1 | -1 = 1): HTMLCanvasElement => {
  const canvas = el('canvas', { className: 'soldier' });
  paintSoldier(canvas, skin, style, dir);
  return canvas;
};

/** Hintergrund der Menüs. Bewegt werden nur fertige Ebenen, das übernimmt die Grafikeinheit. */
export const backdrop = (): HTMLElement =>
  el('div', { className: 'backdrop' }, el('i', { className: 'haze' }), el('i', { className: 'haze two' }), el('i', { className: 'lines' }), el('i', { className: 'sweep' }));
