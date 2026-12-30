import { distance } from '../geometry';
import { BOT, PLAYER_STYLES, RADIUS } from './arena';
import { BLOWS, DROPS, SPRINT, type Bash, type Basher, type DropKind, type Mark } from './bash';
import { drawPlayer } from './draw';
import type { Platform } from './level';
import { say } from './screens';
import { chip, embers, fade, flame, glow, lamp, neon, ngon, plate, poly, ring, STYLE, TAU, type Ctx } from './style';
import { fine } from './wave-draw';

/** Farbe des Abgrunds; anders als Lava, damit man beides unterscheidet. */
export const ABYSS = '#b14dff';
const DEEP = '#ff2f7e';

/** Je mehr Schaden, desto heißer die Farbe. */
export const heatTone = (heat: number): string => (heat < 35 ? '#ffffff' : heat < 70 ? '#ffe27a' : heat < 110 ? '#ffb03c' : heat < 160 ? '#ff6a2a' : '#ff3b30');

// ---------- Vorgemaltes ----------
const art = new Map<string, ImageBitmap>();
/** Malt ein Bild um seine Mitte einmal und kopiert es danach nur noch. */
function stamp(ctx: Ctx, key: string, w: number, h: number, k: number, paint: (g: Ctx) => void, scale = 1): void {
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

/** Steg aus Licht zwischen zwei Haltern; `worn` zeigt Risse. */
function paintSteg(g: Ctx, w: number, worn: number): void {
  const color = worn > 1 ? STYLE.danger : worn ? STYLE.gold : STYLE.step;
  plate(g, chip(-w / 2, -2, w, 13, 5), -2, 11, fade(color, 0.8), STYLE.dark);
  neon(g, poly([-w / 2 + 3, 0, w / 2 - 3, 0], false), color, 4.5);
  for (const s of [-1, 1]) {
    plate(g, poly([s * (w / 2 - 2), -4, s * (w / 2 - 24), -4, s * (w / 2 - 16), 17, s * (w / 2 - 6), 13]), -4, 17, color);
    lamp(g, s * (w / 2 - 12), 4, 2.6, color);
  }
  for (let i = 0; i < worn * 3; i++) {
    const x = (((i * 0.382 + 0.2) % 1) - 0.5) * w * 0.75;
    g.strokeStyle = '#05070c';
    g.lineWidth = 3.5;
    g.stroke(poly([x, -4, x + 5, 2, x - 4, 6, x + 3, 12], false));
  }
}

const PAINT: Record<DropKind, (g: Ctx) => void> = {
  hammer(g) {
    const { color } = DROPS.hammer;
    plate(g, chip(-22, -22, 44, 44, 9), -22, 22, color, STYLE.dark);
    g.save();
    g.rotate(0.6);
    plate(g, chip(-3, -8, 6, 26, 1), -8, 18, STYLE.rim);
    plate(g, chip(-14, -17, 28, 13, 3), -17, -4, color);
    g.restore();
  },
  cool(g) {
    const { color } = DROPS.cool;
    plate(g, chip(-22, -22, 44, 44, 9), -22, 22, color, STYLE.dark);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      neon(g, poly([Math.cos(a) * -14, Math.sin(a) * -14, Math.cos(a) * 14, Math.sin(a) * 14], false), color, 2.6);
    }
  },
  bomb(g) {
    const { color } = DROPS.bomb;
    plate(g, ngon(0, 0, 21, 10), -21, 21, color, STYLE.dark);
    neon(g, ring(0, 0, 12), color, 2.4);
    plate(g, chip(-5, -28, 10, 9, 2), -28, -19, STYLE.rim);
  },
};

