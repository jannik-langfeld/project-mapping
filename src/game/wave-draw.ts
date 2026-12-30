import { PLAYER_STYLES, RADIUS } from './arena';
import { lookDirection } from './brawl';
import { drawPlayer } from './draw';
import { FOES, isBoss, type FoeKind } from './foes';
import { GUNS, TRAPS, type TrapId } from './goods';
import { chip, embers, fade, flame, glow, lamp, lightning, neon, ngon, plate, poly, ring, STYLE, TAU, type Ctx } from './style';
import { BLEED, REACTOR, type Built, type Foe, type Guard, type Wave } from './wave';

const CORE = '#22e0ff';
const FRAMES = 8;

// ---------- Vorgemalte Gegner ----------
/**
 * Jeder Gegner wird je Schritt nur einmal gemalt und danach als fertiges Bild kopiert. Sonst wären es bei
 * vierzig Gegnern tausende Zeichenbefehle je Bild. Gemalt wird um die Mitte, Blick nach rechts.
 */
const art = new Map<string, ImageBitmap>();
const REACH: Record<FoeKind, number> = { crawler: 44, drone: 46, gunner: 52, bomber: 46, brute: 74, warden: 118, core: 150 };
const steps = (kind: FoeKind): number => (isBoss(kind) ? 1 : FRAMES);

function image(kind: FoeKind, step: number, lit: boolean, k: number): ImageBitmap {
  const key = `${kind}|${step}|${lit}|${k}`;
  let made = art.get(key);
  if (made) return made;
  const reach = REACH[kind];
  const c = new OffscreenCanvas(Math.ceil(reach * 2 * k), Math.ceil(reach * 2 * k));
  const g = c.getContext('2d')! as unknown as Ctx;
  g.scale(k, k);
  g.translate(reach, reach);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // Der Schein hebt dunkles Metall auf der Wand ab.
  glow(g, 0, 0, reach, FOES[kind].color, 0.3);
  PAINT[kind](g, (step / FRAMES) * TAU, FOES[kind].color);
  if (lit) {
    // Getroffen: dieselbe Form, fast weiß.
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(255,255,255,.7)';
    g.fillRect(-reach, -reach, reach * 2, reach * 2);
  }
  art.set(key, (made = c.transferToImageBitmap()));
  return made;
}
/** Feinheit der Bilder in groben Stufen, damit ein etwas gröberes Beamerbild nicht alles neu malen lässt. */
export const fine = (ctx: Ctx, size: number): number => {
  const m = ctx.getTransform();
  return Math.min(3, Math.max(0.5, Math.ceil((Math.hypot(m.a, m.b) || 1) * size * 2) / 2));
};

/** Malt in der Lobby je Bild einen Gegner vor, damit im Spiel nichts stockt. */
let warm = 0;
export function warmUp(ctx: Ctx, size: number): void {
  const all = (Object.keys(FOES) as FoeKind[]).flatMap((kind) => Array.from({ length: steps(kind) * 2 }, (_, i) => [kind, i >> 1, i % 2 === 1] as const));
  const next = all[warm++ % all.length];
  image(next[0], next[1], next[2], fine(ctx, size));
}

function limb(g: Ctx, points: number[], color: string, width: number): void {
  const p = poly(points, false);
  g.strokeStyle = color;
  g.lineWidth = width + 2.6;
  g.stroke(p);
  g.strokeStyle = '#1c2435';
  g.lineWidth = width;
  g.stroke(p);
}

