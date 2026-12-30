import { nameOf, PLAYER_STYLES, RADIUS, type Player } from './arena';
import { GRENADE_SPEED, lookDirection, WEAPONS, type Brawl, type Fighter } from './brawl';
import type { Climb } from './climb';
import type { Level, Zone } from './level';
import { text } from './text';
import { chip, fade, flame, glow, lamp, neon, ngon, plate, poly, ring, STYLE, TAU, type Ctx } from './style';
import { SHELLS, type Tank, type Tanks } from './tanks';

const outline = (z: Pick<Zone, 'outline'>): Path2D => poly(z.outline.flatMap((p) => [p.x, p.y]));
const trace = (ctx: Ctx, z: Zone): void => {
  ctx.beginPath();
  z.outline.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.closePath();
};

/** Fertig gemalte Teile des Levels je Zeichenfläche. */
const painted = new WeakMap<object, { level: Level; size: number; width: number; height: number; image: ImageBitmap }>();
function backdrop(ctx: Ctx, level: Level, size: number): ImageBitmap {
  const { width, height } = ctx.canvas;
  const old = painted.get(ctx.canvas);
  if (old && old.level === level && old.size === size && old.width === width && old.height === height) return old.image;
  old?.image.close();
  const c = new OffscreenCanvas(width, height);
  const g = c.getContext('2d')!;
  g.scale(width / level.width, height / level.height);
  paintLevel(g as unknown as Ctx, level, size);
  const image = c.transferToImageBitmap();
  painted.set(ctx.canvas, { level, size, width, height, image });
  return image;
}

/** Was sich während des Spiels nie bewegt: Rand, Kanten der Möbel, Bretter und Stufen. */
function paintLevel(ctx: Ctx, level: Level, size: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = fade(STYLE.edge, 0.3);
  ctx.lineWidth = 2;
  ctx.stroke(outline({ outline: level.field }));
  // Feste Möbel bekommen rundum eine Kante, damit man sieht, dass dort nichts durchkommt.
  for (const s of level.solids) {
    if (s.field) continue;
    const shape = outline(s);
    ctx.fillStyle = 'rgba(8,12,20,.5)';
    ctx.fill(shape);
    neon(ctx, shape, fade(STYLE.edge, 0.55), 2, false);
  }
  for (const p of level.platforms) {
    const edge = poly([p.a.x, p.a.y, p.b.x, p.b.y], false);
    if (!p.helper) {
      neon(ctx, edge, STYLE.edge, 4);
      continue;
    }
    // Stufen und Hilfslinien sind Energiestege zwischen zwei Haltern.
    ctx.globalAlpha = 0.75;
    neon(ctx, edge, STYLE.step, 4 * size);
    ctx.globalAlpha = 1;
    const angle = Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x);
    for (const [end, s] of [[p.a, 1], [p.b, -1]] as const) {
      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(angle);
      ctx.scale(s * size, size);
      plate(ctx, poly([0, -3, 13, -3, 9, 10, 0, 6]), -3, 10, STYLE.step);
      ctx.restore();
    }
  }
}