// ---------- Raum ----------
function drawAbyss(ctx: Ctx, game: Bash, t: number): void {
  const { box } = game.level;
  const y = game.abyss;
  const rising = game.surge > 0;
  const high = (rising ? 210 : 150) + 14 * Math.sin(t * 1.7);
  const bottom = box.y + box.h;
  // Der Nebel ist ein schmales Bild, das in die Breite gezogen wird.
  ctx.save();
  ctx.translate(box.x + box.w / 2, (y - high + bottom) / 2);
  ctx.scale(box.w / 8, (bottom - y + high) / 128);
  stamp(ctx, `haze${rising}`, 8, 128, 1, (g) => {
    const light = g.createLinearGradient(0, -64, 0, 64);
    light.addColorStop(0, fade(ABYSS, 0));
    light.addColorStop(0.55, fade(ABYSS, rising ? 0.42 : 0.3));
    light.addColorStop(1, fade(DEEP, rising ? 0.95 : 0.8));
    g.fillStyle = light;
    g.fillRect(-4, -64, 8, 128);
  });
  ctx.restore();
  const wave = new Path2D();
  const n = 26;
  for (let i = 0; i <= n; i++) wave.lineTo(box.x + (box.w * i) / n, y + Math.sin(i * 1.9 + t * 2.4) * 5 + Math.sin(i * 0.7 - t * 1.3) * 5);
  ctx.strokeStyle = fade(DEEP, 0.4);
  ctx.lineWidth = 14;
  ctx.stroke(wave);
  ctx.strokeStyle = rising && Math.sin(t * 9) > 0 ? '#ffffff' : '#ff9ad0';
  ctx.lineWidth = 3.5;
  ctx.stroke(wave);
  for (let i = 0; i < 14; i++) {
    const k = (t * (0.16 + (i % 4) * 0.05) + i * 0.37) % 1;
    glow(ctx, box.x + ((i * 0.618) % 1) * box.w + Math.sin(t + i) * 18, y + 10 - k * high * 1.15, 15 + (i % 4) * 8, i % 3 ? ABYSS : DEEP, Math.sin(k * Math.PI) * 0.75);
  }
}

/** Seiten und Decke sind Energie: Mit wenig Schaden prallt man ab, mit viel fliegt man hindurch. */
function drawWalls(ctx: Ctx, game: Bash, t: number): void {
  const { box } = game.level;
  const shape = poly([box.x + 3, game.abyss, box.x + 3, box.y + 3, box.x + box.w - 3, box.y + 3, box.x + box.w - 3, game.abyss], false);
  ctx.strokeStyle = fade(STYLE.edge, 0.12);
  ctx.lineWidth = 16;
  ctx.stroke(shape);
  ctx.strokeStyle = fade(STYLE.edge, 0.55);
  ctx.lineWidth = 2.5;
  ctx.stroke(shape);
  const run = ((t * 0.22) % 1) * (game.abyss - box.y);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  for (const x of [box.x + 3, box.x + box.w - 3]) ctx.stroke(poly([x, game.abyss - run, x, Math.max(box.y, game.abyss - run - 70)], false));
}

function drawSteg(ctx: Ctx, f: Platform, game: Bash, t: number, k: number): void {
  const { size } = game;
  const c = game.cracks.get(f);
  const w = Math.round(distance(f.a, f.b) / size);
  ctx.save();
  ctx.translate((f.a.x + f.b.x) / 2, (f.a.y + f.b.y) / 2);
  ctx.rotate(Math.atan2(f.b.y - f.a.y, f.b.x - f.a.x));
  if (c && c.gone > 0) {
    // Gebrochen: nur die Halter glimmen, kurz vor der Rückkehr flackert der Umriss.
    ctx.strokeStyle = fade(STYLE.step, c.gone < 1.5 && Math.sin(t * 22) > 0 ? 0.8 : 0.22);
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 12]);
    ctx.stroke(poly([(-w / 2) * size, 0, (w / 2) * size, 0], false));
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }
  const worn = c ? 3 - c.hp : 0;
  if (c && c.flash > 0) ctx.translate(Math.sin(t * 90) * 3, 2);
  stamp(ctx, `steg${w}|${worn}`, w + 24, 60, k, (g) => paintSteg(g, w, worn), size);
  if (worn < 2) {
    ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t * 3 + f.a.x);
    ctx.fillStyle = '#d5ecff';
    ctx.fillRect((-w / 2 + 6) * size, -1.5 * size, (w - 12) * size, 3 * size);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawTrace(ctx: Ctx, m: Mark, size: number): void {
  const k = m.age / m.life;
  const color = m.color < 0 ? '#ffffff' : PLAYER_STYLES[m.color].color;
  if (m.kind === 'ring') {
    const r = m.big * (0.25 + 0.75 * (1 - (1 - k) ** 3));
    const flat = m.ny < 0 ? 0.3 : 1;
    ctx.strokeStyle = fade(color, (1 - k) * 0.35);
    ctx.lineWidth = 22 * size * (1 - k);
    ctx.stroke(ring(m.x, m.y, r, 0, TAU, r * flat));
    ctx.strokeStyle = fade('#ffffff', 1 - k);
    ctx.lineWidth = 5 * size * (1 - k);
    ctx.stroke(ring(m.x, m.y, r, 0, TAU, r * flat));
    return;
  }
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(Math.atan2(m.ny, m.nx));
  if (m.kind === 'beam') {
    // Lichtstoß von der Austrittsstelle zurück in den Raum.
    const long = 620 * Math.min(1, k * 5 + 0.3);
    for (const [wide, tone, a] of [[150, color, 0.3], [84, color, 0.55], [30, '#ffffff', 0.9]] as const) {
      const w = wide * (1 - k) * Math.sqrt(size);
      ctx.fillStyle = fade(tone, a * (1 - k));
      ctx.fill(poly([-10, -w, long * (0.55 + a * 0.4), -w * 0.12, long * (0.55 + a * 0.4), w * 0.12, -10, w]));
    }
    glow(ctx, 0, 0, 260 * (1 - k), color, 1);
  } else {
    // Risse laufen von der Stelle des Aufpralls in den Raum.
    const reach = m.big * Math.min(1, m.age * 14);
    const web = new Path2D();
    for (let i = 0; i < 7; i++) {
      const a = ((i - 3) / 3.4) * 1.45;
      web.moveTo(0, 0);
      for (let j = 1; j <= 3; j++) {
        const b = a + Math.sin(i * 5.1 + j * 2.7) * 0.22;
        const d = (reach * j * (0.7 + 0.3 * Math.sin(i * 3.3))) / 3;
        web.lineTo(Math.cos(b) * d * 0.55, Math.sin(b) * d);
      }
    }
    const alpha = Math.min(1, (1 - k) * 1.6);
    ctx.strokeStyle = fade(color, alpha * 0.4);
    ctx.lineWidth = 9 * size;
    ctx.stroke(web);
    ctx.strokeStyle = fade('#ffffff', alpha);
    ctx.lineWidth = 2.5 * size;
    ctx.stroke(web);
    glow(ctx, 0, 0, reach * 0.8, color, alpha * 0.6);
  }
  ctx.restore();
}

