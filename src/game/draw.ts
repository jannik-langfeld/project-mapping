import type { Climb, Player } from './climb';
import { PLAYER_STYLES, RADIUS, STARS_TO_WIN } from './climb';
import type { Level, Zone } from './level';

type Ctx = CanvasRenderingContext2D;

const trace = (ctx: Ctx, z: Zone): void => {
  ctx.beginPath();
  z.outline.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.closePath();
};

/** Zeichnet das Level in virtuellen Pixeln; der Aufrufer stellt die Skalierung ein. */
export function drawLevel(ctx: Ctx, level: Level, size: number, t: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const z of level.lava) {
    trace(ctx, z);
    ctx.fillStyle = `rgba(255,50,0,${0.38 + 0.12 * Math.sin(t * 4)})`;
    ctx.fill();
    ctx.strokeStyle = '#ff5a1f';
    ctx.lineWidth = 5;
    ctx.stroke();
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
      ctx.strokeStyle = i % 2 ? '#ff8bf0' : '#8bb8ff';
      ctx.lineWidth = 9;
      ctx.stroke();
    }
    ctx.restore();
    trace(ctx, z);
    ctx.strokeStyle = on ? '#c9b3ff' : 'rgba(201,179,255,.4)';
    ctx.lineWidth = 4;
    ctx.stroke();
  });
  for (const p of level.platforms) {
    ctx.beginPath();
    ctx.moveTo(p.a.x, p.a.y);
    ctx.lineTo(p.b.x, p.b.y);
    if (p.helper) {
      ctx.strokeStyle = 'rgba(120,190,255,.35)';
      ctx.lineWidth = 18 * size;
      ctx.stroke();
      ctx.strokeStyle = '#a9d8ff';
      ctx.lineWidth = 5 * size;
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 5;
    }
    ctx.stroke();
  }
}

export function drawStar(ctx: Ctx, x: number, y: number, r: number, t: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 3) * 5);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.6);
  glow.addColorStop(0, 'rgba(255,220,90,.65)');
  glow.addColorStop(1, 'rgba(255,220,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-r * 2.6, -r * 2.6, r * 5.2, r * 5.2);
  ctx.rotate(Math.sin(t * 1.7) * 0.25);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const k = i % 2 ? r * 0.48 : r;
    ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffe14a';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

export function drawPlayer(ctx: Ctx, p: Player, size: number, t: number): void {
  const r = RADIUS * size;
  const { color } = PLAYER_STYLES[p.style];
  const running = p.ground && Math.abs(p.vx) > 30;
  const squash = p.ground ? 1 + (running ? Math.sin(t * 22) * 0.06 : Math.sin(t * 3 + p.style) * 0.03) : 1 + Math.min(0.2, Math.abs(p.vy) / 5000);
  const dizzy = p.stunned > 0;
  ctx.save();
  ctx.translate(p.x, p.y + r);
  ctx.scale(1 / squash, squash);
  ctx.translate(0, -r);
  // Füße
  ctx.fillStyle = color;
  const swing = running ? Math.sin(t * 22) * r * 0.35 : 0;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * r * 0.42 + side * swing, r * 0.88, r * 0.28, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * r * 0.55, -r * 0.78, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.lineWidth = r * 0.09;
  ctx.stroke();
  // Gesicht
  const look = p.dir * r * 0.2;
  const blink = (t * 0.37 + p.style * 0.3) % 1 < 0.03;
  for (const side of [-1, 1]) {
    const ex = look + side * r * 0.32;
    if (dizzy) {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      ctx.moveTo(ex - r * 0.15, -r * 0.3);
      ctx.lineTo(ex + r * 0.15, 0);
      ctx.moveTo(ex + r * 0.15, -r * 0.3);
      ctx.lineTo(ex - r * 0.15, 0);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(ex, -r * 0.15, r * 0.24, blink ? r * 0.03 : r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    if (blink) continue;
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(ex + p.dir * r * 0.08, -r * 0.13, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#111';
  ctx.lineWidth = r * 0.09;
  ctx.beginPath();
  if (!p.ground && !dizzy) ctx.arc(look, r * 0.35, r * 0.14, 0, Math.PI * 2);
  else ctx.arc(look, r * 0.2, r * 0.24, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.restore();
}

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }

export function drawParticles(ctx: Ctx, list: Particle[]): void {
  for (const p of list) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

export function text(ctx: Ctx, words: string, x: number, y: number, px: number, color = '#fff', align: CanvasTextAlign = 'center'): void {
  ctx.font = `800 ${px}px 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,.8)';
  ctx.lineWidth = px * 0.16;
  ctx.strokeText(words, x, y);
  ctx.fillStyle = color;
  ctx.fillText(words, x, y);
}

export function drawScores(ctx: Ctx, game: Climb): void {
  const gap = 250;
  const x0 = game.level.width / 2 - ((game.players.length - 1) * gap) / 2;
  game.players.forEach((p, i) => {
    const { color } = PLAYER_STYLES[p.style];
    const x = x0 + i * gap;
    for (let k = 0; k < STARS_TO_WIN; k++) {
      ctx.beginPath();
      ctx.arc(x + (k - (STARS_TO_WIN - 1) / 2) * 40, 40, 13, 0, Math.PI * 2);
      ctx.fillStyle = k < p.score ? color : 'rgba(0,0,0,.6)';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  });
}
