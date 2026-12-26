import { FAN_REACH, GRAVITY_REACH, HOLE_REACH, POWERS, type Bolt, type Machine } from './machines';
import { FIGURE_RADIUS, LIFT_WIDTH } from './level';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

const disc = (ctx: Ctx, x: number, y: number, r: number, fill: string): void => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
};
const box = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, line = ''): void => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!line) return;
  ctx.strokeStyle = line;
  ctx.lineWidth = 4;
  ctx.stroke();
};
const path = (ctx: Ctx, points: number[], color: string, width: number, close = false): void => {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  if (close) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
};
const sign = (ctx: Ctx, words: string, y: number, px: number, color: string): void => {
  ctx.font = `700 ${px}px 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(words, 0, y);
};
/** Schwebendes Angebot über einem Sockel; ohne Vorrat bleibt nur der blasse Sockel. */
const pedestal = (ctx: Ctx, t: number, color: string, icon: string, ready: boolean): void => {
  box(ctx, -26, -14, 52, 14, 4, '#1c2230', color);
  if (!ready) return;
  const y = -52 + Math.sin(t * 2.5) * 4;
  ctx.globalAlpha *= 0.25;
  disc(ctx, 0, y, 32, color);
  ctx.globalAlpha *= 4;
  disc(ctx, 0, y, 23, '#10141d');
  path(ctx, Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * TAU) * 23, y + Math.sin((i / 24) * TAU) * 23]).flat(), color, 4, true);
  sign(ctx, icon, y + 1, 26, color);
};

/** Zeichnet ein Element. Der Ursprung liegt auf der Kante, oben zeigt von ihr weg. */
export function drawMachine(ctx: Ctx, m: Machine, size: number, t: number): void {
  const flying = m.type === 'heli' || m.type === 'drone' || m.type === 'spider';
  if (m.gone > 0) return;
  ctx.save();
  if (m.type === 'spider') path(ctx, [m.home.x, m.home.y, m.x, m.y], 'rgba(255,255,255,.5)', 2.5);
  ctx.translate(m.x, m.y);
  ctx.scale(size, size);
  if (!flying) ctx.rotate(Math.atan2(m.n.x, -m.n.y));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (m.flash > 0) ctx.filter = 'brightness(1.9)';
  switch (m.type) {
    case 'trampoline': {
      const dip = m.flash > 0 ? 8 : 0;
      path(ctx, [-40, 0, -32, -18, 32, -18, 40, 0], '#8fa0bd', 6);
      path(ctx, [-44, -20, -20, -20 + dip, 20, -20 + dip, 44, -20], '#ff5fb0', 9);
      break;
    }
    case 'lift':
      box(ctx, -LIFT_WIDTH / 2, 0, LIFT_WIDTH, 15, 6, '#1f3a4d', '#7fd4ff');
      path(ctx, [-12, 34, 0, 24, 12, 34], '#7fd4ff', 5);
      break;
    case 'crumble':
      if (!m.on) ctx.globalAlpha = 0.15;
      else if (m.aim > 0) ctx.translate(Math.sin(t * 70) * 3, 0);
      box(ctx, -LIFT_WIDTH / 2, 0, LIFT_WIDTH, 15, 3, '#4a3626', '#d9a066');
      path(ctx, [-30, 0, -22, 8, -28, 15], '#d9a066', 3);
      path(ctx, [14, 0, 24, 7, 18, 15], '#d9a066', 3);
      break;
    case 'conveyor':
      box(ctx, -110, -9, 220, 13, 6, '#262c38', '#ffb347');
      for (let i = 0; i < 7; i++) {
        const x = -96 + ((i * 30 + (((t * 90 * m.dir) % 30) + 30)) % 210);
        path(ctx, [x - 5 * m.dir, -14, x + 5 * m.dir, -19, x - 5 * m.dir, -24], '#ffb347', 4);
      }
      break;
    case 'fan':
      box(ctx, -44, -12, 88, 14, 5, '#20303a', '#9fe8ff');
      for (let i = 0; i < 6; i++) {
        const k = (t * 0.9 + i / 6) % 1;
        ctx.globalAlpha = (1 - k) * 0.55;
        const x = -36 + ((i * 29) % 73);
        path(ctx, [x, -20 - k * FAN_REACH * 0.85, x + 5, -44 - k * FAN_REACH * 0.85], '#c9f4ff', 5);
      }
      break;
    case 'cannon':
      ctx.save();
      ctx.translate(0, -26);
      ctx.rotate(m.dir * 0.74);
      box(ctx, -19, -58, 38, 66, 10, '#39415a', '#ffd23c');
      ctx.restore();
      disc(ctx, 0, -14, 18, '#222838');
      disc(ctx, 0, -14, 8, '#ffd23c');
      break;
    case 'bumper':
      disc(ctx, 0, 0, 34 + m.flash * 30, '#ff3d7f');
      disc(ctx, 0, 0, 24, '#fff');
      disc(ctx, 0, 0, 16, '#ff3d7f');
      break;
    case 'heal':
      ctx.globalAlpha = m.on ? 0.16 + 0.06 * Math.sin(t * 4) : 0.05;
      ctx.beginPath();
      ctx.arc(0, 0, 66, Math.PI, 0);
      ctx.fillStyle = '#5cf08c';
      ctx.fill();
      ctx.globalAlpha = m.on ? 1 : 0.35;
      box(ctx, -30, -10, 60, 10, 4, '#143322', '#5cf08c');
      path(ctx, [0, -58, 0, -30], '#5cf08c', 10);
      path(ctx, [-14, -44, 14, -44], '#5cf08c', 10);
      if (m.on) box(ctx, -28, -8, 56 * m.reach, 6, 3, '#5cf08c');
      break;
    case 'arsenal':
      pedestal(ctx, t, '#ff7a3c', '✦', m.wait <= 0);
      break;
    case 'shield':
      pedestal(ctx, t, '#6fb7ff', '⛨', m.wait <= 0);
      break;
    case 'powers':
      pedestal(ctx, t, POWERS[m.power].color, POWERS[m.power].icon, m.wait <= 0);
      break;
    case 'start':
      path(ctx, [0, 0, 0, -58], '#e8eaf0', 5);
      ctx.beginPath();
      ctx.moveTo(2, -58);
      ctx.lineTo(36, -46);
      ctx.lineTo(2, -34);
      ctx.fillStyle = '#5cf08c';
      ctx.fill();
      break;
    case 'turret': {
      box(ctx, -24, -12, 48, 12, 4, '#2b303c', '#ff5a5a');
      path(ctx, [0, -12, 0, -26], '#8d97ab', 9);
      ctx.save();
      ctx.translate(0, -30);
      ctx.rotate(m.aim - Math.atan2(m.n.x, -m.n.y));
      box(ctx, 0, -7, 36, 14, 4, '#ff5a5a');
      ctx.restore();
      disc(ctx, 0, -30, 18, '#3a4152');
      disc(ctx, 0, -30, 8, '#ff5a5a');
      break;
    }
    case 'heli': {
      ctx.scale(m.dir, 1);
      ctx.rotate(0.08);
      path(ctx, [-26, -4, -66, -14], '#7d9a5a', 9);
      path(ctx, [-66, -26, -66, -2], '#c8e6a0', 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 24, 0, 0, TAU);
      ctx.fillStyle = '#5f7d40';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(18, -4, 17, 13, 0, 0, TAU);
      ctx.fillStyle = '#bfefff';
      ctx.fill();
      path(ctx, [0, -24, 0, -34], '#c8e6a0', 5);
      const w = Math.cos(t * 40) * 58;
      path(ctx, [-w, -35, w, -35], '#e9ffd0', 5);
      path(ctx, [-20, 34, 26, 34], '#c8e6a0', 4);
      break;
    }
    case 'drone': {
      path(ctx, [-24, -10, 24, -10], '#9aa6bd', 5);
      const w = Math.cos(t * 50) * 13;
      for (const x of [-24, 24]) path(ctx, [x - w, -16, x + w, -16], '#e8eaf0', 4);
      disc(ctx, 0, 0, 16, '#39415a');
      disc(ctx, 0, 1, 7, Math.sin(t * 8) > 0 ? '#ff4040' : '#7a1f1f');
      break;
    }
    case 'robot':
      box(ctx, -22, -46, 44, 34, 8, '#4a5568', '#ffb347');
      disc(ctx, 8 * m.dir, -30, 7, '#ff4040');
      for (const x of [-13, 13]) disc(ctx, x, -7, 8, '#ffb347');
      path(ctx, [0, -46, 0, -58], '#ffb347', 4);
      break;
    case 'spider':
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const y = -14 + i * 9;
        const w = Math.sin(t * 6 + i) * 3;
        path(ctx, [s * 12, 18 + y * 0.4, s * 30, 6 + y + w, s * 36, 26 + y + w], '#b48cff', 4);
      }
      disc(ctx, 0, 20, 20, '#4b2f73');
      disc(ctx, -7, 24, 5, '#ff4040');
      disc(ctx, 7, 24, 5, '#ff4040');
      break;
    case 'spikes':
      for (let i = 0; i < 5; i++) {
        const x = -44 + i * 22;
        ctx.beginPath();
        ctx.moveTo(x - 11, 0);
        ctx.lineTo(x, -28);
        ctx.lineTo(x + 11, 0);
        ctx.fillStyle = i % 2 ? '#dfe5f0' : '#ff6b6b';
        ctx.fill();
      }
      break;
    case 'saw':
      ctx.rotate(t * 9);
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const r = i % 2 ? 26 : 35;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#d5dbe6';
      ctx.fill();
      disc(ctx, 0, 0, 9, '#ff4a4a');
      break;
    case 'shock':
      box(ctx, -95, -5, 190, 8, 4, '#23304a', m.on ? '#7fe9ff' : '#41618f');
      if (m.on) {
        const pts: number[] = [];
        for (let i = 0; i <= 16; i++) pts.push(-90 + i * 11.25, -12 - Math.abs(Math.sin(i * 12.9 + Math.floor(t * 22) * 7.3)) * 22);
        path(ctx, pts, '#d9fbff', 4);
      }
      break;
    case 'laser':
      box(ctx, -16, -12, 32, 14, 4, '#3a1626', '#ff4ad8');
      if (m.on && m.reach > 0) {
        const far = -m.reach / size;
        path(ctx, [0, -12, 0, far], 'rgba(255,74,216,.35)', 16);
        path(ctx, [0, -12, 0, far], '#ffd0f5', 5);
      }
      break;
    case 'geyser':
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 9, 0, 0, TAU);
      ctx.fillStyle = '#5fc8ff';
      ctx.fill();
      for (let i = 0; i < (m.on ? 14 : 3); i++) {
        const k = (t * (m.on ? 1.8 : 0.7) + i * 0.13) % 1;
        ctx.globalAlpha = (1 - k) * 0.8;
        disc(ctx, Math.sin(i * 7.1) * 24 * (0.4 + k), -k * (m.on ? 290 : 30), m.on ? 13 : 5, '#c9f0ff');
      }
      break;
    case 'mine':
      ctx.beginPath();
      ctx.arc(0, 0, 18, Math.PI, 0);
      ctx.fillStyle = '#3a4152';
      ctx.fill();
      disc(ctx, 0, -16, 6, Math.sin(t * 5) > 0.3 ? '#ff3030' : '#601818');
      break;
    case 'barrel':
      box(ctx, -22, -58, 44, 58, 8, '#c23b22', '#ff9a5c');
      path(ctx, [-22, -40, 22, -40], '#ff9a5c', 4);
      path(ctx, [-22, -18, 22, -18], '#ff9a5c', 4);
      sign(ctx, '!', -29, 22, '#ffe9a0');
      break;
    case 'gravity':
      ctx.globalAlpha = 0.14;
      disc(ctx, 0, 0, GRAVITY_REACH, '#8dffcf');
      for (let i = 0; i < 10; i++) {
        const k = (t * 0.4 + i / 10) % 1;
        const x = Math.sin(i * 5.3) * GRAVITY_REACH * 0.75;
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8;
        path(ctx, [x - 8, 100 - k * 200, x, 90 - k * 200, x + 8, 100 - k * 200], '#8dffcf', 4);
      }
      break;
    case 'hole':
      for (let i = 0; i < 4; i++) {
        const k = 1 - ((t * 0.5 + i / 4) % 1);
        ctx.globalAlpha = 0.6 * (1 - k);
        ctx.beginPath();
        ctx.arc(0, 0, 30 + k * HOLE_REACH * 0.8, t * 2 + i, t * 2 + i + 4);
        ctx.strokeStyle = '#a57bff';
        ctx.lineWidth = 6;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      disc(ctx, 0, 0, 32, '#a57bff');
      disc(ctx, 0, 0, 27, '#000');
      break;
  }
  ctx.restore();
}

export function drawBolts(ctx: Ctx, bolts: Bolt[], size: number): void {
  for (const b of bolts) {
    disc(ctx, b.x, b.y, (b.bomb ? 15 : 9) * size, b.bomb ? '#39415a' : '#ff5a5a');
    disc(ctx, b.x, b.y, (b.bomb ? 6 : 4) * size, b.bomb ? '#ff8a3c' : '#fff');
  }
}

/** Ring und Zeichen über einer Figur, solange ihre Fähigkeit wirkt. */
export function drawPower(ctx: Ctx, p: { x: number; y: number; power: { id: keyof typeof POWERS; time: number } | null }, size: number): void {
  if (!p.power) return;
  const { color, icon, time } = POWERS[p.power.id];
  const r = (FIGURE_RADIUS + 12) * size;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, p.power.time / time));
  ctx.strokeStyle = color;
  ctx.lineWidth = 5 * size;
  ctx.stroke();
  ctx.save();
  ctx.translate(p.x + r, p.y - r);
  sign(ctx, icon, 0, 26 * size, color);
  ctx.restore();
}
