import { chip, fade, fine, flame, glow, lamp, neon, plate, poly, ring, stamp, STYLE, type Ctx } from './style';
import type { SkinId } from './skins';

/** Was die Figur gerade tut, in Einheiten der Figur (Radius 26). */
export interface Motion { t: number; wind: number; vy: number; air: boolean }
type Tone = [string, string];
interface Look {
  /** Beinstärke, Farben vorn und hinten, Lage des Knies. */
  leg: { wide: number; front: string; back: string; knee: number };
  /** Was hinter der Figur weht, je Bild neu gezeichnet. Deshalb sparsam. */
  behind(ctx: Ctx, color: string, m: Motion): void;
  /** Rumpf und Kopf, einmal vorgemalt. `on` heißt: Augen leuchten. */
  body(g: Ctx, color: string, on: boolean): void;
}

const SHELL: Tone = ['#d5deed', '#55617a'];
const HIDE: Tone = ['#8068c4', '#21183f'];
const FUR: Tone = ['#8d93a8', '#282a38'];
const CLOTH: Tone = ['#39405a', '#0e111b'];

/** Band, das gegen die Bewegung weht. */
const ribbon = (x: number, y: number, n: number, long: number, m: Motion, shift = 0): Path2D => {
  const p = [x, y];
  for (let i = 1; i <= n; i++) {
    p.push(x - i * (long + m.wind * 4), y + i * (4.5 - m.wind * 4.2) - Math.max(-14, Math.min(14, m.vy * 0.012)) * (i / n) + Math.sin(m.t * 9 - i * 1.1 + shift) * (1 + m.wind * 2));
  }
  return poly(p, false);
};
const line = (ctx: Ctx, shape: Path2D, color: string, width: number): void => {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(shape);
};
const fill = (ctx: Ctx, shape: Path2D, color: string): void => {
  ctx.fillStyle = color;
  ctx.fill(shape);
};
/** Leuchtendes Auge mit hellem Kern, dunkel bei Benommenheit. */
const eye = (g: Ctx, shape: Path2D, core: Path2D, x: number, y: number, color: string, on: boolean): void => {
  fill(g, shape, on ? color : '#10141f');
  if (!on) return;
  glow(g, x, y, 15, color, 0.7);
  fill(g, core, 'rgba(255,255,255,.85)');
};