const PAINT: Record<FoeKind, (g: Ctx, a: number, color: string) => void> = {
  crawler(g, a, color) {
    for (const [i, x] of [-9, 0, 9].entries()) {
      for (const back of [true, false]) {
        const p = a + i * 2.1 + (back ? Math.PI : 0);
        const foot = x * 1.9 + Math.cos(p) * 6;
        limb(g, [x, 2, x * 1.5 + 2, -9 + (back ? -2 : 0), foot, 16 - Math.max(0, Math.sin(p)) * 6], fade(color, back ? 0.5 : 0.95), back ? 2 : 2.8);
      }
    }
    plate(g, poly([-18, 4, -16, -7, -5, -13, 9, -11, 18, -3, 16, 6, -10, 8]), -13, 8, color, STYLE.dark);
    neon(g, poly([-13, -4, -3, -9, 5, -8], false), color, 1.6);
    neon(g, poly([16, 3, 23, 0, 21, 6], false), '#ffffff', 1.4, false);
    lamp(g, 10, -3, 3.6, color);
  },
  drone(g, a, color) {
    for (const x of [-22, 22]) {
      g.fillStyle = fade(STYLE.rim, 0.25);
      g.fill(ring(x, -13, 15, 0, TAU, 3));
      neon(g, poly([x - Math.cos(a) * 14, -13, x + Math.cos(a) * 14, -13], false), STYLE.rim, 1.5, false);
    }
    plate(g, poly([-25, -10, 25, -10, 13, 0, -13, 0]), -10, 0, color);
    plate(g, poly([-13, -4, -8, -13, 8, -13, 14, -3, 6, 13, -6, 13]), -13, 13, color, STYLE.dark);
    neon(g, poly([-5, 13, -3, 20 + Math.sin(a) * 2, 3, 20 + Math.sin(a) * 2, 5, 13], false), color, 1.4);
    lamp(g, 5, 0, 5, color);
  },
  gunner(g, a, color) {
    for (const back of [true, false]) {
      const p = a + (back ? Math.PI : 0);
      const foot = [Math.sin(p) * 11 + (back ? -2 : 3), 24 - Math.max(0, Math.cos(p)) * 7];
      limb(g, [0, 6, foot[0] * 0.3 - 7, 14, ...foot, foot[0] + 7, foot[1]], fade(color, back ? 0.5 : 1), back ? 4 : 5);
    }
    plate(g, poly([-15, -14, 2, -21, 15, -13, 13, 6, -9, 9, -17, 0]), -21, 9, color, STYLE.dark);
    neon(g, poly([-10, -9, 1, -14, 8, -10], false), color, 1.8);
    plate(g, chip(5, -6, 32, 8, 2), -6, 2, color);
    neon(g, poly([14, -2, 32, -2], false), color, 1.4);
    lamp(g, 7, -12, 3.6, color);
    g.strokeStyle = STYLE.rim;
    g.lineWidth = 1.6;
    g.stroke(poly([-11, -14, -15, -30], false));
    lamp(g, -15, -31, 2, color);
  },
  bomber(g, a, color) {
    for (const x of [-8, 8]) {
      const p = a + (x > 0 ? Math.PI : 0);
      limb(g, [x * 0.6, 10, x + 3, 15, x + Math.sin(p) * 8, 20 - Math.max(0, Math.cos(p)) * 7], color, 3);
    }
    plate(g, ngon(0, -2, 18, 10, a * 0.1), -20, 16, color, STYLE.dark);
    for (let i = -2; i <= 2; i++) {
      g.fillStyle = i % 2 ? color : '#141a10';
      g.fill(poly([i * 7 - 4, 6, i * 7 + 3, 6, i * 7, 12, i * 7 - 7, 12]));
    }
    neon(g, ring(0, -4, 9), color, 1.8);
    glow(g, 0, -4, 17, color, 0.8);
    lamp(g, 0, -4, 4.5, '#fff3a0');
    neon(g, poly([4, -19, 8, -27, 14, -29], false), color, 1.8);
  },
  brute(g, a, color) {
    for (const back of [true, false]) {
      const p = a + (back ? Math.PI : 0);
      const foot = [Math.sin(p) * 12 + (back ? -10 : 6), 36 - Math.max(0, Math.cos(p)) * 6];
      limb(g, [back ? -8 : 4, 8, foot[0] - 5, 22, ...foot], fade(color, back ? 0.5 : 1), back ? 10 : 12);
      plate(g, chip(foot[0] - 10, foot[1] - 6, 24, 8, 3), foot[1] - 6, foot[1] + 2, color, STYLE.dark);
    }
    plate(g, poly([-34, -12, -22, -32, 10, -34, 25, -20, 22, 6, 8, 16, -20, 16, -36, 4]), -34, 16, color, STYLE.dark);
    plate(g, poly([-30, -14, -20, -29, 2, -30, -6, -12]), -30, -12, STYLE.rim);
    // Offener Rücken: die Schwachstelle.
    for (const y of [-8, 0, 8]) neon(g, poly([-38, y, -28, y + 2], false), '#ff9a3c', 3);
    glow(g, -36, 0, 24, '#ff9a3c', 0.7);
    lamp(g, 13, -21, 5, color);
    // Schild
    const shield = poly([34, -44, 44, -34, 46, 26, 36, 36, 32, 28, 32, -36]);
    g.fillStyle = fade(color, 0.35);
    g.fill(shield);
    neon(g, shield, color, 2.6);
    limb(g, [14, -4, 32, -2], color, 7);
  },
  warden(g, _a, color) {
    for (const s of [-1, 1]) {
      plate(g, poly([s * 40, -34, s * 92, -50, s * 104, -18, s * 84, 12, s * 50, 20]), -50, 20, color, STYLE.dark);
      neon(g, poly([s * 52, -20, s * 88, -30, s * 90, -10], false), color, 2.4);
      plate(g, chip(s > 0 ? 70 : -92, 8, 22, 34, 5), 8, 42, STYLE.rim, STYLE.dark);
      lamp(g, s * 81, 42, 5, color);
    }
    plate(g, ngon(0, 0, 62, 8, Math.PI / 8), -62, 62, color);
    plate(g, ngon(0, 0, 46, 8, Math.PI / 8), -46, 46, STYLE.rim, STYLE.dark);
    for (let i = 0; i < 8; i++) neon(g, poly([Math.cos((i * TAU) / 8) * 50, Math.sin((i * TAU) / 8) * 50, Math.cos((i * TAU) / 8) * 58, Math.sin((i * TAU) / 8) * 58], false), color, 2);
  },
  core(g, _a, color) {
    for (let i = 0; i < 10; i++) {
      const b = (i / 10) * TAU;
      const [c, s] = [Math.cos(b), Math.sin(b)];
      const at = (r: number, o: number): number[] => [c * r - s * o, s * r + c * o];
      plate(g, poly([...at(66, -16), ...at(100, -9), ...at(132, 0), ...at(100, 9), ...at(66, 16)]), s * 100 - 34, s * 100 + 34, color, STYLE.dark);
      neon(g, poly([...at(84, 0), ...at(118, 0)], false), color, 2.2);
    }
    plate(g, ngon(0, 0, 80, 12), -80, 80, color);
    plate(g, ngon(0, 0, 60, 12), -60, 60, STYLE.rim, STYLE.dark);
    neon(g, ring(0, 0, 70), color, 2.4);
  },
};

