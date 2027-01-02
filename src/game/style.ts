/**
 * Der gemeinsame Look aller Spiele: dunkles Metall, Neonkanten, Funken und Rauch.
 * Farben und Strichstärken stehen nur hier. Schwarz ist am Beamer unsichtbar, deshalb trägt immer die leuchtende Kante die Form.
 */
export type Ctx = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;

export const STYLE = {
  /** Metall von oben nach unten. */
  metal: ['#5b6a85', '#1b2232'] as [string, string],
  dark: ['#2c3548', '#0b0e16'] as [string, string],
  rim: '#9db2d3',
  edge: '#bfe4ff',
  step: '#3fa9ff',
  hot: '#ffb060',
  fire: '#ff6a2a',
  danger: '#ff3b30',
  heal: '#4dffa0',
  gold: '#ffcf4a',
  smoke: '#9aa6bb',
  font: "'Bahnschrift', 'Segoe UI', system-ui, sans-serif",
};

/** Farbe `#rrggbb` mit Deckkraft. */
export const fade = (color: string, alpha: number): string => color.slice(0, 7) + Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0');

export const poly = (points: number[], close = true): Path2D => {
  const p = new Path2D();
  for (let i = 0; i < points.length; i += 2) p.lineTo(points[i], points[i + 1]);
  if (close) p.closePath();
  return p;
};
export const ring = (x: number, y: number, r: number, from = 0, to = TAU, ry = r): Path2D => {
  const p = new Path2D();
  p.ellipse(x, y, r, ry, 0, from, to);
  return p;
};
/** Rechteck mit abgeschrägten Ecken. */
export const chip = (x: number, y: number, w: number, h: number, c = 5): Path2D =>
  poly([x + c, y, x + w - c, y, x + w, y + c, x + w, y + h - c, x + w - c, y + h, x + c, y + h, x, y + h - c, x, y + c]);
export const ngon = (x: number, y: number, r: number, n: number, turn = 0): Path2D =>
  poly(Array.from({ length: n }, (_, i) => [x + Math.cos(turn + (i / n) * TAU) * r, y + Math.sin(turn + (i / n) * TAU) * r]).flat());

/** Leuchtende Linie: breiter Schein, Farbe, heller Kern. */
export function neon(ctx: Ctx, shape: Path2D, color: string, width = 3, core = true): void {
  const alpha = ctx.globalAlpha;
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha * 0.16;
  ctx.lineWidth = width * 4.5;
  ctx.stroke(shape);
  ctx.globalAlpha = alpha * 0.35;
  ctx.lineWidth = width * 2.3;
  ctx.stroke(shape);
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.stroke(shape);
  if (!core) return;
  ctx.globalAlpha = alpha * 0.75;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = width * 0.35;
  ctx.stroke(shape);
  ctx.globalAlpha = alpha;
}

/** Metallteil mit Verlauf von `top` bis `bottom` und feiner Kante. */
export function plate(ctx: Ctx, shape: Path2D, top: number, bottom: number, rim = STYLE.rim, tone = STYLE.metal): void {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, tone[0]);
  g.addColorStop(1, tone[1]);
  ctx.fillStyle = g;
  ctx.fill(shape);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2;
  ctx.stroke(shape);
}

const glows = new Map<string, ImageBitmap>();
const GLOW = 64;
/** Ein Lichtschein je Farbe, einmal gemalt. Ein Verlauf je Aufruf und Bild kostet ein Vielfaches. */
function glowOf(color: string): ImageBitmap {
  let image = glows.get(color);
  if (image) return image;
  const c = new OffscreenCanvas(GLOW * 2, GLOW * 2);
  const g = c.getContext('2d')!;
  const light = g.createRadialGradient(GLOW, GLOW, 0, GLOW, GLOW, GLOW);
  for (const [at, alpha] of [[0, 1], [0.4, 0.35], [1, 0]]) light.addColorStop(at, fade(color, alpha));
  g.fillStyle = light;
  g.fillRect(0, 0, GLOW * 2, GLOW * 2);
  image = c.transferToImageBitmap();
  glows.set(color, image);
  return image;
}

