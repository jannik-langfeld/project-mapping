import { PLAYER_STYLES, RADIUS, type Player } from './arena';
import { GRENADE_SPEED, lookDirection, WEAPONS, type Brawl, type Fighter } from './brawl';
import type { Climb } from './climb';
import type { Level, Zone } from './level';
import { text } from './text';
import { SHELLS, type Tank, type Tanks } from './tanks';

type Ctx = CanvasRenderingContext2D;

const trace = (ctx: Ctx, z: Zone): void => {
  ctx.beginPath();
  z.outline.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.closePath();
};

/** Zeichnet das Level in virtuellen Pixeln; der Aufrufer stellt die Skalierung ein. */
export function drawLevel(ctx: Ctx, level: Level, size: number, t: number, marks = false): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  level.field.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Feste Möbel bekommen rundum eine Kante, damit man sieht, dass dort nichts durchkommt.
  for (const s of level.solids) {
    if (s.field) continue;
    trace(ctx, { outline: s.outline, center: s.outline[0] });
    ctx.fillStyle = 'rgba(10,14,24,.45)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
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

export function drawScores(ctx: Ctx, game: Climb): void {
  const { stars } = game.level.rules;
  const gap = stars * 40 + 50;
  const x0 = -((game.players.length - 1) * gap) / 2;
  game.players.forEach((p, i) => {
    const { color } = PLAYER_STYLES[p.style];
    const x = x0 + i * gap;
    for (let k = 0; k < stars; k++) {
      ctx.beginPath();
      ctx.arc(x + (k - (stars - 1) / 2) * 40, 0, 13, 0, Math.PI * 2);
      ctx.fillStyle = k < p.score ? color : 'rgba(0,0,0,.6)';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  });
}

const TAU = Math.PI * 2;

function drawHeart(ctx: Ctx, x: number, y: number, r: number, color: string, full = true): void {
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.bezierCurveTo(x - r * 1.7, y - r * 0.1, x - r * 0.9, y - r * 1.3, x, y - r * 0.4);
  ctx.bezierCurveTo(x + r * 0.9, y - r * 1.3, x + r * 1.7, y - r * 0.1, x, y + r);
  ctx.fillStyle = full ? color : 'rgba(0,0,0,.6)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
}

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
  const long = p.weapon === 'bazooka' || p.weapon === 'laser' ? 1.9 : p.weapon === 'grenade' ? 1.1 : 1.5;
  const thick = p.weapon === 'bazooka' || p.weapon === 'confetti' ? 0.55 : 0.32;
  ctx.fillStyle = WEAPONS[p.weapon].color;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  if (p.weapon === 'grenade') ctx.arc(r * 0.95, 0, r * 0.34, 0, TAU);
  else ctx.rect(r * 0.25, (-thick * r) / 2, long * r - r * 0.25, thick * r);
  ctx.fill();
  ctx.stroke();
  if (p.weapon !== 'grenade') {
    ctx.beginPath();
    ctx.rect(r * 0.4, 0, r * 0.25, r * 0.45);
    ctx.fill();
    ctx.stroke();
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
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.hook.x, p.hook.y);
      ctx.strokeStyle = WEAPONS.hook.color;
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    const ghost = p.power?.id === 'ghost';
    ctx.globalAlpha = ghost ? 0.12 : p.shield > 0 && Math.sin(t * 25) > 0 ? 0.35 : 1;
    drawPlayer(ctx, p, size, t);
    ctx.globalAlpha = 1;
    if (ghost) continue;
    drawWeapon(ctx, p, size);
    const w = r * 2.2;
    const y = p.y - r * 1.75;
    ctx.fillStyle = 'rgba(0,0,0,.75)';
    ctx.fillRect(p.x - w / 2 - 3, y - 3, w + 6, 13);
    const health = p.hp / game.level.rules.health;
    ctx.fillStyle = health > 0.5 ? '#6cf07a' : health > 0.25 ? '#ffd23c' : '#ff4a3c';
    ctx.fillRect(p.x - w / 2, y, w * health, 7);
  }
}