// ---------- Figuren ----------
/** Energiefaust, mit Abrisshammer deutlich größer. Gezeichnet um die eigene Mitte, Blick nach rechts. */
function paintFist(g: Ctx, color: string, hammer: boolean): void {
  glow(g, 0, 0, hammer ? 44 : 30, hammer ? DROPS.hammer.color : color, 0.7);
  if (hammer) {
    plate(g, chip(-17, -15, 34, 30, 6), -15, 15, DROPS.hammer.color, STYLE.dark);
    for (const x of [-7, 1, 9]) neon(g, poly([x, -8, x, 8], false), DROPS.hammer.color, 2);
    return;
  }
  plate(g, poly([-11, -8, 3, -11, 12, -7, 13, 6, 4, 11, -11, 8]), -11, 11, color);
  neon(g, poly([6, -6, 8, 0, 6, 6], false), color, 2.2);
}

function drawFist(ctx: Ctx, p: Basher, game: Bash, t: number, k: number): void {
  const { size } = game;
  const { color } = PLAYER_STYLES[p.style];
  const hammer = p.hammer > 0;
  let [x, y, turn] = [15 + Math.sin(t * 3 + p.style) * 1.5, 7, -0.25];
  if (p.dash >= SPRINT) [x, y] = [21, 3];
  if (p.held > 0.05 && p.hooks > 0) [x, y, turn] = [-9, -4, -0.8];
  if (p.blow) {
    const { kind, age, dir } = p.blow;
    const spec = BLOWS[kind];
    const go = Math.min(1, (age / Math.min(spec.time, 0.16)) * 2.2);
    [x, y] = [spec.at.x * go * dir * p.dir, spec.at.y * go];
    turn = kind === 'up' ? -1.4 : kind === 'stomp' ? 1.5 : 0;
    // Wischer hinter der Faust: ein breiter und ein heller Strich genügen.
    const from = kind === 'up' ? [0.9, -1.5] : kind === 'stomp' ? [-2.2, 1.5] : kind === 'sweep' ? [2.2, 0.2] : [-1.1, 0.1];
    const r = Math.hypot(spec.at.x, spec.at.y) + 12;
    const arc = new Path2D();
    for (let i = 0; i <= 8; i++) {
      const a = from[0] + (from[1] - from[0]) * (i / 8);
      arc.lineTo(p.x + Math.cos(a) * r * dir * size, p.y + Math.sin(a) * r * size);
    }
    const alpha = 1 - Math.min(1, age / spec.time);
    ctx.strokeStyle = fade(hammer ? DROPS.hammer.color : color, 0.45 * alpha);
    ctx.lineWidth = 24 * size;
    ctx.stroke(arc);
    ctx.strokeStyle = fade('#ffffff', 0.9 * alpha);
    ctx.lineWidth = 5 * size;
    ctx.stroke(arc);
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.dir * size, size);
  const arm = poly([-4, -7, x * 0.45, (y - 4) / 2 + 2, x, y], false);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.stroke(arm);
  ctx.strokeStyle = '#2a3347';
  ctx.lineWidth = 5;
  ctx.stroke(arm);
  ctx.translate(x, y);
  ctx.rotate(turn);
  stamp(ctx, `fist${color}${hammer}`, 90, 90, k, (g) => paintFist(g, color, hammer), p.blow ? 1.25 : 1);
  ctx.restore();
}