export const LOOKS: Record<SkinId, Look> = {
  /** Kampfanzug mit Visier und Schal. */
  soldier: {
    leg: { wide: 6.5, front: '#2a3347', back: '#151b28', knee: 5.5 },
    behind: (ctx, color, m) => neon(ctx, ribbon(-3, -11, 5, 3, m), color, 3.6, false),
    body(g, color, on) {
      plate(g, chip(-14, -11, 8, 15, 2), -11, 4, fade(color, 0.6), STYLE.dark);
      plate(g, poly([-9, -13, 9, -13, 11, -5, 6, 8, -6, 8, -10, -4]), -13, 8, color);
      neon(g, poly([1, -8, 6, -8, 3, -1]), color, 1.4);
      plate(g, poly([-9, -15, -11, -24, -6, -32, 3, -33, 10, -28, 11, -20, 7, -14]), -33, -14, color);
      eye(g, poly([1, -27, 10.5, -26, 11.5, -20.5, 3, -21]), poly([4, -26, 10, -25.4, 10.4, -23.6, 4.4, -24]), 9, -23.5, color, on);
    },
  },
  /** Helle Schale, schmale Taille, ein einzelnes Auge und Kabel im Nacken. */
  android: {
    leg: { wide: 4.5, front: '#aebbd0', back: '#4a566c', knee: 4 },
    behind(ctx, color, m) {
      line(ctx, ribbon(-7, -17, 4, 2.4, m), fade(color, 0.9), 2.2);
      line(ctx, ribbon(-7, -12, 4, 2, m, 1.6), fade(color, 0.55), 2.2);
    },
    body(g, color, on) {
      plate(g, chip(-3.5, -3, 7, 10, 1), -3, 7, STYLE.rim, STYLE.dark);
      plate(g, poly([-7, 4, 7, 4, 5, 9, -5, 9]), 4, 9, color, SHELL);
      plate(g, poly([-11, -13, 10, -13, 11, -7, 5, 0, -5, 0, -11, -7]), -13, 0, color, SHELL);
      lamp(g, 3, -7, 2.8, color);
      plate(g, chip(-3, -17, 6, 5, 1), -17, -12, STYLE.rim, STYLE.dark);
      plate(g, chip(-10, -35, 20, 19, 6), -35, -16, color, SHELL);
      fill(g, poly([-1, -31, 9, -31, 11, -28, 11, -22, 8, -20, -1, -20, -3, -23, -3, -28]), '#0a0e17');
      eye(g, ring(5, -25.5, 3.8), ring(5.8, -26, 1.7), 5, -25.5, color, on);
      line(g, poly([-6, -34, -8, -42], false), STYLE.rim, 1.8);
      lamp(g, -8, -42, 1.9, color, on ? 1 : 0.2);
    },
  },
  /** Langer Schädel, Mandelauge und Fühler. */
  alien: {
    leg: { wide: 5, front: '#5b489a', back: '#2c2255', knee: 9 },
    behind(ctx, color, m) {
      line(ctx, ribbon(-13, -30, 5, 2.4, m), color, 3);
      line(ctx, ribbon(-12, -25, 4, 2.6, m, 1.4), fade(color, 0.7), 2.6);
      line(ctx, ribbon(-9, -20, 4, 2.2, m, 2.8), fade(color, 0.45), 2.2);
    },
    body(g, color, on) {
      plate(g, poly([-7, -13, 7, -13, 9, -7, 4, 1, 5, 8, -5, 8, -4, 1, -9, -7]), -13, 8, color, HIDE);
      for (const y of [-7, -2, 3]) line(g, poly([-1, y, 5 - (y + 7) * 0.2, y - 1.5], false), color, 1.5);
      plate(g, poly([-3, -18, 3, -18, 4, -11, -4, -11]), -18, -11, color, HIDE);
      plate(g, poly([6, -15, 11, -21, 12, -28, 7, -36, -3, -41, -13, -39, -17, -33, -14, -26, -6, -20, 1, -16]), -41, -15, color, HIDE);
      for (const [x, y] of [[-10, -34], [-5, -37], [-6, -31]]) fill(g, ring(x, y, 1.5), fade(color, 0.8));
      eye(g, poly([-1, -25, 4, -30, 10.5, -30.5, 11, -26, 7, -21.5, 2, -21]), poly([5, -28.5, 9, -29, 9, -26.5, 6, -25.5]), 6, -26, color, on);
    },
  },
  /** Kapuze, zwei Schlitze als Augen und ein Umhang bis zu den Füßen. */
  phantom: {
    leg: { wide: 5.5, front: '#252b40', back: '#121623', knee: 5.5 },
    behind(ctx, color, m) {
      const lift = Math.max(-9, Math.min(9, m.vy * 0.012));
      const edge = [3, -14];
      for (let i = 0; i <= 3; i++) {
        const sway = Math.sin(m.t * 6 - i) * (1 + m.wind * 2);
        edge.push(-25 - m.wind * 17 + i * 7.5 + sway, 15 + (i % 2) * 6 - m.wind * (12 - i * 3) - lift);
      }
      const cape = poly([-8, -15, ...edge.slice(2), ...edge.slice(0, 2)]);
      fill(ctx, cape, '#171b2b');
      line(ctx, cape, color, 2.2);
    },
    body(g, color, on) {
      plate(g, poly([-10, -14, 9, -14, 10, -6, 6, 9, -7, 9, -10, -4]), -14, 9, color, CLOTH);
      neon(g, poly([-8, -9, 7, 2], false), color, 1.6);
      neon(g, poly([-7, 4, 7, 4], false), color, 1.6);
      plate(g, poly([-12, -12, -13, -24, -9, -34, -1, -41, 7, -33, 12, -24, 10, -14, 4, -10]), -41, -10, color, CLOTH);
      fill(g, poly([0, -31, 7, -30, 11, -23, 8, -15, 1, -15, -2, -23]), '#05070c');
      eye(g, poly([0.5, -26, 4.8, -23.8, 4.5, -21.8, 1, -23]), poly([1.8, -24.7, 4, -23.5, 3.6, -22.9]), 5, -23, color, on);
      if (on) fill(g, poly([10.5, -25.5, 6.8, -23.8, 7, -21.8, 10, -23]), color);
    },
  },
  /** Runde Glaskugel, dicker Anzug und Tornister, der beim Springen zündet. */
  cosmonaut: {
    leg: { wide: 8.5, front: '#a4b1c8', back: '#4c586f', knee: 4 },
    behind(ctx, color, m) {
      if (m.air && m.vy < 0) flame(ctx, -15, 5, 7, 17, m.t, color);
    },
    body(g, color, on) {
      plate(g, chip(-20, -16, 10, 21, 3), -16, 5, color);
      lamp(g, -15, -10, 1.8, color);
      plate(g, chip(-12, -13, 24, 23, 6), -13, 10, color, SHELL);
      plate(g, chip(-1, -6, 10, 8, 1.5), -6, 2, STYLE.rim, STYLE.dark);
      for (const [x, c] of [[2, STYLE.danger], [6, color]] as const) fill(g, ring(x, -2, 1.5), c);
      plate(g, chip(-10, -15, 20, 5, 2), -15, -10, color, STYLE.dark);
      const dome = ring(0, -27, 14.5);
      plate(g, dome, -41, -13, color, SHELL);
      const glass = ring(3.5, -27, 10.5, 0, Math.PI * 2, 9.5);
      fill(g, glass, '#0a1120');
      fill(g, glass, fade(color, on ? 0.5 : 0.08));
      line(g, glass, STYLE.rim, 1.4);
      if (on) glow(g, 6, -27, 17, color, 0.55);
      line(g, ring(3.5, -27, 7.2, -2.7, -1.4), 'rgba(255,255,255,.9)', 2.4);
      fill(g, ring(9, -23, 1.2), 'rgba(255,255,255,.7)');
    },
  },
  /** Spitze Ohren, Schnauze und buschiger Schweif. */
  wolf: {
    leg: { wide: 6, front: '#5c6277', back: '#2b2e3d', knee: 8.5 },
    behind(ctx, color, m) {
      const wag = Math.sin(m.t * (4 + m.wind * 6)) * 3;
      const lift = Math.max(-10, Math.min(10, m.vy * 0.014)) + m.wind * 3;
      const tail = poly([-5, 4, -14, 6 - lift * 0.3, -21, 0 - lift * 0.7 + wag * 0.4, -24, -10 - lift + wag], false);
      line(ctx, tail, color, 9.5);
      line(ctx, tail, '#4d5266', 6);
      line(ctx, poly([-22.5, -4 - lift * 0.8 + wag * 0.7, -24, -10 - lift + wag], false), color, 5);
    },
    body(g, color, on) {
      plate(g, poly([-10, -14, 9, -13, 11, -5, 6, 8, -6, 8, -11, -3]), -14, 8, color, FUR);
      plate(g, poly([-10, -9, 10, -6, 9, -1, -10, -4]), -9, -1, color, STYLE.dark);
      lamp(g, 4, -5, 2, color);
      plate(g, poly([-3, -30, 1, -43, 7, -29]), -43, -29, color, STYLE.dark);
      plate(g, poly([-8, -12, -14, -19, -11, -22, -13, -28, -10, -30, -9, -43, -2, -33, 6, -31, 11, -26, 19, -23, 19, -19, 11, -15, 4, -13]), -43, -12, color, FUR);
      fill(g, poly([-8, -38, -4, -32, -8, -30]), fade(color, 0.7));
      fill(g, poly([16, -23.5, 19.5, -22.5, 19, -20, 16.5, -21]), '#0a0d15');
      line(g, poly([18, -18.5, 9, -18.5, 6, -20], false), color, 1.4);
      eye(g, poly([2, -28.5, 10, -25, 4, -23.5]), poly([4, -27, 8, -25.3, 5, -24.6]), 6, -25.5, color, on);
    },
  },
};

const BOX = 104;
/** Beide Fassungen entstehen zusammen, damit ein Treffer mitten im Spiel nichts neu malt. */
const made = new Set<string>();

/** Rumpf und Kopf als fertiges Bild um den Mittelpunkt der Figur. Danach kostet jede Figur nur noch eine Kopie. */
export function drawBody(ctx: Ctx, skin: SkinId, color: string, on = true): void {
  const k = fine(ctx, 1, 5);
  const key = `body ${skin} ${color}`;
  const paint = (lit: boolean) => (g: Ctx): void => {
    g.translate(0, 14);
    LOOKS[skin].body(g, color, lit);
  };
  ctx.save();
  ctx.translate(0, -14);
  if (!made.has(key + k)) {
    made.add(key + k);
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = 0;
    stamp(ctx, `${key} ${!on}`, BOX, BOX, k, paint(!on));
    ctx.globalAlpha = alpha;
  }
  stamp(ctx, `${key} ${on}`, BOX, BOX, k, paint(on));
  ctx.restore();
}