/** Zeichnet das Level in virtuellen Pixeln über die ganze Zeichenfläche; der Aufrufer stellt die Skalierung ein. */
export function drawLevel(ctx: Ctx, level: Level, size: number, t: number, marks = false): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.drawImage(backdrop(ctx, level, size), 0, 0, level.width, level.height);
  for (const z of level.lava) {
    const shape = outline(z);
    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = `rgba(150,22,0,${0.55 + 0.1 * Math.sin(t * 2)})`;
    ctx.fill(shape);
    const [x0, y0] = [Math.min(...z.outline.map((p) => p.x)), Math.min(...z.outline.map((p) => p.y))];
    const [w, h] = [2 * (z.center.x - x0), 2 * (z.center.y - y0)];
    // Glutblasen und Funken, die in der Fläche aufsteigen
    for (let i = 0; i < 16; i++) {
      const k = (t * (0.08 + (i % 4) * 0.03) + i * 0.37) % 1;
      glow(ctx, x0 + ((i * 0.618) % 1) * w + Math.sin(t + i) * 12, y0 + h * (1 - k), 30 + (i % 5) * 16, i % 3 ? STYLE.fire : STYLE.hot, Math.sin(k * Math.PI) * 0.8);
    }
    ctx.restore();
    neon(ctx, shape, STYLE.fire, 3.5);
  }
  level.portals.forEach((z, i) => {
    const on = level.portals.length > 1;
    ctx.save();
    trace(ctx, z);
    ctx.clip();
    for (let k = 0; k < 6; k++) {
      const f = (k / 6 + t * 0.25) % 1;
      ctx.globalAlpha = on ? 1 - f : 0.15;
      ctx.beginPath();
      ctx.arc(z.center.x, z.center.y, (1 - f) * 190, 0, Math.PI * 2);
      ctx.strokeStyle = i % 2 ? '#d65bff' : '#3f8cff';
      ctx.lineWidth = 7;
      ctx.stroke();
    }
    ctx.restore();
    neon(ctx, outline(z), on ? '#a98bff' : '#a98bff55', 3.5, on);
  });
  // Die Stufen atmen: ein heller Strich über dem gemalten Steg.
  ctx.strokeStyle = '#a5d6ff';
  ctx.lineWidth = 3 * size;
  for (const p of level.platforms) {
    if (!p.helper) continue;
    ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t * 3 + p.a.x);
    ctx.beginPath();
    ctx.moveTo(p.a.x, p.a.y);
    ctx.lineTo(p.b.x, p.b.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (marks) drawLost(ctx, level, size, t);
}