function drawBasher(ctx: Ctx, p: Basher, game: Bash, t: number, k: number): void {
  const { size } = game;
  const { color } = PLAYER_STYLES[p.style];
  const r = RADIUS * size;
  if (p.trail.length > 1) {
    // Schweif des Flugs: heiß, wenn es gefährlich wird.
    const tone = p.heat > 90 ? STYLE.fire : color;
    for (const [wide, c, from] of [[30, fade(tone, 0.28), 0], [13, fade(tone, 0.75), 0.3], [4, '#ffffff', 0.6]] as const) {
      const path = new Path2D();
      for (let i = Math.floor(p.trail.length * from); i < p.trail.length; i++) path.lineTo(p.trail[i].x, p.trail[i].y);
      path.lineTo(p.x, p.y);
      ctx.strokeStyle = c;
      ctx.lineWidth = wide * size;
      ctx.stroke(path);
    }
  }
  if (p.rope) {
    const { x, y } = p.rope;
    neon(ctx, poly([p.x, p.y, x, y], false), color, 3 * size);
    const a = Math.atan2(y - p.y, x - p.x);
    for (const s of [-1, 0, 1]) neon(ctx, poly([x, y, x - Math.cos(a + s * 0.8) * 16 * size, y - Math.sin(a + s * 0.8) * 16 * size], false), color, 2.6 * size, false);
    glow(ctx, x, y, 34 * size, color, 0.9);
  }
  if (p.disc) {
    const y = p.disc.y + r + 5 * size;
    plate(ctx, poly([p.x - 44 * size, y, p.x + 44 * size, y, p.x + 28 * size, y + 11 * size, p.x - 28 * size, y + 11 * size]), y, y + 11 * size, color);
    for (const s of [-1, 1]) flame(ctx, p.x + s * 20 * size, y + 11 * size, 11 * size, 24 * size, t, color);
  }
  const ghost = p.power?.id === 'ghost';
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.14;
  if (p.heat > 60) {
    const beat = 0.8 + 0.2 * Math.sin(t * (p.heat > 120 ? 16 : 8));
    glow(ctx, p.x, p.y, r * 2.5, p.heat > 120 ? STYLE.danger : STYLE.fire, Math.min(0.75, p.heat / 220) * beat);
    if (p.heat > 100) {
      ctx.save();
      ctx.translate(p.x, p.y);
      embers(ctx, t + p.style, r * 2, r * 3, STYLE.hot, 6);
      ctx.restore();
    }
  }
  if (p.fly > 0 && p.freeze <= 0) {
    ctx.translate(p.x, p.y);
    ctx.rotate(p.spin);
    ctx.translate(-p.x, -p.y);
  } else if (p.freeze > 0 && p.fly > 0) ctx.translate(Math.sin(t * 130) * 3 * size, 0);
  drawPlayer(ctx, p, size, t);
  drawFist(ctx, p, game, t, k);
  if (p.flash > 0) glow(ctx, p.x, p.y, r * 2, '#ffffff', p.flash * 4);
  ctx.restore();
  if (ghost) return;
  if (p.shield > 0 && game.phase !== 'won') {
    ctx.strokeStyle = fade(color, p.shield < 0.6 && Math.sin(t * 30) > 0 ? 0.2 : 0.8);
    ctx.lineWidth = 3 * size;
    ctx.stroke(ring(p.x, p.y, r * 1.55 + Math.sin(t * 6) * 2));
  }
  if (p.dash >= SPRINT && p.ground) {
    ctx.strokeStyle = fade(color, 0.7);
    ctx.lineWidth = 3 * size;
    for (const y of [-14, 2, 16]) ctx.stroke(poly([p.x - p.dir * (30 + ((t * 300 + y * 7) % 24)) * size, p.y + y * size, p.x - p.dir * (62 + ((t * 300 + y * 7) % 24)) * size, p.y + y * size], false));
  }
  if (game.phase === 'play') say(ctx, `${Math.round(p.heat)}%`, p.x, p.y - r * 2.05, 23 + (p.flash > 0 ? 7 : 0), heatTone(p.heat));
}