export function drawBattle(ctx: Ctx, game: Brawl, t: number): void {
  const { size } = game;
  const r = RADIUS * size;
  for (const c of game.crates) {
    const h = 24 * size;
    if (!c.on) {
      ctx.beginPath();
      ctx.arc(c.x, c.y - h * 2.2, h * 1.5, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.beginPath();
      for (const s of [-1, 1]) {
        ctx.moveTo(c.x + s * h * 1.5, c.y - h * 2.2);
        ctx.lineTo(c.x + s * h * 0.6, c.y - h);
      }
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const color = c.item === 'heart' ? '#ff5f7a' : WEAPONS[c.item].color;
    ctx.fillStyle = '#6b4322';
    ctx.fillRect(c.x - h, c.y - h, h * 2, h * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.strokeRect(c.x - h, c.y - h, h * 2, h * 2);
    if (c.item === 'heart') drawHeart(ctx, c.x, c.y, h * 0.55, color);
    else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, h * (0.4 + 0.08 * Math.sin(t * 5)), 0, TAU);
      ctx.fill();
      text(ctx, WEAPONS[c.item].name, c.x, c.y - h - (c.on ? 20 : 78 * size), 24, color);
    }
  }
  for (const b of game.beams) {
    ctx.globalAlpha = Math.min(1, b.life * 5);
    ctx.beginPath();
    ctx.moveTo(b.a.x, b.a.y);
    ctx.lineTo(b.b.x, b.b.y);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const s of game.shots) {
    const { color } = PLAYER_STYLES[s.owner.style];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.kind === 'grenade' ? s.age * 12 : Math.atan2(s.vy, s.vx));
    ctx.beginPath();
    if (s.kind === 'grenade') {
      ctx.arc(0, 0, r * 0.38, 0, TAU);
      ctx.fillStyle = s.age > 1 && Math.sin(s.age * 50) > 0 ? '#fff' : WEAPONS.grenade.color;
    } else if (s.kind === 'rocket') {
      ctx.moveTo(-r * 0.7, -r * 0.25);
      ctx.lineTo(r * 0.4, -r * 0.25);
      ctx.lineTo(r * 0.8, 0);
      ctx.lineTo(r * 0.4, r * 0.25);
      ctx.lineTo(-r * 0.7, r * 0.25);
      ctx.fillStyle = WEAPONS.bazooka.color;
    } else {
      const l = s.kind === 'bullet' ? r * 1.1 : r * 0.35;
      ctx.rect(-l / 2, -r * 0.13, l, r * 0.26);
      ctx.fillStyle = s.kind === 'bullet' ? color : `hsl(${Math.round(s.vy * 7 + s.vx) % 360} 95% 65%)`;
    }
    ctx.fill();
    ctx.restore();
  }
}

export function drawLives(ctx: Ctx, game: Brawl | Tanks): void {
  const max = game.id === 'brawl' ? game.level.rules.lives : game.level.rules.tankLives;
  const gap = max * 52 + 74;
  const x0 = -((game.players.length - 1) * gap) / 2;
  game.players.forEach((p, i) => {
    for (let k = 0; k < max; k++) {
      drawHeart(ctx, x0 + i * gap + (k - (max - 1) / 2) * 52, 0, 17, PLAYER_STYLES[p.style].color, k < p.lives);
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
  ctx.strokeStyle = '#000';
  ctx.lineWidth = r * 0.1;
  // Rohr zuerst, der Turm verdeckt den Ansatz.
  ctx.save();
  ctx.translate(0, -r * 0.3);
  ctx.rotate(-slope);
  ctx.scale(p.dir, 1);
  ctx.rotate(-p.angle);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.rect(0, -r * 0.18, r * 1.6, r * 0.36);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -r * 0.15, r * 0.68, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-r * 1.3, -r * 0.2, r * 2.6, r * 0.7, r * 0.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3a4050';
  ctx.beginPath();
  ctx.roundRect(-r * 1.4, r * 0.35, r * 2.8, r * 0.65, r * 0.32);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#aab2c4';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * r * 0.52, r * 0.67, r * 0.17, 0, TAU);
    ctx.fill();
  }
  // Augen, damit es ein kleines Wesen bleibt.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.dir * r * 0.15 + side * r * 0.24, -r * 0.42, r * 0.19, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(p.dir * r * 0.22 + side * r * 0.24, -r * 0.42, r * 0.1, 0, TAU);
    ctx.fill();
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
    ctx.beginPath();
    ctx.arc(s.x, s.y, r * k, 0, TAU);
    ctx.fillStyle = SHELLS[s.id].color;
    ctx.fill();
    ctx.strokeStyle = PLAYER_STYLES[s.owner.style].color;
    ctx.lineWidth = 5;
    ctx.stroke();
  }
}

/** Wer dran ist, Restzeit und Wind, um den Ursprung herum. */
export function drawTurn(ctx: Ctx, game: Tanks): void {
  const { active } = game;
  if (game.phase !== 'play' || !active) return;
  const { name, color } = PLAYER_STYLES[active.style];
  text(ctx, `${name} ist dran  ${Math.max(0, Math.ceil(game.turnTime))}`, 0, -24, 40, color);
  if (!game.wind) return text(ctx, 'kein Wind', 0, 24, 28, '#a9d8ff');
  const strength = Math.abs(game.wind) / 36;
  text(ctx, `Wind ${game.wind > 0 ? '→' : '←'} ${strength}`, 0, 24, 30, '#a9d8ff');
}