/** Lässt alles rot pulsieren, was keine Figur erreicht. */
function drawLost(ctx: Ctx, level: Level, size: number, t: number): void {
  const beat = 0.5 + 0.5 * Math.sin(t * 5);
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.65 * beat;
  ctx.strokeStyle = '#ff2b2b';
  ctx.lineWidth = 9 + 7 * beat;
  for (const p of level.lost.platforms) {
    ctx.beginPath();
    ctx.moveTo(p.a.x, p.a.y);
    ctx.lineTo(p.b.x, p.b.y);
    ctx.stroke();
  }
  ctx.lineWidth = 6;
  for (const e of level.elements) {
    if (!level.lost.elements.has(e.id)) continue;
    ctx.beginPath();
    ctx.arc(e.x + e.n.x * 28 * size, e.y + e.n.y * 28 * size, (44 + 8 * beat) * size, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Der Stern: ein Splitter, der von innen leuchtet, mit kreisendem Ring. */
export function drawStar(ctx: Ctx, x: number, y: number, r: number, t: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 3) * 5);
  const color = STYLE.gold;
  glow(ctx, 0, 0, r * 3, color, 0.7);
  for (let i = 0; i < 2; i++) neon(ctx, ring(0, 0, r * 1.45, t * 2 + i * Math.PI, t * 2 + i * Math.PI + 1.8, r * 0.5), color, r * 0.08, false);
  const turn = Math.sin(t * 1.3) * 0.2 - Math.PI / 2;
  const star = poly(Array.from({ length: 8 }, (_, i) => {
    const k = i % 2 ? r * 0.3 : i % 4 ? r * 0.85 : r * 1.3;
    return [Math.cos(turn + (i / 8) * TAU) * k, Math.sin(turn + (i / 8) * TAU) * k];
  }).flat());
  ctx.fillStyle = color;
  ctx.fill(star);
  neon(ctx, star, color, r * 0.1);
  glow(ctx, 0, 0, r * 0.7, '#ffffff', 1);
  ctx.restore();
}

/** Soldat im Kampfanzug: dunkle Panzerung, Kanten, Visier und Schal in der Spielerfarbe. */
export function drawPlayer(ctx: Ctx, p: Player, size: number, t: number): void {
  const { color } = PLAYER_STYLES[p.style];
  const speed = Math.abs(p.vx) / size;
  const running = p.ground !== null && speed > 30;
  const dizzy = p.stunned > 0;
  const lean = Math.max(-0.22, Math.min(0.22, (p.vx / size) * 0.00045)) * p.dir;
  // Schritte hängen am Weg, damit die Füße nicht rutschen.
  const step = (p.x / size) * 0.062 * p.dir;
  const breath = running || !p.ground ? 0 : Math.sin(t * 2.5 + p.style) * 0.6;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale((size * RADIUS) / 26, (size * RADIUS) / 26);
  ctx.scale(p.dir, 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Schal weht gegen die Bewegung.
  const wind = Math.min(1, speed / 400);
  const tail: number[] = [-3, -11];
  for (let i = 1; i <= 5; i++) tail.push(-3 - i * (3 + wind * 4), -11 + i * (4.5 - wind * 4.2) - Math.max(-14, Math.min(14, p.vy * 0.012)) * (i / 5) + Math.sin(t * 9 - i * 1.1) * (1 + wind * 2));
  neon(ctx, poly(tail, false), color, 3.6, false);
  const leg = (phase: number, front: boolean): void => {
    let foot = [front ? 6 : -6, 25];
    if (running) foot = [Math.sin(phase) * 15, 25 - Math.max(0, Math.cos(phase)) * 10];
    else if (!p.ground) foot = front ? [10, p.vy < 0 ? 14 : 21] : [-8, p.vy < 0 ? 24 : 18];
    const knee = [foot[0] * 0.45 + 5.5, (6 + foot[1]) / 2];
    const limb = poly([0, 6, ...knee, ...foot], false);
    ctx.strokeStyle = fade(color, front ? 1 : 0.55);
    ctx.lineWidth = 9.5;
    ctx.stroke(limb);
    ctx.strokeStyle = front ? '#2a3347' : '#151b28';
    ctx.lineWidth = 6.5;
    ctx.stroke(limb);
    ctx.strokeStyle = fade(color, front ? 1 : 0.55);
    ctx.lineWidth = 4;
    ctx.stroke(poly([foot[0] - 2, foot[1] - 0.5, foot[0] + 5, foot[1] - 0.5], false));
  };
  leg(step + Math.PI, false);
  leg(step, true);
  ctx.translate(0, 6);
  ctx.rotate(lean + (dizzy ? Math.sin(t * 14) * 0.2 : 0));
  ctx.translate(0, -6 + breath);
  // Rückenmodul, Rumpf, Schulter
  plate(ctx, chip(-14, -11, 8, 15, 2), -11, 4, fade(color, 0.6), STYLE.dark);
  plate(ctx, poly([-9, -13, 9, -13, 11, -5, 6, 8, -6, 8, -10, -4]), -13, 8, color);
  neon(ctx, poly([1, -8, 6, -8, 3, -1]), color, 1.4);
  // Helm mit Visier
  plate(ctx, poly([-9, -15, -11, -24, -6, -32, 3, -33, 10, -28, 11, -20, 7, -14]), -33, -14, color);
  const visor = poly([1, -27, 10.5, -26, 11.5, -20.5, 3, -21]);
  const blink = dizzy ? Math.sin(t * 40) > 0 : true;
  ctx.fillStyle = blink ? color : '#10141f';
  ctx.fill(visor);
  if (blink) {
    glow(ctx, 9, -23.5, 15, color, 0.7);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fill(poly([4, -26, 10, -25.4, 10.4, -23.6, 4.4, -24]));
  }
  ctx.restore();
}

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }

/** Funken: helle Striche in Flugrichtung, die ausglühen. */
export function drawParticles(ctx: Ctx, list: Particle[]): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (const p of list) {
    const streak = poly([p.x, p.y, p.x - p.vx * 0.045, p.y - p.vy * 0.045], false);
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.strokeStyle = fade(p.color.length === 4 ? '#ffffff' : p.color, 0.3);
    ctx.lineWidth = p.size;
    ctx.stroke(streak);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.size * 0.35;
    ctx.stroke(streak);
  }
  ctx.restore();
}

export function drawScores(ctx: Ctx, game: Climb): void {
  const { stars } = game.level.rules;
  const gap = stars * 40 + 50;
  const x0 = -((game.players.length - 1) * gap) / 2;
  game.players.forEach((p, i) => {
    const { color } = PLAYER_STYLES[p.style];
    const x = x0 + i * gap;
    for (let k = 0; k < stars; k++) {
      const cell = ngon(x + (k - (stars - 1) / 2) * 40, 0, 15, 6, Math.PI / 2);
      ctx.fillStyle = k < p.score ? color : 'rgba(0,0,0,.6)';
      ctx.fill(cell);
      neon(ctx, cell, k < p.score ? color : fade(color, 0.5), 2, k < p.score);
    }
  });
}