/** Ein Gegner als Standbild, für die Vorschau der nächsten Welle. */
export function drawFoeIcon(ctx: Ctx, kind: FoeKind, x: number, y: number, scale: number): void {
  const reach = REACH[kind];
  ctx.drawImage(image(kind, 1, false, 2), x - reach * scale, y - reach * scale, reach * 2 * scale, reach * 2 * scale);
}

function drawFoe(ctx: Ctx, f: Foe, game: Wave, t: number, k: number): void {
  const { size } = game;
  const { color, radius, flies } = FOES[f.kind];
  const n = steps(f.kind);
  // Schritte hängen am Weg, damit die Beine nicht rutschen. Flieger drehen ihre Rotoren nach der Zeit.
  const way = flies ? t * 5 : ((f.x / size) * f.dir) / (radius * 3.4);
  const step = n === 1 ? 0 : (((Math.floor(way * n) % n) + n) % n);
  const reach = REACH[f.kind] * size;
  const born = f.rise > 0 ? Math.max(0.05, 1 - f.rise / (isBoss(f.kind) ? 1.4 : 0.55)) : 1;
  ctx.save();
  ctx.translate(f.x, f.y + (flies && !isBoss(f.kind) ? Math.sin(t * 4 + f.slot * 9) * 4 * size : 0));
  if (born < 1) {
    ctx.translate(0, flies ? 0 : radius * size * (1 - born));
    ctx.scale(born, born);
  }
  ctx.save();
  if (f.kind === 'core') ctx.rotate(t * 0.35);
  else if (f.kind !== 'warden') ctx.scale(f.dir, 1);
  const lit = f.flash > 0 || (f.fuse > 0 && Math.sin(t * 60) > 0);
  ctx.drawImage(image(f.kind, step, lit, k), -reach, -reach, reach * 2, reach * 2);
  ctx.restore();
  if (f.fuse > 0) glow(ctx, 0, 0, 70 * size, color, 0.8);
  if (f.cold > 0) glow(ctx, 0, 0, radius * 1.9 * size, TRAPS.frost.color, 0.55);
  if (isBoss(f.kind)) drawEye(ctx, f, size, t);
  ctx.restore();
  if (isBoss(f.kind) || f.hp >= f.max || born < 1) return;
  const w = Math.max(34, radius * 1.7) * size;
  const y = f.y - (radius + 15) * size;
  ctx.fillStyle = 'rgba(20,24,36,.85)';
  ctx.fillRect(f.x - w / 2, y, w, 5 * size);
  ctx.fillStyle = color;
  ctx.fillRect(f.x - w / 2, y, w * Math.max(0, f.hp / f.max), 5 * size);
}