/** Zeigt, woran der Haken gerade hängen bliebe, nur wenn man ihn brauchen könnte. */
function drawAim(ctx: Ctx, p: Basher, game: Bash, t: number): void {
  if (p.out || p.disc || p.token === BOT || p.hooks <= 0 || p.hookWait > 0 || p.fly > 0 || p.rope) return;
  if (p.held <= 0.04 && (p.ground || p.vy < 0 || !game.overAbyss(p))) return;
  const hold = game.grab(p);
  if (!hold) return;
  const { color } = PLAYER_STYLES[p.style];
  const { size } = game;
  ctx.strokeStyle = fade(color, 0.35);
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 10]);
  ctx.stroke(poly([p.x, p.y, hold.x, hold.y], false));
  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5 * size;
  for (let i = 0; i < 3; i++) ctx.stroke(ring(hold.x, hold.y, 20 * size, t * 5 + (i * TAU) / 3, t * 5 + (i * TAU) / 3 + 1.2));
}

/** Wand, Abgrund und Stege. Kommt vor der Lobby-Tafel, damit nichts den QR-Code verdeckt. */
export function drawArena(ctx: Ctx, game: Bash, t: number): void {
  const k = fine(ctx, game.size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const f of game.whole) if (f.helper) drawSteg(ctx, f, game, t, k);
  drawWalls(ctx, game, t);
  drawAbyss(ctx, game, t);
}

let warm = 0;
export function drawBash(ctx: Ctx, game: Bash, t: number): void {
  const { size } = game;
  const k = fine(ctx, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (game.phase === 'lobby') {
    // Beim Aufwärmen je Bild ein Bild vormalen, damit später nichts stockt.
    const jobs: (() => void)[] = [
      ...game.whole.filter((f) => f.helper).flatMap((f) => [1, 2].map((worn) => () => { const w = Math.round(distance(f.a, f.b) / size); stamp(ctx, `steg${w}|${worn}`, w + 24, 60, k, (g) => paintSteg(g, w, worn), 0); })),
      ...(Object.keys(PAINT) as DropKind[]).map((kind) => () => stamp(ctx, kind, 70, 70, k, PAINT[kind], 0)),
      ...PLAYER_STYLES.map(({ color }) => () => stamp(ctx, `fist${color}true`, 90, 90, k, (g) => paintFist(g, color, true), 0)),
    ];
    jobs[warm++ % jobs.length]();
  }
  for (const m of game.traces) if (m.kind !== 'ring') drawTrace(ctx, m, size);
  for (const d of game.drops) {
    const { color } = DROPS[d.kind];
    const hot = d.kind === 'bomb' && (d.by !== null || d.fuse < 3);
    if (d.kind !== 'bomb' && d.fuse < 3 && Math.sin(t * 18) > 0) continue;
    glow(ctx, d.x, d.y, (hot ? 74 + 20 * Math.sin(t * 24) : 52) * size, color, hot ? 1 : 0.55);
    if (!d.on && d.by === null) flame(ctx, d.x, d.y + 22 * size, 16 * size, 34 * size, t, '#5fb4ff');
    ctx.save();
    ctx.translate(d.x, d.y);
    if (d.by && !d.on) ctx.rotate(d.age * 14 * Math.sign(d.vx || 1));
    stamp(ctx, d.kind, 70, 70, k, PAINT[d.kind], size);
    if (hot) lamp(ctx, 0, 0, 6 * size, Math.sin(t * 40) > 0 ? '#ffffff' : color);
    ctx.restore();
  }
  for (const p of game.players) if (!p.out) drawBasher(ctx, p, game, t, k);
  for (const p of game.players) drawAim(ctx, p, game, t);
  for (const m of game.traces) if (m.kind === 'ring') drawTrace(ctx, m, size);
}