/** Ein Leben: schräge Energiezelle, verbraucht nur noch als Umriss. */
function drawCell(ctx: Ctx, x: number, y: number, color: string, full: boolean): void {
  const cell = poly([x - 13, y - 19, x + 21, y - 19, x + 13, y + 19, x - 21, y + 19]);
  ctx.fillStyle = full ? fade(color, 0.8) : 'rgba(0,0,0,.6)';
  ctx.fill(cell);
  neon(ctx, cell, full ? color : fade(color, 0.4), 2, full);
  if (!full) return;
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.fill(poly([x - 11, y - 15, x + 16, y - 15, x + 14.5, y - 8, x - 12.5, y - 8]));
}
const cross = (x: number, y: number, r: number): Path2D => {
  const a = r * 0.34;
  return poly([x - a, y - r, x + a, y - r, x + a, y - a, x + r, y - a, x + r, y + a, x + a, y + a, x + a, y + r, x - a, y + r, x - a, y + a, x - r, y + a, x - r, y - a, x - a, y - a]);
};

/** Waffe in der Hand, zeigt in Zielrichtung. */
function drawWeapon(ctx: Ctx, p: Fighter, size: number): void {
  const r = RADIUS * size;
  const aim = lookDirection(p);
  const angle = Math.atan2(aim.y, aim.x);
  const kick = p.cooldown > WEAPONS[p.weapon].cooldown * 0.7 ? -r * 0.25 : 0;
  ctx.save();
  ctx.translate(p.x, p.y + r * 0.25);
  ctx.rotate(angle);
  if (Math.abs(angle) > Math.PI / 2) ctx.scale(1, -1);
  ctx.translate(kick, 0);
  const { color } = WEAPONS[p.weapon];
  const own = PLAYER_STYLES[p.style].color;
  ctx.scale(r / 26, r / 26);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const arm = (x: number, y: number): void => {
    const limb = poly([-5, -8, x * 0.45, 5, x, y], false);
    for (const [c, w] of [[own, 8], ['#2a3347', 5.2]] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.stroke(limb);
    }
  };
  if (kick && p.weapon !== 'grenade') glow(ctx, 50, 0, 34, STYLE.hot, 1);
  if (p.weapon === 'grenade') {
    arm(20, 0);
    plate(ctx, ngon(25, 0, 9, 8), -9, 9, color, STYLE.dark);
    lamp(ctx, 25, 0, 3, color);
  } else if (p.weapon === 'bazooka') {
    plate(ctx, chip(-16, -9, 58, 15, 3), -9, 6);
    plate(ctx, poly([42, -11, 50, -14, 50, 11, 42, 8]), -14, 11, color, STYLE.dark);
    neon(ctx, poly([-6, -2, 34, -2], false), color, 2.2);
    arm(16, 8);
  } else if (p.weapon === 'laser') {
    plate(ctx, poly([2, -6, 28, -6, 34, -2, 34, 4, 2, 6]), -6, 6);
    for (const y of [-4, 3]) neon(ctx, poly([30, y, 52, y], false), color, 1.8);
    lamp(ctx, 18, 0, 3.4, color, 0.7);
    arm(14, 5);
  } else if (p.weapon === 'confetti') {
    plate(ctx, chip(2, -6, 24, 12, 3), -6, 6);
    plate(ctx, poly([26, -5, 46, -13, 46, 13, 26, 5]), -13, 13, color, STYLE.dark);
    for (const y of [-6, 0, 6]) neon(ctx, poly([30, y * 0.5, 43, y], false), color, 1.5);
    arm(14, 5);
  } else if (p.weapon === 'hook') {
    plate(ctx, chip(2, -6, 30, 12, 3), -6, 6);
    neon(ctx, ring(14, 0, 4), color, 1.6);
    if (!p.hook) neon(ctx, poly([42, -9, 50, 0, 42, 9, 46, 0, 32, 0], false), color, 2.4);
    arm(12, 5);
  } else {
    plate(ctx, poly([-6, -5, 30, -6, 30, 3, 12, 4, 9, 12, 3, 12, 4, 4, -6, 6]), -6, 12);
    plate(ctx, chip(30, -4, 16, 5, 1), -4, 1, STYLE.rim, STYLE.dark);
    neon(ctx, poly([6, -1.5, 24, -1.5], false), own, 2);
    arm(18, 5);
  }
  ctx.restore();
  // Ziellinie: bei Granaten als Wurfbogen, sonst gerade.
  const v = GRENADE_SPEED * Math.sqrt(size);
  ctx.fillStyle = PLAYER_STYLES[p.style].color;
  for (let i = 1; i <= 8; i++) {
    const s = i * 0.055;
    const x = p.weapon === 'grenade' ? p.x + aim.x * v * s : p.x + aim.x * (r + i * 32);
    const y = p.weapon === 'grenade' ? p.y + aim.y * v * s + 750 * s * s : p.y + aim.y * (r + i * 32);
    ctx.globalAlpha = 0.8 - i / 11;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawFighters(ctx: Ctx, game: Brawl, t: number): void {
  const { size } = game;
  const r = RADIUS * size;
  for (const p of game.players) {
    if (p.out) continue;
    if (p.hook) {
      neon(ctx, poly([p.x, p.y, p.hook.x, p.hook.y], false), WEAPONS.hook.color, 2.5);
    }
    const ghost = p.power?.id === 'ghost';
    ctx.globalAlpha = ghost ? 0.12 : p.shield > 0 && Math.sin(t * 25) > 0 ? 0.35 : 1;
    drawPlayer(ctx, p, size, t);
    ctx.globalAlpha = 1;
    if (ghost) continue;
    drawWeapon(ctx, p, size);
    // Energie als zehn schräge Segmente über dem Helm
    const health = p.hp / game.level.rules.health;
    const w = r * 0.24;
    const y = p.y - r * 1.8;
    const tone = health > 0.5 ? STYLE.heal : health > 0.25 ? STYLE.gold : STYLE.danger;
    for (let i = 0; i < 10; i++) {
      const x = p.x + (i - 5) * w * 1.1;
      ctx.fillStyle = i < Math.ceil(health * 10) ? tone : 'rgba(60,70,90,.7)';
      ctx.fill(poly([x + 2, y, x + w + 2, y, x + w - 1, y + 8, x - 1, y + 8]));
    }
  }
}

export function drawBattle(ctx: Ctx, game: Brawl, t: number): void {
  const { size } = game;
  const r = RADIUS * size;
  for (const c of game.crates) {
    const h = 24 * size;
    const color = c.item === 'heart' ? STYLE.heal : WEAPONS[c.item].color;
    if (!c.on) for (const s of [-1, 1]) flame(ctx, c.x + s * h * 0.7, c.y + h, h * 0.45, h * 1.3, t, '#5fb4ff');
    glow(ctx, c.x, c.y, h * 2.6, color, 0.4);
    plate(ctx, chip(c.x - h, c.y - h, h * 2, h * 2, h * 0.3), c.y - h, c.y + h, STYLE.rim);
    for (const s of [-1, 1]) neon(ctx, poly([c.x + s * h * 0.95, c.y - h * 0.55, c.x + s * h * 0.95, c.y + h * 0.55], false), color, 2.5 * size);
    if (c.item === 'heart') neon(ctx, cross(c.x, c.y, h * 0.5), color, 2.5 * size);
    else {
      lamp(ctx, c.x, c.y, h * (0.24 + 0.04 * Math.sin(t * 5)), color);
      neon(ctx, ngon(c.x, c.y, h * 0.55, 6, t), color, 2 * size);
      text(ctx, WEAPONS[c.item].name, c.x, c.y - h - 20, 24, color);
    }
  }
  for (const b of game.beams) {
    ctx.globalAlpha = Math.min(1, b.life * 5);
    neon(ctx, poly([b.a.x, b.a.y, b.b.x, b.b.y], false), b.color, 6);
    glow(ctx, b.b.x, b.b.y, 60, b.color, 0.9);
  }
  ctx.globalAlpha = 1;
  for (const s of game.shots) {
    const { color } = PLAYER_STYLES[s.owner.style];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.kind === 'grenade' ? s.age * 12 : Math.atan2(s.vy, s.vx));
    ctx.lineCap = 'round';
    if (s.kind === 'grenade') {
      plate(ctx, ngon(0, 0, r * 0.38, 8), -r * 0.38, r * 0.38, WEAPONS.grenade.color, STYLE.dark);
      lamp(ctx, 0, 0, r * 0.13, s.age > 1 ? STYLE.danger : WEAPONS.grenade.color, Math.sin(s.age * (s.age > 1 ? 50 : 14)) > 0 ? 1 : 0.2);
    } else if (s.kind === 'rocket') {
      ctx.save();
      ctx.rotate(Math.PI / 2);
      flame(ctx, 0, r * 0.7, r * 0.4, r * 1.5, t);
      ctx.restore();
      plate(ctx, poly([-r * 0.7, -r * 0.25, r * 0.35, -r * 0.22, r * 0.85, 0, r * 0.35, r * 0.22, -r * 0.7, r * 0.25]), -r * 0.25, r * 0.25);
      neon(ctx, poly([r * 0.1, -r * 0.2, r * 0.1, r * 0.2], false), WEAPONS.bazooka.color, 2.5);
    } else if (s.kind === 'bullet') {
      neon(ctx, poly([-r * 0.9, 0, r * 0.4, 0], false), color, r * 0.16);
    } else {
      ctx.fillStyle = `hsl(${Math.abs(Math.round(s.vy * 7 + s.vx)) % 60} 100% 62%)`;
      ctx.fill(poly([-r * 0.3, 0, 0, -r * 0.13, r * 0.3, 0, 0, r * 0.13]));
    }
    ctx.restore();
  }
}

export function drawLives(ctx: Ctx, game: Brawl | Tanks): void {
  const max = game.id === 'brawl' ? game.level.rules.lives : game.level.rules.tankLives;
  const gap = max * 52 + 74;
  const x0 = -((game.players.length - 1) * gap) / 2;
  game.players.forEach((p, i) => {
    for (let k = 0; k < max; k++) {
      drawCell(ctx, x0 + i * gap + (k - (max - 1) / 2) * 52, 0, PLAYER_STYLES[p.style].color, k < p.lives);
    }
  });
}

function drawTank(ctx: Ctx, p: Tank, size: number): void {
  const r = RADIUS * size;
  const { color } = PLAYER_STYLES[p.style];
  const slope = p.ground ? Math.atan2(p.ground.b.y - p.ground.a.y, p.ground.b.x - p.ground.a.x) : 0;
  ctx.save();
  ctx.translate(p.x, p.y + r);
  ctx.rotate(slope);
  ctx.translate(0, -r);
  ctx.scale(r / 26, r / 26);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Rohr zuerst, der Turm verdeckt den Ansatz.
  ctx.save();
  ctx.translate(0, -10);
  ctx.rotate(-slope);
  ctx.scale(p.dir, 1);
  ctx.rotate(-p.angle);
  plate(ctx, chip(4, -4, 38, 8, 1), -4, 4);
  plate(ctx, chip(38, -6.5, 11, 13, 2), -6.5, 6.5, color, STYLE.dark);
  neon(ctx, poly([14, 0, 32, 0], false), color, 1.6);
  ctx.restore();
  ctx.scale(p.dir, 1);
  plate(ctx, poly([-19, -5, -15, -17, 6, -20, 17, -12, 20, -5]), -20, -5, color);
  ctx.strokeStyle = STYLE.rim;
  ctx.lineWidth = 1.5;
  ctx.stroke(poly([-13, -17, -18, -34], false));
  lamp(ctx, 10, -12, 2.6, color);
  plate(ctx, poly([-35, -1, -28, -7, 27, -7, 37, 3, 31, 11, -31, 11]), -7, 11, color);
  neon(ctx, poly([-26, 0, 22, 0], false), color, 2.4);
  plate(ctx, poly([-36, 14, -30, 8, 30, 8, 37, 14, 28, 26, -28, 26]), 8, 26, STYLE.rim, STYLE.dark);
  const turn = (p.x / size) * 0.12 * p.dir;
  for (let i = -2; i <= 2; i++) {
    ctx.strokeStyle = STYLE.rim;
    ctx.lineWidth = 2;
    ctx.stroke(ring(i * 12, 17.5, 5.5));
    ctx.stroke(poly([i * 12 - Math.cos(turn) * 5, 17.5 - Math.sin(turn) * 5, i * 12 + Math.cos(turn) * 5, 17.5 + Math.sin(turn) * 5], false));
  }
  ctx.restore();
}

export function drawTanks(ctx: Ctx, game: Tanks, t: number): void {
  const { size, active, level } = game;
  const r = RADIUS * size;
  const mine = game.phase === 'play' && active && !active.out ? active : null;
  if (mine) {
    ctx.fillStyle = PLAYER_STYLES[mine.style].color;
    ctx.globalAlpha = 0.4;
    mine.lastTrail.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, TAU);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  for (const p of game.players) {
    if (p.out) continue;
    drawTank(ctx, p, size);
    const canAim = game.phase === 'lobby' || p === mine;
    if (canAim && !game.shells.some((s) => s.owner === p)) {
      ctx.fillStyle = PLAYER_STYLES[p.style].color;
      for (let i = 1; i <= 6; i++) {
        const d = r * (1.9 + i * 0.7);
        ctx.globalAlpha = 0.9 - i * 0.12;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(p.angle) * p.dir * d, p.y - r * 0.3 - Math.sin(p.angle) * d, 5, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (p.charge !== null || (p === mine && p.lastPower > 0)) {
      const w = 190;
      const y = p.y + r * 1.5;
      const x = Math.min(level.width - w - 10, Math.max(10, p.x - w / 2));
      const top = y + 24 > level.height ? p.y - r * 3.4 : y;
      ctx.fillStyle = 'rgba(0,0,0,.8)';
      ctx.fillRect(x - 4, top - 4, w + 8, 26);
      const power = p.charge ?? 0;
      ctx.fillStyle = `hsl(${110 - power * 110} 95% 58%)`;
      ctx.fillRect(x, top, w * power, 18);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, top, w, 18);
      // Strich beim letzten Schuss, um sich heranzutasten.
      ctx.fillStyle = '#fff';
      if (p.lastPower > 0) ctx.fillRect(x + w * p.lastPower - 2, top - 7, 4, 32);
    }
    if (p === mine) {
      const y = p.y - r * 2.6 - Math.abs(Math.sin(t * 4)) * 14;
      ctx.beginPath();
      ctx.moveTo(p.x - 18, y - 20);
      ctx.lineTo(p.x + 18, y - 20);
      ctx.lineTo(p.x, y + 4);
      ctx.closePath();
      ctx.fillStyle = PLAYER_STYLES[p.style].color;
      ctx.fill();
      if (p.shell !== 'normal') text(ctx, SHELLS[p.shell].name, p.x, y - 42, 26, SHELLS[p.shell].color);
    }
  }
  for (const s of game.shells) {
    const k = s.id === 'big' ? 0.75 : s.id === 'triple' ? 0.34 : 0.45;
    glow(ctx, s.x, s.y, r * k * 3, SHELLS[s.id].color, 0.7);
    plate(ctx, ngon(s.x, s.y, r * k, 8), s.y - r * k, s.y + r * k, PLAYER_STYLES[s.owner.style].color, STYLE.dark);
    lamp(ctx, s.x, s.y, r * k * 0.4, SHELLS[s.id].color);
  }
}

/** Wer dran ist, Restzeit und Wind, um den Ursprung herum. */
export function drawTurn(ctx: Ctx, game: Tanks): void {
  const { active } = game;
  if (game.phase !== 'play' || !active) return;
  const { color } = PLAYER_STYLES[active.style];
  text(ctx, `${nameOf(active)} ist dran  ${Math.max(0, Math.ceil(game.turnTime))}`, 0, -24, 40, color);
  if (!game.wind) return text(ctx, 'kein Wind', 0, 24, 28, '#a9d8ff');
  const strength = Math.abs(game.wind) / 36;
  text(ctx, `Wind ${game.wind > 0 ? '→' : '←'} ${strength}`, 0, 24, 30, '#a9d8ff');
}