/** Das Auge folgt dem Ziel. Lädt der Boss auf, öffnet es sich und zeigt die Schwachstelle. */
function drawEye(ctx: Ctx, f: Foe, size: number, t: number): void {
  const { color, radius } = FOES[f.kind];
  const r = radius * 0.42 * size;
  const aim = f.act?.aim ?? f.prey ?? { x: f.x + f.dir * 100, y: f.y + 40 };
  const d = Math.max(1, Math.hypot(aim.x - f.x, aim.y - f.y));
  const [ex, ey] = [((aim.x - f.x) / d) * r * 0.45, ((aim.y - f.y) / d) * r * 0.45];
  const open = f.act ? 1.25 + 0.12 * Math.sin(t * 40) : 1;
  const tone = f.act ? '#ffe14a' : color;
  glow(ctx, 0, 0, r * 2.8 * open, tone, f.act ? 0.8 : 0.5);
  ctx.fillStyle = '#0a0d15';
  ctx.fill(ring(0, 0, r * 1.15));
  lamp(ctx, ex, ey, r * 0.62 * open, tone);
  ctx.strokeStyle = tone;
  ctx.lineWidth = 4 * size;
  for (let i = 0; i < 3; i++) ctx.stroke(ring(0, 0, r * 1.45, t * (f.act ? 5 : 1.4) + (i * TAU) / 3, t * (f.act ? 5 : 1.4) + (i * TAU) / 3 + 1.2));
}

// ---------- Reaktor, Risse, Fallen ----------
export function drawReactor(ctx: Ctx, x: number, y: number, size: number, share: number, flash: number, t: number): void {
  const tone = flash > 0 ? '#ffffff' : share > 0.5 ? CORE : share > 0.25 ? STYLE.gold : STYLE.danger;
  const beat = share > 0.25 ? 0.5 + 0.5 * Math.sin(t * 2.4) : 0.5 + 0.5 * Math.sin(t * 11);
  const h = REACTOR.height;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  glow(ctx, 0, -h * 0.52, 125 + 12 * beat, tone, 0.5 + 0.2 * beat);
  plate(ctx, poly([-REACTOR.half, 0, -34, -18, 34, -18, REACTOR.half, 0]), -18, 0, tone, STYLE.dark);
  plate(ctx, poly([-30, -h, -20, -h + 16, 20, -h + 16, 30, -h, 18, -h - 10, -18, -h - 10]), -h - 10, -h + 16, tone, STYLE.dark);
  const glass = poly([-22, -18, -26, -h * 0.5, -20, -h + 16, 20, -h + 16, 26, -h * 0.5, 22, -18]);
  ctx.fillStyle = fade(tone, 0.14);
  ctx.fill(glass);
  ctx.strokeStyle = fade(tone, 0.8);
  ctx.lineWidth = 2;
  ctx.stroke(glass);
  // Der Kern schrumpft mit der Energie.
  const r = 9 + 11 * share + 2 * beat;
  glow(ctx, 0, -h * 0.5, r * 2.6, tone, 1);
  lamp(ctx, 0, -h * 0.5, r, tone);
  for (let i = 0; i < 2; i++) {
    const a = t * (1.6 + i * 0.7) * (i ? -1 : 1);
    ctx.strokeStyle = tone;
    ctx.lineWidth = 2.6;
    ctx.stroke(ring(0, -h * 0.5 + (i ? 14 : -14), 33, a, a + 3.6, 9));
  }
  if (share < 0.4) {
    ctx.translate(14, -h * 0.75);
    embers(ctx, t, 40, 90, STYLE.fire, 6);
  }
  ctx.restore();
}