/** Weicher Lichtschein. */
export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 0.7): void {
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * Math.min(1, Math.max(0, alpha));
  ctx.drawImage(glowOf(color.slice(0, 7)), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = before;
}
/** Kleines Licht mit weißem Kern. */
export function lamp(ctx: Ctx, x: number, y: number, r: number, color: string, on = 1): void {
  glow(ctx, x, y, r * 3.4, color, 0.75 * on);
  ctx.fillStyle = on > 0.4 ? color : fade(color, 0.45);
  ctx.fill(ring(x, y, r));
  if (on > 0.4) {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fill(ring(x, y, r * 0.45));
  }
}

/** Aufsteigende Funken über der Breite `w` bis zur Höhe `h`. */
export function embers(ctx: Ctx, t: number, w: number, h: number, color: string, n = 8): void {
  for (let i = 0; i < n; i++) {
    const k = (t * (0.5 + (i % 3) * 0.17) + i * 0.379) % 1;
    const x = Math.sin(i * 12.7) * w * 0.5 + Math.sin(t * 3 + i * 2) * 5;
    const s = 2 + (i % 3);
    ctx.fillStyle = fade(color, (1 - k) * 0.95);
    ctx.fillRect(x - s / 2, -k * h - s, s, s * 1.8);
  }
}
export function smoke(ctx: Ctx, t: number, w: number, h: number, n = 5, color = STYLE.smoke, alpha = 0.3): void {
  for (let i = 0; i < n; i++) {
    const k = (t * 0.38 + i / n) % 1;
    glow(ctx, Math.sin(i * 9.1) * w * 0.4 + Math.sin(t + i) * 7 * k, -k * h, 9 + k * w * 0.6, color, (1 - k) * Math.min(1, k * 5) * alpha);
  }
}
/** Flamme aus einer Düse, zeigt nach unten, mit negativem `h` nach oben. */
export function flame(ctx: Ctx, x: number, y: number, w: number, h: number, t: number, color = STYLE.fire): void {
  const long = h * (0.8 + 0.2 * Math.sin(t * 47 + x));
  glow(ctx, x, y + long * 0.4, Math.abs(h) * 0.9, color, 0.4);
  for (const [k, c] of [[1, fade(color, 0.75)], [0.55, '#fff3d0']] as const) {
    ctx.fillStyle = c;
    ctx.fill(poly([x - w * 0.5 * k, y, x + w * 0.5 * k, y, x, y + long * k]));
  }
}
/** Zuckender Blitz zwischen zwei Punkten. */
export function lightning(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, t: number, color: string, wild = 14, width = 3): void {
  const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14));
  const [nx, ny] = [-(y1 - y0) / (n * 14), (x1 - x0) / (n * 14)];
  const beat = Math.floor(t * 24);
  const points: number[] = [];
  for (let i = 0; i <= n; i++) {
    const off = i === 0 || i === n ? 0 : Math.sin(i * 12.9898 + beat * 78.233) * wild;
    points.push(x0 + ((x1 - x0) * i) / n + nx * off, y0 + ((y1 - y0) * i) / n + ny * off);
  }
  neon(ctx, poly(points, false), color, width);
}

// ---------- Vorgemaltes ----------
/** Feinheit der Bilder in groben Stufen, damit ein etwas gröberes Beamerbild nicht alles neu malen lässt. */
export const fine = (ctx: Ctx, size: number, most = 3): number => {
  const m = ctx.getTransform();
  return Math.min(most, Math.max(0.5, Math.ceil((Math.hypot(m.a, m.b) || 1) * size * 2) / 2));
};
const art = new Map<string, ImageBitmap>();
/** Malt ein Bild um seine Mitte einmal und kopiert es danach nur noch. */
export function stamp(ctx: Ctx, key: string, w: number, h: number, k: number, paint: (g: Ctx) => void, scale = 1): void {
  const name = `${key}|${k}`;
  let made = art.get(name);
  if (!made) {
    const c = new OffscreenCanvas(Math.max(1, Math.ceil(w * k)), Math.max(1, Math.ceil(h * k)));
    const g = c.getContext('2d')! as unknown as Ctx;
    g.scale(k, k);
    g.translate(w / 2, h / 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    paint(g);
    art.set(name, (made = c.transferToImageBitmap()));
  }
  ctx.drawImage(made, (-w / 2) * scale, (-h / 2) * scale, w * scale, h * scale);
}
