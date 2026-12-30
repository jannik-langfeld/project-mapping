import { POWERS, type Bolt, type Machine } from './machines';
import { FIGURE_RADIUS, LIFT_WIDTH } from './level';
import { drawReactor } from './wave-draw';
import { chip, embers, fade, flame, glow, lamp, lightning, neon, ngon, plate, poly, ring, smoke, STYLE, TAU, type Ctx } from './style';

const sign = (ctx: Ctx, words: string, y: number, px: number, color: string): void => {
  ctx.font = `700 ${px}px ${STYLE.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(words, 0, y);
};
const fill = (ctx: Ctx, shape: Path2D, color: string): void => {
  ctx.fillStyle = color;
  ctx.fill(shape);
};

/** Hologramm über einem Sockel; ohne Vorrat bleibt nur der Sockel mit glimmender Lampe. */
const pedestal = (ctx: Ctx, t: number, color: string, icon: string, ready: boolean): void => {
  plate(ctx, poly([-32, 0, -24, -13, 24, -13, 32, 0]), -13, 0, fade(color, 0.8));
  neon(ctx, poly([-15, -13, 15, -13], false), color, ready ? 3 : 1, ready);
  if (!ready) return;
  const y = -56 + Math.sin(t * 2.2) * 3;
  const beam = ctx.createLinearGradient(0, -13, 0, y);
  beam.addColorStop(0, fade(color, 0.5));
  beam.addColorStop(1, fade(color, 0.04));
  ctx.fillStyle = beam;
  ctx.fill(poly([-13, -13, 13, -13, 27, y, -27, y]));
  fill(ctx, ngon(0, y, 25, 6, t * 0.5), 'rgba(6,9,15,.85)');
  neon(ctx, ngon(0, y, 25, 6, t * 0.5), color, 2.5);
  neon(ctx, ring(0, y, 33, t * 1.8, t * 1.8 + 1.5), color, 1.5, false);
  neon(ctx, ring(0, y, 33, t * 1.8 + 3.1, t * 1.8 + 4.6), color, 1.5, false);
  sign(ctx, icon, y + 1, 26, color);
};

/** Zeichnet ein Element. Der Ursprung liegt auf der Kante, oben zeigt von ihr weg. */
export function drawMachine(ctx: Ctx, m: Machine, size: number, t: number): void {
  if (m.gone > 0) return;
  const flying = m.type === 'heli' || m.type === 'drone' || m.type === 'spider';
  const { color, set } = m;
  ctx.save();
  if (m.type === 'spider') neon(ctx, poly([m.home.x, m.home.y, m.x, m.y], false), STYLE.rim, 1.5 * size, false);
  ctx.translate(m.x, m.y);
  size *= set.size;
  ctx.scale(size, size);
  const tilt = Math.atan2(m.n.x, -m.n.y);
  if (!flying) ctx.rotate(tilt);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const alpha = ctx.globalAlpha;
  switch (m.type) {
    case 'trampoline': {
      plate(ctx, poly([-46, 0, -38, -13, 38, -13, 46, 0]), -13, 0);
      neon(ctx, poly([-32, -13, 32, -13], false), color, 4);
      for (let i = 0; i < 3; i++) {
        const k = (t * 1.3 + i / 3) % 1;
        ctx.globalAlpha = alpha * (1 - k);
        const w = 26 - k * 12;
        neon(ctx, poly([-w, -20 - k * 40, 0, -30 - k * 40, w, -20 - k * 40], false), color, 3, false);
      }
      ctx.globalAlpha = alpha;
      if (m.flash > 0) glow(ctx, 0, -20, 90, color, 0.9);
      break;
    }
    case 'lift': {
      const w = LIFT_WIDTH / 2;
      for (const x of [-w * 0.62, w * 0.62]) {
        flame(ctx, x, 20, 13, 26, t, color);
        plate(ctx, poly([x - 13, 11, x + 13, 11, x + 8, 21, x - 8, 21]), 11, 21);
      }
      plate(ctx, poly([-w, 0, w, 0, w - 9, 14, 9 - w, 14]), 0, 14);
      neon(ctx, poly([3 - w, 1, w - 3, 1], false), color, 3);
      break;
    }
    case 'crumble': {
      const w = LIFT_WIDTH / 2;
      if (!m.on) ctx.globalAlpha = alpha * 0.15;
      else if (m.aim > 0) ctx.translate(Math.sin(t * 70) * 3, 0);
      plate(ctx, poly([-w, 0, w, 0, w - 5, 10, w - 24, 13, 12, 19, -14, 12, -w + 16, 17, -w + 4, 9]), 0, 18);
      const heat = m.aim > 0 ? STYLE.danger : color;
      for (const c of [[-34, 0, -26, 6, -31, 14], [-4, 0, 3, 7, -2, 15], [22, 0, 30, 6, 25, 14]]) neon(ctx, poly(c, false), heat, m.aim > 0 ? 3 : 1.8);
      if (m.on && m.aim > 0) {
        ctx.scale(1, -1);
        ctx.translate(0, -14);
        embers(ctx, t * 2, w * 1.8, 60, STYLE.hot, 10);
      }
      break;
    }
    case 'conveyor':
      plate(ctx, chip(-112, -9, 224, 14, 6), -9, 5);
      for (let i = 0; i < 9; i++) {
        const a = t * 8 * m.dir;
        const x = -96 + i * 24;
        ctx.strokeStyle = STYLE.rim;
        ctx.lineWidth = 1.5;
        ctx.stroke(ring(x, -2, 4.5));
        ctx.stroke(poly([x, -2, x + Math.cos(a) * 4.5, -2 + Math.sin(a) * 4.5], false));
      }
      neon(ctx, poly([-108, -10, 108, -10], false), color, 2.5);
      for (let i = 0; i < 7; i++) {
        const x = -100 + ((i * 30 + (((t * 90 * set.speed * m.dir) % 30) + 30)) % 205);
        neon(ctx, poly([x - 5 * m.dir, -15, x + 4 * m.dir, -20, x - 5 * m.dir, -25], false), color, 2.5, false);
      }
      break;
    case 'fan': {
      const high = set.reach * 0.9;
      const air = ctx.createLinearGradient(0, -14, 0, -high);
      air.addColorStop(0, fade(color, 0.3));
      air.addColorStop(1, fade(color, 0));
      ctx.fillStyle = air;
      ctx.fill(poly([-40, -14, 40, -14, 52, -high, -52, -high]));
      for (let i = 0; i < 9; i++) {
        const k = (t * 0.9 * Math.sqrt(set.power) + i / 9) % 1;
        const x = (-38 + ((i * 29) % 77)) * (1 + k * 0.3);
        ctx.globalAlpha = alpha * (1 - k) * 0.85;
        neon(ctx, poly([x, -18 - k * high * 0.85, x, -18 - k * high * 0.85 - 30], false), color, 2, false);
      }
      ctx.globalAlpha = alpha;
      plate(ctx, poly([-50, 2, -44, -15, 44, -15, 50, 2]), -15, 2);
      fill(ctx, ring(0, -15, 38, 0, TAU, 8), '#05070c');
      for (let i = 0; i < 3; i++) {
        const w = Math.cos(t * 16 + (i * TAU) / 6) * 36;
        neon(ctx, poly([-w, -15 - Math.sin(t * 16 + i) * 3, w, -15 + Math.sin(t * 16 + i) * 3], false), STYLE.rim, 2, false);
      }
      neon(ctx, ring(0, -15, 38, 0, TAU, 8), color, 2.5);
      break;
    }
    case 'cannon':
      ctx.save();
      ctx.translate(0, -24);
      ctx.rotate(m.dir * (Math.PI / 2 - (set.angle * Math.PI) / 180));
      if (m.flash > 0) glow(ctx, 0, -70, 70, STYLE.hot, 1);
      plate(ctx, poly([-19, 12, -21, -30, -15, -62, 15, -62, 21, -30, 19, 12]), -62, 12);
      for (const y of [-12, -28, -44]) neon(ctx, poly([-13, y, 13, y], false), color, 2.5);
      plate(ctx, chip(-20, -72, 40, 13, 4), -72, -59, color, STYLE.dark);
      ctx.restore();
      plate(ctx, poly([-34, 0, -24, -22, 24, -22, 34, 0]), -22, 0);
      lamp(ctx, 0, -11, 5, color);
      break;
    case 'bumper': {
      const r = 32 + m.flash * 30;
      glow(ctx, 0, 0, r * 2, color, 0.55);
      plate(ctx, ring(0, 0, r), -r, r, color, STYLE.dark);
      neon(ctx, ring(0, 0, r), color, 4);
      for (let i = 0; i < 3; i++) {
        const a = t * 1.7 + (i / 3) * TAU;
        lightning(ctx, 0, 0, Math.cos(a) * (r - 3), Math.sin(a) * (r - 3), t + i, color, 7, 1.8);
      }
      lamp(ctx, 0, 0, 8, color);
      break;
    }
    case 'heal': {
      const on = m.on ? 1 : 0.25;
      plate(ctx, poly([-40, 0, -32, -11, 32, -11, 40, 0]), -11, 0);
      ctx.globalAlpha = alpha * on;
      const beam = ctx.createLinearGradient(0, -11, 0, -104);
      beam.addColorStop(0, fade(color, 0.45));
      beam.addColorStop(1, fade(color, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(-32, -104, 64, 93);
      if (m.on) {
        const y = -14 - ((t * 0.5) % 1) * 84;
        neon(ctx, ring(0, y, 32, 0, TAU, 6), color, 1.8, false);
        embers(ctx, t * 0.7, 56, 100, color, 7);
      }
      const y = -54;
      neon(ctx, poly([-5, y - 16, 5, y - 16, 5, y - 5, 16, y - 5, 16, y + 5, 5, y + 5, 5, y + 16, -5, y + 16, -5, y + 5, -16, y + 5, -16, y - 5, -5, y - 5]), color, 2.5);
      if (m.reach > 0.02) neon(ctx, poly([-28, -11, -28 + 56 * m.reach, -11], false), color, 4);
      break;
    }
    case 'arsenal':
      pedestal(ctx, t, color, '✦', m.wait <= 0);
      break;
    case 'shield':
      pedestal(ctx, t, color, '⛨', m.wait <= 0);
      break;
    case 'powers':
      pedestal(ctx, t, POWERS[m.power].color, POWERS[m.power].icon, m.wait <= 0);
      break;
    case 'reactor':
      drawReactor(ctx, 0, 0, 1, 1, 0, t);
      break;
    case 'start': {
      const beam = ctx.createLinearGradient(0, 0, 0, -90);
      beam.addColorStop(0, fade(color, 0.6));
      beam.addColorStop(1, fade(color, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(-24, -90, 48, 90);
      neon(ctx, ring(0, -3, 34, 0, TAU, 7), color, 2.5);
      for (let i = 0; i < 2; i++) {
        const y = -24 - i * 18 + ((t * 18) % 18);
        neon(ctx, poly([-12, y - 9, 0, y, 12, y - 9], false), color, 2.5);
      }
      break;
    }
    case 'turret':
      plate(ctx, poly([-32, 0, -22, -14, 22, -14, 32, 0]), -14, 0);
      plate(ctx, chip(-7, -24, 14, 12, 2), -24, -12);
      ctx.save();
      ctx.translate(0, -33);
      ctx.rotate(m.aim - tilt);
      ctx.fillStyle = fade(color, 0.25);
      ctx.fillRect(44, -1, 90, 2);
      if (m.flash > 0) glow(ctx, 52, 0, 46, STYLE.hot, 1);
      for (const y of [-9, 3]) plate(ctx, chip(8, y, 38, 6, 1.5), y, y + 6);
      plate(ctx, chip(38, -11, 7, 22, 2), -11, 11, color, STYLE.dark);
      ctx.restore();
      plate(ctx, ngon(0, -33, 19, 8, Math.PI / 8), -52, -14);
      neon(ctx, ring(0, -33, 12), color, 2);
      lamp(ctx, 0, -33, 5, color, 0.7 + 0.3 * Math.sin(t * 6));
      break;
    case 'heli': {
      ctx.scale(m.dir, 1);
      ctx.rotate(0.08);
      // Suchscheinwerfer
      const cone = ctx.createLinearGradient(20, 16, 60, 130);
      cone.addColorStop(0, fade(color, 0.35));
      cone.addColorStop(1, fade(color, 0));
      ctx.fillStyle = cone;
      ctx.fill(poly([18, 16, 28, 14, 100, 120, 20, 135]));
      plate(ctx, poly([-18, -12, -74, -14, -84, -32, -76, -33, -64, -18, -18, -20]), -33, -10);
      ctx.strokeStyle = STYLE.rim;
      ctx.lineWidth = 2;
      const tail = t * 45;
      ctx.stroke(poly([-78 + Math.cos(tail) * 13, -24 + Math.sin(tail) * 13, -78 - Math.cos(tail) * 13, -24 - Math.sin(tail) * 13], false));
      plate(ctx, poly([-26, -14, -10, -24, 14, -23, 34, -10, 46, 4, 38, 13, -8, 17, -24, 8]), -24, 17);
      fill(ctx, poly([15, -19, 33, -7, 41, 3, 20, 2, 11, -8]), fade(color, 0.75));
      neon(ctx, poly([15, -19, 33, -7, 41, 3, 20, 2, 11, -8]), color, 1.8);
      neon(ctx, poly([-20, 4, 6, 8], false), color, 2.5);
      plate(ctx, chip(-14, 14, 26, 8, 2), 14, 22, STYLE.rim, STYLE.dark);
      plate(ctx, chip(8, 15, 22, 5, 1), 15, 20);
      ctx.fillStyle = STYLE.rim;
      ctx.fillRect(-1, -34, 4, 11);
      fill(ctx, ring(1, -34, 66, 0, TAU, 4), fade(STYLE.rim, 0.25));
      const w = Math.cos(t * 34) * 66;
      neon(ctx, poly([1 - w, -34, 1 + w, -34], false), STYLE.rim, 2, false);
      lamp(ctx, -80, -33, 3, STYLE.danger, Math.sin(t * 7) > 0 ? 1 : 0.1);
      break;
    }
    case 'drone': {
      const w = Math.cos(t * 50) * 15;
      plate(ctx, poly([-28, -11, 28, -11, 12, -2, -12, -2]), -11, 0);
      for (const x of [-27, 27]) {
        fill(ctx, ring(x, -16, 16, 0, TAU, 3), fade(STYLE.rim, 0.25));
        neon(ctx, poly([x - w, -16, x + w, -16], false), STYLE.rim, 1.8, false);
        glow(ctx, x, -8, 16, color, 0.5);
      }
      plate(ctx, ngon(0, 0, 17, 6), -17, 17, color, STYLE.dark);
      neon(ctx, ring(0, 1, 9), color, 2);
      lamp(ctx, 0, 1, 5, color, 0.6 + 0.4 * Math.sin(t * 8));
      break;
    }
    case 'robot':
      plate(ctx, chip(-28, -15, 56, 15, 7), -15, 0, STYLE.rim, STYLE.dark);
      for (let i = 0; i < 4; i++) {
        const x = -19 + i * 12.6;
        const a = m.x * 0.1;
        ctx.strokeStyle = STYLE.rim;
        ctx.lineWidth = 1.8;
        ctx.stroke(ring(x, -7.5, 4.5));
        ctx.stroke(poly([x, -7.5, x + Math.cos(a) * 4.5, -7.5 + Math.sin(a) * 4.5], false));
      }
      ctx.scale(m.dir, 1);
      plate(ctx, poly([-20, -15, -23, -38, -12, -50, 12, -50, 24, -38, 18, -15]), -50, -15);
      fill(ctx, poly([-2, -44, 13, -44, 21, -36, 19, -30, -2, -30]), '#05070c');
      lamp(ctx, 9 + Math.sin(t * 3) * 6, -37, 4, STYLE.danger);
      neon(ctx, poly([-15, -23, 14, -23], false), color, 3);
      plate(ctx, chip(8, -30, 26, 7, 2), -30, -23, color, STYLE.dark);
      ctx.strokeStyle = STYLE.rim;
      ctx.stroke(poly([-13, -50, -17, -66], false));
      lamp(ctx, -17, -67, 2.5, color, Math.sin(t * 5) > 0 ? 1 : 0.1);
      break;
    case 'spider':
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const w = Math.sin(t * 6 + i * 1.7) * 3;
        const leg = poly([s * 10, 18 + i * 3, s * (25 + i * 3), -6 + i * 9 + w, s * (34 + i * 2), 16 + i * 11 + w], false);
        ctx.strokeStyle = STYLE.dark[0];
        ctx.lineWidth = 6;
        ctx.stroke(leg);
        neon(ctx, leg, color, 1.8, false);
      }
      plate(ctx, poly([0, -4, 14, 3, 18, 18, 9, 32, -9, 32, -18, 18, -14, 3]), -4, 32, color);
      neon(ctx, poly([0, 2, 6, 11, 0, 20, -6, 11]), color, 2);
      plate(ctx, poly([-11, 27, 11, 27, 7, 40, -7, 40]), 27, 40, STYLE.rim, STYLE.dark);
      for (const [x, y] of [[-6, 31], [6, 31], [-3, 36], [3, 36]]) lamp(ctx, x, y, 1.9, STYLE.danger);
      break;
    case 'spikes':
      plate(ctx, chip(-57, -6, 114, 8, 3), -6, 2, STYLE.rim, STYLE.dark);
      for (let i = 0; i < 6; i++) {
        const x = -46 + i * 18.4;
        const h = i % 2 ? 36 : 27;
        const blade = poly([x - 8, -5, x - 2, -h * 0.7, x + 2, -h, x + 8, -5]);
        plate(ctx, blade, -h, 0, fade(color, 0.6));
        neon(ctx, poly([x - 2, -h * 0.7, x + 2, -h, x + 8, -5], false), color, 1.8);
      }
      glow(ctx, 0, -4, 60, color, 0.2);
      break;
    case 'saw': {
      const teeth: number[] = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + t * 9 * Math.sqrt(set.speed);
        teeth.push(Math.cos(a) * 25, Math.sin(a) * 25, Math.cos(a + 0.12) * 38, Math.sin(a + 0.12) * 38, Math.cos(a + 0.3) * 29, Math.sin(a + 0.3) * 29);
      }
      glow(ctx, 0, 0, 58, color, 0.4);
      plate(ctx, poly(teeth), -36, 36, STYLE.rim);
      neon(ctx, ring(0, 0, 24), color, 2);
      ctx.strokeStyle = STYLE.rim;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + t * 9;
        ctx.stroke(poly([Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a + 0.4) * 20, Math.sin(a + 0.4) * 20], false));
      }
      lamp(ctx, 0, 0, 5, color);
      for (let i = 0; i < 7; i++) {
        const k = (t * 2.6 + i / 7) % 1;
        const a = -0.35 - (i % 4) * 0.22;
        ctx.globalAlpha = alpha * (1 - k);
        ctx.strokeStyle = STYLE.hot;
        ctx.lineWidth = 2;
        ctx.stroke(poly([30 + Math.cos(a) * k * 46, Math.sin(a) * k * 46 + k * k * 22, 30 + Math.cos(a) * (k * 46 + 9), Math.sin(a) * (k * 46 + 9) + k * k * 22], false));
      }
      break;
    }
    case 'shock':
      plate(ctx, chip(-96, -6, 192, 9, 4), -6, 3, m.on ? color : STYLE.rim, STYLE.dark);
      for (const s of [-1, 1]) {
        plate(ctx, chip(s * 90 - 7, -26, 14, 22, 3), -26, -4);
        for (const y of [-11, -17]) neon(ctx, poly([s * 90 - 6, y, s * 90 + 6, y], false), color, 1.5, false);
        lamp(ctx, s * 90, -29, 4.5, color, m.on ? 1 : 0.25);
      }
      if (m.on) {
        glow(ctx, 0, -20, 95, color, 0.25);
        lightning(ctx, -90, -29, 90, -29, t, color, 13, 2.5);
        lightning(ctx, -90, -29, 90, -16, t + 9, color, 11, 1.5);
        for (let i = 0; i < 3; i++) {
          const x = Math.sin(i * 4 + Math.floor(t * 9)) * 70;
          lightning(ctx, x, -28, x + 14, -5, t + i, color, 6, 1.3);
        }
      }
      break;
    case 'laser':
      if (m.on && m.reach > 0) {
        const far = -m.reach / size;
        ctx.lineCap = 'butt';
        const pulse = 1 + Math.sin(t * 40) * 0.12;
        neon(ctx, poly([0, -20, 0, far], false), color, 6 * pulse);
        ctx.lineCap = 'round';
        glow(ctx, 0, far, 44, color, 0.9);
        ctx.save();
        ctx.translate(0, far);
        ctx.scale(1, -1);
        embers(ctx, t * 2.5, 46, 46, STYLE.hot, 9);
        ctx.restore();
      } else {
        ctx.fillStyle = fade(color, 0.35);
        ctx.fillRect(-0.7, -100, 1.4, 80);
      }
      plate(ctx, poly([-26, 0, -18, -12, 18, -12, 26, 0]), -12, 0);
      plate(ctx, poly([-10, -12, -7, -22, 7, -22, 10, -12]), -22, -12, color, STYLE.dark);
      lamp(ctx, 0, -20, 4, color, m.on ? 1 : 0.3);
      break;
    case 'geyser':
      if (m.on) {
        const h = 300 * set.power;
        const jet = ctx.createLinearGradient(0, 0, 0, -h);
        jet.addColorStop(0, '#ffffff');
        jet.addColorStop(0.15, fade(color, 0.8));
        jet.addColorStop(1, fade(color, 0));
        ctx.fillStyle = jet;
        const s = Math.sin(t * 30) * 4;
        ctx.fill(poly([-13, -4, 13, -4, 24 + s, -h * 0.6, 9, -h, -9, -h, -24 + s, -h * 0.6]));
        smoke(ctx, t * 3, 85, h, 12, color, 0.55);
        embers(ctx, t * 2.4, 60, h, '#ffffff', 14);
      } else {
        smoke(ctx, t, 34, 60, 4, color, 0.4);
      }
      plate(ctx, poly([-42, 2, -28, -11, -14, -7, 14, -7, 28, -11, 42, 2]), -11, 2);
      neon(ctx, ring(0, -7, 16, 0, TAU, 4), color, 2.5);
      break;
    case 'mine': {
      const on = Math.sin(t * 5) > 0.3 ? 1 : 0.15;
      plate(ctx, poly([-26, 0, -19, -9, 19, -9, 26, 0]), -9, 0, STYLE.rim, STYLE.dark);
      plate(ctx, ring(0, -8, 14, Math.PI, TAU), -22, -8);
      for (const x of [-13, 0, 13]) {
        ctx.strokeStyle = STYLE.rim;
        ctx.lineWidth = 2.5;
        ctx.stroke(poly([x, x ? -13 : -20, x * 1.45, x ? -21 : -28], false));
      }
      neon(ctx, poly([-16, -5, 16, -5], false), color, 1.6, false);
      lamp(ctx, 0, -14, 4, color, on);
      break;
    }
    case 'barrel': {
      glow(ctx, 0, -30, 52, color, 0.3 + 0.08 * Math.sin(t * 3));
      plate(ctx, chip(-23, -62, 46, 62, 5), -62, 0);
      ctx.save();
      ctx.clip(chip(-23, -62, 46, 62, 5));
      ctx.fillStyle = 'rgba(4,6,10,.8)';
      ctx.fillRect(-23, -42, 46, 22);
      ctx.fillStyle = color;
      for (let x = -40; x < 40; x += 15) ctx.fill(poly([x, -20, x + 7, -20, x + 21, -42, x + 14, -42]));
      ctx.restore();
      for (const y of [-50, -10]) neon(ctx, poly([-22, y, 22, y], false), STYLE.rim, 1.5, false);
      neon(ctx, poly([11, -62, 6, -54, 13, -47], false), color, 2);
      ctx.translate(9, -62);
      embers(ctx, t, 14, 34, STYLE.hot, 5);
      smoke(ctx, t, 16, 40, 3);
      break;
    }
    case 'gravity':
      glow(ctx, 0, 0, set.reach, color, 0.3);
      ctx.setLineDash([22, 14]);
      ctx.lineDashOffset = -t * 30;
      neon(ctx, ring(0, 0, set.reach), color, 2, false);
      ctx.setLineDash([]);
      for (let i = 0; i < 9; i++) {
        const k = (t * 0.22 * set.power + i / 9) % 1;
        const x = Math.sin(i * 5.3) * set.reach * 0.7;
        ctx.globalAlpha = alpha * Math.sin(k * Math.PI);
        // Schwebende Brocken und Lichtspuren
        const y = set.reach * (0.75 - k * 1.5);
        if (i % 3 === 0) plate(ctx, ngon(x, y, 7 + (i % 4) * 2, 5, t + i), y - 10, y + 10, color);
        else neon(ctx, poly([x, y, x, y + 22], false), color, 2, false);
      }
      ctx.globalAlpha = alpha;
      neon(ctx, ngon(0, 0, 15, 3, -Math.PI / 2), color, 2.5);
      break;
    case 'hole':
      glow(ctx, 0, 0, set.reach * 0.75, color, 0.4);
      ctx.save();
      ctx.rotate(-0.35);
      for (let i = 0; i < 7; i++) {
        const r = 42 + i * 13;
        const a = (t * 5) / (1 + i * 0.35) + i * 1.9;
        ctx.globalAlpha = alpha * (1 - i / 8);
        neon(ctx, ring(0, 0, r, a, a + 2.6, r * 0.34), i % 2 ? STYLE.hot : color, 3.5 - i * 0.3, i < 3);
      }
      ctx.globalAlpha = alpha;
      ctx.restore();
      for (let i = 0; i < 12; i++) {
        const k = 1 - ((t * 0.45 + i / 12) % 1);
        const a = i * 2.4 + (1 - k) * 3;
        const r = 32 + k * set.reach * 0.65;
        ctx.globalAlpha = alpha * (1 - k);
        ctx.fillStyle = '#fff';
        ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 3, 3);
      }
      ctx.globalAlpha = alpha;
      fill(ctx, ring(0, 0, 30), '#000');
      neon(ctx, ring(0, 0, 30), '#ffffff', 2);
      neon(ctx, ring(0, 0, 34), color, 3, false);
      break;
  }
  // Getroffen: heller Schein darüber. Ein Filter würde jeden einzelnen Strich über eine eigene Ebene schicken.
  if (m.flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 0, flying ? 0 : -28, 60, '#ffffff', 0.4);
  }
  ctx.restore();
}

export function drawBolts(ctx: Ctx, bolts: Bolt[], size: number): void {
  for (const b of bolts) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(size, size);
    if (b.bomb) {
      flame(ctx, 0, -14, 9, -24, b.age);
      plate(ctx, poly([-8, -14, 8, -14, 9, 2, 0, 15, -9, 2]), -14, 15, STYLE.rim, STYLE.dark);
      lamp(ctx, 0, -1, 3.5, STYLE.danger, Math.sin(b.age * 25) > 0 ? 1 : 0.2);
    } else {
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.lineCap = 'round';
      neon(ctx, poly([-20, 0, 8, 0], false), STYLE.danger, 5);
    }
    ctx.restore();
  }
}

/** Ring und Zeichen über einer Figur, solange ihre Fähigkeit wirkt. */
export function drawPower(ctx: Ctx, p: { x: number; y: number; power: { id: keyof typeof POWERS; time: number } | null }, size: number): void {
  if (!p.power) return;
  const { color, icon, time } = POWERS[p.power.id];
  const r = (FIGURE_RADIUS + 14) * size;
  neon(ctx, ring(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, p.power.time / time)), color, 3 * size);
  ctx.save();
  ctx.translate(p.x + r, p.y - r);
  sign(ctx, icon, 0, 26 * size, color);
  ctx.restore();
}