function drawRifts(ctx: Ctx, game: Wave, t: number): void {
  const { size } = game;
  const coming = game.stage === 'build' || game.phase === 'countdown';
  for (const [i, r] of game.rifts.entries()) {
    const live = r.wake > 0 ? 1 : 0;
    const beat = 0.5 + 0.5 * Math.sin(t * (live ? 20 : 3) + i);
    glow(ctx, r.x, r.y - 14 * size, (70 + 50 * live + 14 * beat) * size, STYLE.danger, 0.45 + 0.4 * live);
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.scale(size, size);
    const jag = [-46, 0, -28, -7, -17, 3, -4, -10 - 5 * live, 10, 4, 22, -8, 46, 0];
    ctx.strokeStyle = STYLE.danger;
    ctx.lineWidth = 7;
    ctx.stroke(poly(jag, false));
    ctx.strokeStyle = '#ffd9c0';
    ctx.lineWidth = 2.2;
    ctx.stroke(poly(jag, false));
    if (coming) {
      // In der Bauzeit zeigt ein Pfeil: Hier kommen sie heraus.
      const y = -62 - 9 * beat;
      ctx.fillStyle = STYLE.danger;
      ctx.fill(poly([-17, y - 17, 0, y - 10, 17, y - 17, 0, y + 9]));
    }
    ctx.restore();
  }
}

function drawTrap(ctx: Ctx, b: Pick<Built, 'kind' | 'aim' | 'flash' | 'wait'>, x: number, y: number, size: number, share: number, own: string, t: number): void {
  const { color } = TRAPS[b.kind];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (b.kind === 'mine') {
    plate(ctx, poly([-17, 0, -12, -8, 12, -8, 17, 0]), -8, 0, own, STYLE.dark);
    lamp(ctx, 0, -9, 4, color, Math.sin(t * 6 + x) > 0 ? 1 : 0.2);
  } else if (b.kind === 'zap') {
    for (const s of [-1, 1]) {
      plate(ctx, chip(s * 92 - 8, -20, 16, 20, 4), -20, 0, own, STYLE.dark);
      lamp(ctx, s * 92, -22, 4, color, 0.4 + share * 0.6);
    }
    lightning(ctx, -88, -9, 88, -9, t, color, b.flash > 0 ? 16 : 6, b.flash > 0 ? 3.4 : 1.6);
  } else if (b.kind === 'frost') {
    ctx.strokeStyle = fade(color, 0.35 + 0.15 * Math.sin(t * 2));
    ctx.lineWidth = 2;
    ctx.stroke(ring(0, 0, 175, Math.PI, TAU));
    glow(ctx, 0, -20, 175, color, 0.16);
    plate(ctx, poly([-16, 0, -11, -14, 11, -14, 16, 0]), -14, 0, own, STYLE.dark);
    for (let i = 0; i < 3; i++) {
      const a = t * 0.8 + (i * Math.PI) / 3;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.6;
      ctx.stroke(poly([-Math.cos(a) * 11, -29 - Math.sin(a) * 11, Math.cos(a) * 11, -29 + Math.sin(a) * 11], false));
    }
    glow(ctx, 0, -29, 26, color, 0.8);
  } else {
    limb(ctx, [-13, 0, 0, -20], own, 4);
    limb(ctx, [13, 0, 0, -20], own, 4);
    ctx.save();
    ctx.translate(0, -34);
    ctx.rotate(b.aim);
    if (Math.abs(b.aim) > Math.PI / 2) ctx.scale(1, -1);
    if (b.wait > 0.2) {
      ctx.translate(-3, 0);
      glow(ctx, 40, 0, 24, STYLE.hot, 1);
    }
    plate(ctx, chip(4, -5, 32, 4, 1), -5, -1, color, STYLE.dark);
    plate(ctx, chip(4, 1, 32, 4, 1), 1, 5, color, STYLE.dark);
    plate(ctx, ngon(0, 0, 14, 8), -14, 14, b.flash > 0 ? '#ffffff' : own, STYLE.dark);
    lamp(ctx, 3, 0, 4, color);
    ctx.restore();
  }
  // Der Balken zeigt, wie lange eine Falle noch hält.
  if (b.kind !== 'mine' && share < 0.99) {
    ctx.fillStyle = 'rgba(20,24,36,.85)';
    ctx.fillRect(-24, 6, 48, 4);
    ctx.fillStyle = share > 0.35 ? color : STYLE.danger;
    ctx.fillRect(-24, 6, 48 * share, 4);
  }
  ctx.restore();
}

// ---------- Figuren ----------
function drawGun(ctx: Ctx, p: Guard, size: number): void {
  const aim = lookDirection(p);
  const angle = Math.atan2(aim.y, aim.x);
  const gun = GUNS[p.gun];
  const { color } = gun;
  const own = PLAYER_STYLES[p.style].color;
  const kick = p.cooldown > gun.cooldown * 0.6;
  ctx.save();
  ctx.translate(p.x, p.y + RADIUS * 0.25 * size);
  ctx.scale((size * RADIUS) / 26, (size * RADIUS) / 26);
  ctx.rotate(angle);
  if (Math.abs(angle) > Math.PI / 2) ctx.scale(1, -1);
  if (kick) ctx.translate(p.gun === 'rifle' ? -2 : -6, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const arm = (x: number, y: number): void => limb(ctx, [-5, -8, x * 0.45, 5, x, y], own, 5.2);
  if (kick) glow(ctx, 50, 0, p.gun === 'lance' || p.gun === 'arc' ? 44 : 32, p.gun === 'lance' || p.gun === 'arc' ? color : STYLE.hot, 1);
  if (p.gun === 'rifle') {
    plate(ctx, poly([-12, -5, 28, -6, 28, 3, 6, 4, 2, 13, -4, 13, -3, 4, -12, 6]), -6, 13);
    plate(ctx, chip(28, -4, 22, 4, 1), -4, 0, STYLE.rim, STYLE.dark);
    neon(ctx, poly([-4, -1.5, 22, -1.5], false), color, 2.2);
  } else if (p.gun === 'scatter') {
    plate(ctx, poly([-10, -6, 24, -8, 24, 6, -4, 5, -10, 9]), -8, 9);
    for (const y of [-7, 1]) plate(ctx, chip(22, y, 22, 6, 1), y, y + 6, color, STYLE.dark);
    neon(ctx, poly([-2, -1, 18, -1], false), color, 2);
  } else if (p.gun === 'lance') {
    plate(ctx, poly([-6, -6, 24, -6, 32, -1, 24, 6, -6, 6]), -6, 6);
    for (const y of [-5, 5]) neon(ctx, poly([26, y, 60, y * 0.5], false), color, 1.8);
    lamp(ctx, 14, 0, 4, color, 0.8);
  } else if (p.gun === 'launcher') {
    plate(ctx, chip(-18, -10, 58, 17, 4), -10, 7);
    plate(ctx, poly([40, -13, 50, -16, 50, 13, 40, 10]), -16, 13, color, STYLE.dark);
    neon(ctx, poly([-8, -2, 32, -2], false), color, 2.4);
  } else if (p.gun === 'arc') {
    plate(ctx, chip(-4, -7, 28, 14, 4), -7, 7);
    for (const x of [28, 35, 42]) neon(ctx, ring(x, 0, 3, 0, TAU, 8), color, 1.8, false);
    lamp(ctx, 50, 0, 4, color);
  } else {
    plate(ctx, poly([-6, -5, 30, -6, 30, 3, 12, 4, 9, 12, 3, 12, 4, 4, -6, 6]), -6, 12);
    plate(ctx, chip(30, -4, 16, 5, 1), -4, 1, STYLE.rim, STYLE.dark);
    neon(ctx, poly([6, -1.5, 24, -1.5], false), own, 2);
  }
  arm(16, 5);
  ctx.restore();
  ctx.fillStyle = own;
  for (let i = 2; i <= 7; i++) {
    ctx.globalAlpha = 0.75 - i / 11;
    const d = RADIUS * size + i * 30;
    ctx.fillRect(p.x + aim.x * d - 3.5, p.y + aim.y * d - 3.5, 7, 7);
  }
  ctx.globalAlpha = 1;
}

function drawGuard(ctx: Ctx, p: Guard, game: Wave, t: number): void {
  const { size } = game;
  const r = RADIUS * size;
  const { color } = PLAYER_STYLES[p.style];
  if (p.out) {
    if (p.down <= 0) return;
    // Am Boden: liegt auf der Seite, ein Ring zeigt die Zeit und die Hilfe.
    ctx.save();
    ctx.translate(p.x, p.y + r * 0.62);
    ctx.rotate((-Math.PI / 2) * p.dir);
    ctx.globalAlpha = 0.75;
    drawPlayer(ctx, { ...p, x: 0, y: 0, vx: 0, vy: 0, dir: p.dir, stunned: 1 }, size * 0.92, t);
    ctx.restore();
    const y = p.y - r * 1.5;
    ctx.lineWidth = 6 * size;
    ctx.strokeStyle = 'rgba(20,24,36,.9)';
    ctx.stroke(ring(p.x, y, r * 0.8));
    ctx.strokeStyle = p.help > 0 ? STYLE.heal : STYLE.danger;
    ctx.stroke(ring(p.x, y, r * 0.8, -Math.PI / 2, -Math.PI / 2 + TAU * (p.help > 0 ? p.help : p.down / BLEED)));
    const a = r * (0.34 + 0.05 * Math.sin(t * 8));
    neon(ctx, poly([p.x - a, y, p.x + a, y], false), p.help > 0 ? STYLE.heal : STYLE.danger, 5 * size, false);
    neon(ctx, poly([p.x, y - a, p.x, y + a], false), p.help > 0 ? STYLE.heal : STYLE.danger, 5 * size, false);
    return;
  }
  const ghost = p.power?.id === 'ghost';
  ctx.globalAlpha = ghost ? 0.25 : p.shield > 0 && Math.sin(t * 25) > 0 ? 0.4 : 1;
  drawPlayer(ctx, p, size, t);
  ctx.globalAlpha = 1;
  if (p.carry) {
    // Die Falle erscheint blass dort, wo sie gleich steht.
    ctx.globalAlpha = p.ground ? 0.55 + 0.2 * Math.sin(t * 8) : 0.2;
    drawTrap(ctx, { kind: p.carry, aim: p.dir > 0 ? 0 : Math.PI, flash: 0, wait: 0 }, p.x, p.y + r, size, 1, color, t);
    ctx.globalAlpha = 1;
  } else drawGun(ctx, p, size);
  const max = game.maxHp(p);
  const share = p.hp / max;
  const w = r * 2.5;
  const y = p.y - r * 1.8;
  ctx.fillStyle = 'rgba(50,58,78,.85)';
  ctx.fillRect(p.x - w / 2, y, w, 8 * size);
  ctx.fillStyle = share > 0.5 ? STYLE.heal : share > 0.25 ? STYLE.gold : STYLE.danger;
  ctx.fillRect(p.x - w / 2, y, w * share, 8 * size);
  if (game.open && p.ready) neon(ctx, poly([p.x - 11 * size, y - 20 * size, p.x - 3 * size, y - 12 * size, p.x + 13 * size, y - 30 * size], false), STYLE.heal, 4 * size);
}

/** Alles aus „Welle“ über dem Level, von hinten nach vorn. */
export function drawWave(ctx: Ctx, game: Wave, t: number): void {
  const { size, reactor } = game;
  const k = fine(ctx, size);
  if (game.phase === 'lobby') warmUp(ctx, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawRifts(ctx, game, t);
  for (const b of game.built) drawTrap(ctx, b, b.x, b.y, size, b.hp / TRAPS[b.kind as TrapId].hp, PLAYER_STYLES[b.owner.style].color, t);
  if (reactor.hp > 0 || game.phase === 'lobby') drawReactor(ctx, reactor.x, reactor.y, size, reactor.hp / reactor.max, reactor.flash, t);
  else {
    ctx.save();
    ctx.translate(reactor.x, reactor.y);
    ctx.scale(size, size);
    plate(ctx, poly([-REACTOR.half, 0, -34, -18, -10, -26, 4, -12, 20, -30, 34, -18, REACTOR.half, 0]), -30, 0, STYLE.fire, STYLE.dark);
    flame(ctx, 0, -12, 46, -90, t);
    embers(ctx, t, 90, 200, STYLE.fire, 12);
    ctx.restore();
  }
  for (const h of game.hearts) {
    if (h.life < 3 && Math.sin(t * 18) > 0) continue;
    glow(ctx, h.x, h.y, 40 * size, STYLE.heal, 0.6);
    plate(ctx, chip(h.x - 14 * size, h.y - 14 * size, 28 * size, 28 * size, 6 * size), h.y - 14 * size, h.y + 14 * size, STYLE.heal, STYLE.dark);
    for (const [w, l] of [[4, 16], [16, 4]]) {
      ctx.fillStyle = STYLE.heal;
      ctx.fillRect(h.x - (w * size) / 2, h.y - (l * size) / 2, w * size, l * size);
    }
  }
  // Angekündigter Strahl: dünn und zuckend, damit man noch wegspringen kann.
  for (const f of game.foes) {
    if (f.act?.id !== 'beam') continue;
    const { end } = game.beamLine(f, f.act.aim);
    ctx.strokeStyle = fade('#ff2f5e', 0.45 + 0.4 * Math.sin(t * 40));
    ctx.lineWidth = 3 + 9 * Math.max(0, 1 - f.act.left / 1.15);
    ctx.stroke(poly([f.x, f.y, end.x, end.y], false));
  }
  for (const f of game.foes) drawFoe(ctx, f, game, t, k);
  for (const p of game.players) drawGuard(ctx, p, game, t);

  // Geschosse als einfache Striche: je Farbe zwei Pfade statt vieler einzelner.
  const trails = new Map<string, Path2D>();
  for (const s of game.shots) {
    if (s.kind === 'rocket') {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx) + Math.PI / 2);
      ctx.scale(size, size);
      flame(ctx, 0, 14, 11, 40, t);
      plate(ctx, poly([0, -22, 7, -9, 7, 14, -7, 14, -7, -9]), -22, 14, GUNS.launcher.color);
      ctx.restore();
      continue;
    }
    const color = s.owner ? (s.kind === 'pellet' ? GUNS.scatter.color : s.kind === 'tracer' ? TRAPS.turret.color : PLAYER_STYLES[s.owner.style].color) : STYLE.hot;
    let path = trails.get(color);
    if (!path) trails.set(color, (path = new Path2D()));
    const long = s.kind === 'bullet' ? 0.024 : 0.016;
    path.moveTo(s.x, s.y);
    path.lineTo(s.x - s.vx * long, s.y - s.vy * long);
  }
  for (const [color, path] of trails) {
    ctx.strokeStyle = fade(color, 0.35);
    ctx.lineWidth = 11 * size;
    ctx.stroke(path);
    ctx.strokeStyle = color;
    ctx.lineWidth = 5 * size;
    ctx.stroke(path);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * size;
    ctx.stroke(path);
  }
  for (const o of game.orbs) {
    glow(ctx, o.x, o.y, 30 * size, STYLE.danger, 1);
    ctx.fillStyle = '#ffe3d6';
    ctx.fillRect(o.x - 5 * size, o.y - 5 * size, 10 * size, 10 * size);
  }
  for (const r of game.rays) {
    ctx.globalAlpha = Math.min(1, r.life * 6);
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      if (r.wild) lightning(ctx, a.x, a.y, b.x, b.y, t, r.color, 13, r.width);
      else neon(ctx, poly([a.x, a.y, b.x, b.y], false), r.color, r.width * Math.min(1, r.life * 6));
      glow(ctx, b.x, b.y, 50 * size, r.color, 0.9);
    }
  }
  ctx.globalAlpha = 1;
}
