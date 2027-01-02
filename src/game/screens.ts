import { nameOf, PLAYER_STYLES, type Player } from './arena';
import type { Bash } from './bash';
import type { Brawl } from './brawl';
import type { Climb } from './climb';
import { drawPlayer } from './draw';
import { onPanel, type PanelId, type Panels } from './hud';
import { showValue } from './stats';
import { chip, fade, neon, ngon, plate, poly, ring, STYLE, TAU, type Ctx } from './style';
import type { Tanks } from './tanks';
import type { Wave } from './wave';
import { VIRTUAL_HEIGHT } from '../model';
import { GAME_NAMES, GAME_STATS, type Board, type BoardRecord } from '../net/protocol';
import { drawQr } from '../net/qr';

type Game = Climb | Brawl | Tanks | Wave | Bash;
const FONT = "'Oxanium', 'Bahnschrift', 'Segoe UI', system-ui, sans-serif";
const CYAN = '#22e0ff';
const SOFT = '#a9c4e6';
const COUNT: Record<number, string> = { 1: STYLE.danger, 2: STYLE.gold, 3: CYAN };
const WORDS: [string, string][] = [...Object.entries(COUNT), ['LOS!', STYLE.heal]];

const font = (px: number): string => `700 ${px}px ${FONT}`;
export function say(ctx: Ctx, words: string, x: number, y: number, px: number, color = '#fff', align: CanvasTextAlign = 'center'): void {
  ctx.font = font(px);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,.75)';
  ctx.lineWidth = px * 0.14;
  ctx.strokeText(words, x, y);
  ctx.fillStyle = color;
  ctx.fillText(words, x, y);
}
/** Größte Schrift bis `px`, mit der die Worte in `width` passen. */
export function fit(ctx: Ctx, words: string, px: number, width: number): number {
  ctx.font = font(px);
  return Math.min(px, (px * width) / Math.max(1, ctx.measureText(words).width));
}
/** Schrift mit Leuchten, nur für vorgezeichnete Bilder: Weichzeichnen ist teuer. */
export function shine(ctx: Ctx, words: string, x: number, y: number, px: number, color: string, k: number): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = px * 0.35 * k;
  say(ctx, words, x, y, px, '#fff');
  ctx.shadowBlur = px * 0.12 * k;
  say(ctx, words, x, y, px, '#fff');
  ctx.restore();
}
/** Dunkle Tafel mit abgeschrägten Ecken und leuchtender Kante. */
export function frame(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, cut = 14): void {
  const shape = chip(x, y, w, h, cut);
  ctx.fillStyle = 'rgba(7,10,18,.86)';
  ctx.fill(shape);
  ctx.save();
  ctx.clip(shape);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, fade(color, 0.3));
  g.addColorStop(0.5, fade(color, 0.04));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  neon(ctx, shape, color, 2.5);
}

/**
 * Ein vorgezeichnetes Bild. Es entsteht nur neu, wenn sich `key` oder die Auflösung ändert;
 * jedes weitere Bild kostet nur ein Kopieren, egal wie aufwändig es aussieht.
 */
export class Sprite {
  private canvas = document.createElement('canvas');
  private key = '';
  private k = 0;

  draw(ctx: Ctx, key: string, w: number, h: number, paint: (ctx: Ctx, k: number) => void, zoom = 1): void {
    const m = ctx.getTransform();
    // `zoom` ist eine kurze Vergrößerung beim Einblenden; dafür lohnt kein neues Bild.
    const k = Math.min(2, Math.max(0.25, Math.round((Math.hypot(m.a, m.b) / zoom) * 4) / 4 || 1));
    const full = `${key}|${w}|${h}|${document.fonts.check(font(20))}`;
    // Wird das Beamerbild gröber, damit es flüssig bleibt, passt das feinere Bild weiter; neu malen würde gerade dann stocken.
    if (full !== this.key || k > this.k) {
      this.key = full;
      this.k = k;
      this.canvas.width = Math.ceil(w * k);
      this.canvas.height = Math.ceil(h * k);
      const c = this.canvas.getContext('2d')!;
      c.setTransform(k, 0, 0, k, (w * k) / 2, (h * k) / 2);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      paint(c, k);
    }
    ctx.drawImage(this.canvas, -w / 2, -h / 2, w, h);
  }
}

/** Schwung am Ende der Bewegung, von 0 nach 1. */
export const ease = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export interface LobbyInfo { url: string; ready: boolean; error: string }

/** Alles, was im Spiel nicht zur Welt gehört: Lobby, Punkte, Countdown, Pause, Sieger. */
export class Screens {
  private lobbyArt = new Sprite();
  private score = new Sprite();
  private turnArt = new Sprite();
  private big = new Sprite();
  private words = new Map<string, Sprite>();
  private goal = new Sprite();
  private hallArt = new Sprite();
  private hallSince = 0;
  private scene = '';
  private since = 0;
  private worth = new Map<string, number>();
  private flashes = new Map<string, number>();

  constructor() {
    void document.fonts.load(font(20));
  }

  /** Vor den Figuren zeichnen, damit man beim Aufwärmen vor dem QR-Code herumläuft. */
  lobby(ctx: Ctx, game: Game, panels: Panels, info: LobbyInfo, t: number, hall = false): void {
    if (game.phase !== 'lobby') return;
    if (hall) return;
    this.at(ctx, game, panels, 'qr', () => {
      const names = game.players.map((p) => [p.style, nameOf(p)]);
      this.lobbyArt.draw(ctx, JSON.stringify([info, names, game.id]), 980, 560, (c, k) => this.paintLobby(c, k, game, info));
      if (!info.ready) {
        ctx.lineWidth = 6;
        ctx.strokeStyle = CYAN;
        ctx.stroke(ring(-255, 0, 60, t * 4, t * 4 + 4));
        return;
      }
      // Suchrahmen um den Code atmet und zieht den Blick dorthin.
      const r = 186 + 7 * Math.sin(t * 2.6);
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 7;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.stroke(poly([-255 + sx * r, sy * (r - 46), -255 + sx * r, sy * r, -255 + sx * (r - 46), sy * r], false));
      }
    });
  }

  private drawHall(ctx: Ctx, board: Board, t: number): void {
    const age = t - this.hallSince;
    const k = ease(age * 2.5);
    ctx.globalAlpha = k;
    ctx.translate(0, (1 - k) * 50);
    this.hallArt.draw(ctx, JSON.stringify(board), 1180, 760, (c, scale) => this.paintHall(c, scale, board));
    // Ein Lichtstreif läuft über den Rand, mehr bewegt sich nicht.
    const run = (t * 0.22) % 1;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    const x = -530 + run * 960;
    ctx.stroke(poly([x, -360, x + 90, -360], false));
    ctx.stroke(poly([-x, 360, -x - 90, 360], false));
  }

  private paintHall(c: Ctx, k: number, board: Board): void {
    frame(c, -570, -360, 1140, 720, STYLE.gold, 34);
    shine(c, 'BESTENLISTE', 0, -300, 66, STYLE.gold, k);
    if (!board.all.length) return say(c, 'Noch keine Runde zu Ende gespielt', 0, 0, 40, SOFT);
    // Treppchen: Zweiter links, Erster in der Mitte, Dritter rechts.
    ([[1, -470, 120], [0, -290, 180], [2, -110, 80]] as const).forEach(([i, x, h]) => {
      const row = board.all[i];
      const { color } = PLAYER_STYLES[row?.style ?? 0];
      const top = 300 - h;
      const tone = row ? color : '#46536e';
      const block = chip(x - 82, top, 164, h, 12);
      const g = c.createLinearGradient(0, top, 0, 300);
      g.addColorStop(0, fade(tone, 0.55));
      g.addColorStop(1, fade(tone, 0.08));
      c.fillStyle = g;
      c.fill(block);
      neon(c, block, tone, 2.5);
      shine(c, String(i + 1), x, top + h / 2 + 4, 40 + h * 0.2, i === 0 ? STYLE.gold : tone, k);
      if (!row) return;
      const size = i === 0 ? 3 : 2.4;
      drawPlayer(c, { style: row.style, skin: row.skin, x, y: top - 25 * size, vx: 0, vy: 1100, dir: 1, stunned: 0, ground: {} } as unknown as Player, size, 0.4);
      const head = top - 25 * size - 34 * size;
      say(c, row.name, x, head - 44, fit(c, row.name, 32, 172), color);
      say(c, `${row.score} Punkte`, x, head - 15, 21, SOFT);
    });
    c.save();
    c.translate(275, 0);
    say(c, 'REKORDE', -255, -232, 26, STYLE.gold, 'left');
    // Platz ist für sieben: erst der wichtigste Rekord jedes Spiels, dann die übrigen.
    const place = (r: BoardRecord): number => GAME_STATS[r.game].findIndex((d) => d.key === r.key);
    [...board.records].sort((a, b) => place(a) - place(b)).slice(0, 7).forEach((r, i) => {
      const def = GAME_STATS[r.game][place(r)];
      const { color } = PLAYER_STYLES[r.style];
      const y = -206 + i * 74;
      const slot = chip(-260, y, 520, 64, 10);
      c.fillStyle = fade(color, 0.12);
      c.fill(slot);
      c.strokeStyle = fade(color, 0.6);
      c.lineWidth = 2;
      c.stroke(slot);
      const words = `${GAME_NAMES[r.game]} · ${def.record}`;
      say(c, words, -242, y + 18, fit(c, words, 19, 370), SOFT, 'left');
      say(c, r.name, -242, y + 45, fit(c, r.name, 27, 340), color, 'left');
      say(c, showValue(def, r.value), 242, y + 33, 34, '#fff', 'right');
    });
    c.restore();
  }

  private paintLobby(c: Ctx, k: number, game: Game, info: LobbyInfo): void {
    frame(c, -470, -250, 940, 500, CYAN, 30);
    c.fillStyle = fade(CYAN, 0.1);
    for (let i = 0; i < 9; i++) c.fill(poly([-440 + i * 26, 226, -428 + i * 26, 226, -436 + i * 26, 238, -448 + i * 26, 238]));
    if (info.ready) drawQr(c, info.url, -420, -165, 330);
    else say(c, info.error ? 'Kein Internet' : 'Verbinde …', -255, 120, 34, SOFT);
    c.save();
    c.translate(210, 0);
    shine(c, info.ready || !info.error ? 'SCANNEN' : 'OFFLINE', 0, -190, 62, CYAN, k);
    say(c, info.ready || !info.error ? `und mitspielen · ${GAME_NAMES[game.id]}` : 'Zum Beitreten kurz Internet nötig', 0, -138, 25, SOFT);
    PLAYER_STYLES.forEach((style, i) => {
      const p = game.players.find((q) => q.style === i);
      const y = -92 + i * 66;
      const slot = chip(-210, y, 420, 54, 10);
      c.fillStyle = p ? fade(style.color, 0.2) : 'rgba(255,255,255,.03)';
      c.fill(slot);
      c.strokeStyle = fade(style.color, p ? 1 : 0.35);
      c.lineWidth = p ? 3 : 2;
      c.setLineDash(p ? [] : [10, 8]);
      c.stroke(slot);
      c.setLineDash([]);
      const badge = ngon(-176, y + 27, 15, 6, Math.PI / 2);
      if (p) {
        c.fillStyle = style.color;
        c.fill(badge);
      }
      neon(c, badge, fade(style.color, p ? 1 : 0.4), 2, false);
      say(c, p ? nameOf(p) : 'frei', -142, y + 29, 28, p ? '#fff' : fade(style.color, 0.6), 'left');
    });
    say(c, game.players.length ? 'Start am Handy oder am Laptop' : 'Oder Pfeiltasten am Laptop drücken', 0, 206, 24, SOFT);
    c.restore();
  }

  /** Nach der Welt zeichnen. */
  over(ctx: Ctx, game: Game, panels: Panels, t: number, hall?: Board): void {
    const scene = game.paused ? 'pause' : game.phase;
    if (scene !== this.scene) {
      // Nach einer Pause kommt kein zweites „Los“.
      this.since = scene === 'play' && this.scene === 'pause' ? t - 10 : t;
      this.scene = scene;
    }
    const age = t - this.since;
    if (!hall) this.hallSince = t;
    if (game.phase === 'lobby') {
      this.worth.clear();
      // Die Bestenliste steht an der Stelle des QR-Codes, aber vor Figuren und Kisten, damit man sie lesen kann.
      if (hall) this.at(ctx, game, panels, 'qr', () => this.drawHall(ctx, hall, t));
      // Die leuchtenden Wörter schon beim Aufwärmen vorzeichnen, eines je Bild; auf einmal würde der Start stocken.
      const next = WORDS.find(([words]) => !this.words.has(words));
      if (next) this.at(ctx, game, panels, 'message', () => this.pop(ctx, next[0], next[1], 1, 0));
      return;
    }
    // Manche Spiele haben eigene Anzeigen, siehe `wave-hud.ts` und `bash-hud.ts`.
    if (game.id !== 'wave' && game.id !== 'bash') this.at(ctx, game, panels, 'score', () => this.drawScore(ctx, game, t));
    if (game.id === 'tanks' && game.active && game.phase === 'play') this.at(ctx, game, panels, 'turn', () => this.drawTurn(ctx, game));
    if (scene === 'pause') {
      // Eine einzelne dunkle Fläche; das Spiel steht, es bleibt also genug Zeit.
      ctx.fillStyle = `rgba(4,6,12,${0.55 * ease(age * 4)})`;
      ctx.fillRect(0, 0, game.level.width, VIRTUAL_HEIGHT);
    }
    if (scene === 'play' && age > 0.7) return;
    this.at(ctx, game, panels, 'message', () => {
      if (scene === 'pause') this.drawPause(ctx, age, t);
      else if (scene === 'countdown') this.drawCountdown(ctx, game, t);
      else if (scene === 'play') this.pop(ctx, 'LOS!', STYLE.heal, 1 + age * 0.7, 1 - age / 0.7);
      else if (game.winner && game.id !== 'bash') this.drawWinner(ctx, game, game.winner, age, t);
    });
  }

  private at(ctx: Ctx, game: Game, panels: Panels, id: PanelId, draw: () => void): void {
    onPanel(ctx, panels[id], game.level.width, VIRTUAL_HEIGHT, () => {
      ctx.globalAlpha = 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      draw();
    });
  }

  // ---------- Während des Spiels ----------
  private drawScore(ctx: Ctx, game: Exclude<Game, Wave | Bash>, t: number): void {
    const max = game.id === 'climb' ? game.level.rules.stars : game.id === 'brawl' ? game.level.rules.lives : game.level.rules.tankLives;
    const pitch = Math.min(38, 300 / max);
    const w = Math.max(190, max * pitch + 44);
    const gap = w + 18;
    const value = (p: Player): number => (game.id === 'climb' ? p.score : (p as Player & { lives: number }).lives);
    const active = game.id === 'tanks' ? game.active : null;
    const list = game.players.map((p) => ({ token: p.token, color: PLAYER_STYLES[p.style].color, name: nameOf(p), n: value(p), on: p === active }));
    const x0 = -((list.length - 1) * gap) / 2;
    this.score.draw(ctx, JSON.stringify([list, max, game.id]), list.length * gap + 30, 104, (c) => {
      list.forEach((p, i) => {
        const x = x0 + i * gap;
        const gone = game.id !== 'climb' && p.n <= 0;
        c.globalAlpha = gone ? 0.45 : 1;
        frame(c, x - w / 2, -40, w, 80, p.on ? '#ffffff' : p.color, 12);
        c.fillStyle = p.color;
        c.fill(poly([x - w / 2 + 16, -40, x - w / 2 + 70, -40, x - w / 2 + 62, -34, x - w / 2 + 22, -34]));
        say(c, p.name, x, -16, fit(c, p.name, 24, w - 30), p.color);
        for (let j = 0; j < max; j++) {
          const cx = x + (j - (max - 1) / 2) * pitch;
          const full = j < p.n;
          const s = pitch / 38;
          const cell = game.id === 'climb' ? ngon(cx, 17, 13 * s, 6, Math.PI / 2) : poly([cx - 9 * s, 6, cx + 16 * s, 6, cx + 9 * s, 28, cx - 16 * s, 28]);
          c.fillStyle = full ? p.color : 'rgba(255,255,255,.05)';
          c.fill(cell);
          neon(c, cell, full ? p.color : fade(p.color, 0.35), 1.6, full);
        }
        c.globalAlpha = 1;
      });
    });
    // Wer gerade ein Leben verliert oder einen Stern holt, dessen Tafel blitzt kurz auf.
    list.forEach((p, i) => {
      const before = this.worth.get(p.token);
      if (before !== undefined && before !== p.n) this.flashes.set(p.token, t);
      this.worth.set(p.token, p.n);
      const left = 1 - (t - (this.flashes.get(p.token) ?? -9)) / 0.45;
      if (left <= 0) return;
      ctx.globalAlpha = left * 0.8;
      ctx.fillStyle = '#fff';
      ctx.fillRect(x0 + i * gap - w / 2, -40, w, 80);
      ctx.globalAlpha = 1;
    });
  }

  private drawTurn(ctx: Ctx, game: Tanks): void {
    const active = game.active!;
    const { color } = PLAYER_STYLES[active.style];
    const left = Math.max(0, Math.ceil(game.turnTime));
    // Etwas tiefer als der Ankerpunkt, sonst berührt die Tafel am üblichen Platz die Punkte.
    ctx.translate(0, 12);
    const wind = Math.round(game.wind / 36);
    this.turnArt.draw(ctx, JSON.stringify([nameOf(active), color, left, wind]), 500, 130, (c) => {
      frame(c, -230, -50, 460, 92, color, 16);
      const words = `${nameOf(active)} ist dran`;
      say(c, words, -205, -18, fit(c, words, 32, 330), color, 'left');
      say(c, String(left), 200, -16, 40, left <= 5 ? STYLE.danger : '#fff', 'right');
      say(c, wind ? 'Wind' : 'kein Wind', -205, 20, 22, SOFT, 'left');
      for (let i = 0; i < Math.abs(wind); i++) {
        const x = -130 + i * 24;
        const d = wind > 0 ? 1 : -1;
        neon(c, poly([x - 5 * d, 11, x + 5 * d, 20, x - 5 * d, 29], false), CYAN, 3);
      }
    });
    ctx.fillStyle = color;
    ctx.fillRect(-214, 47, 428 * Math.min(1, Math.max(0, game.turnTime / game.level.rules.turn)), 5);
  }

  // ---------- Zwischen den Runden ----------
  /** Großes Wort, das mit `scale` wächst und mit `alpha` verschwindet. */
  private pop(ctx: Ctx, words: string, color: string, scale: number, alpha: number): void {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.scale(scale, scale);
    let art = this.words.get(words);
    if (!art) this.words.set(words, (art = new Sprite()));
    art.draw(ctx, color, 760, 380, (c, k) => shine(c, words, 0, 10, 230, color, k), scale);
    ctx.restore();
  }

  private drawCountdown(ctx: Ctx, game: Game, t: number): void {
    const n = Math.max(1, Math.ceil(game.timer));
    const k = 1 - (game.timer - (n - 1));
    const color = COUNT[n] ?? CYAN;
    ctx.save();
    ctx.translate(0, -50);
    ctx.lineWidth = 9;
    ctx.strokeStyle = fade(color, 0.28);
    ctx.stroke(ring(0, 0, 170));
    ctx.strokeStyle = color;
    ctx.stroke(ring(0, 0, 170, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)));
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) ctx.stroke(ring(0, 0, 198, -t * 1.6 + (i * TAU) / 3, -t * 1.6 + (i * TAU) / 3 + 1));
    this.pop(ctx, String(n), color, 0.8 + 0.45 * (1 - ease(k * 3)), 1);
    ctx.restore();
    ctx.translate(0, 196);
    const goal = game.id === 'climb' ? `Hol dir ${game.level.rules.stars} Sterne` : game.id === 'wave' ? 'Beschützt gemeinsam den Reaktor' : game.id === 'bash' ? 'Schubst alle anderen in den Abgrund' : 'Der Letzte gewinnt';
    this.goal.draw(ctx, goal, 760, 90, (c) => {
      frame(c, -340, -34, 680, 68, CYAN, 16);
      say(c, goal, 0, 2, fit(c, goal, 40, 620));
    });
  }

  private drawPause(ctx: Ctx, age: number, t: number): void {
    const k = ease(age * 4);
    ctx.globalAlpha = k;
    ctx.translate(0, (1 - k) * 40);
    this.big.draw(ctx, 'pause', 900, 400, (c, scale) => {
      frame(c, -400, -150, 800, 300, CYAN, 34);
      shine(c, 'PAUSE', 70, -25, 150, CYAN, scale);
      say(c, 'Weiter am Handy oder am Laptop', 0, 95, 34, SOFT);
    });
    ctx.globalAlpha = k * (0.55 + 0.45 * Math.sin(t * 3));
    ctx.fillStyle = CYAN;
    ctx.fillRect(-335, -88, 28, 112);
    ctx.fillRect(-287, -88, 28, 112);
  }

  private drawWinner(ctx: Ctx, game: Game, winner: Player, age: number, t: number): void {
    const { color } = PLAYER_STYLES[winner.style];
    const k = ease(age * 2.2);
    ctx.globalAlpha = k;
    // Langsam drehende Strahlen hinter der Figur.
    ctx.fillStyle = fade(color, 0.16);
    for (let i = 0; i < 10; i++) {
      const a = t * 0.25 + (i * TAU) / 10;
      ctx.fill(poly([0, -120, Math.cos(a) * 430, -120 + Math.sin(a) * 430, Math.cos(a + 0.28) * 430, -120 + Math.sin(a + 0.28) * 430]));
    }
    ctx.save();
    ctx.translate(0, -165 + (1 - k) * 60);
    drawPlayer(ctx, { ...winner, x: 0, y: 0, vx: 0, vy: 1100, dir: 1, stunned: 0, ground: game.level.platforms[0] }, 4.2, t);
    ctx.restore();
    ctx.translate((1 - k) * -260, 90);
    const name = nameOf(winner);
    this.big.draw(ctx, `win${name}${color}`, 1080, 290, (c, scale) => {
      frame(c, -500, -90, 1000, 190, color, 34);
      shine(c, name, 0, -20, fit(c, name, 118, 880), color, scale);
      say(c, 'GEWINNT', 0, 66, 40, color);
      for (const s of [-1, 1]) plate(c, poly([s * 150, 56, s * 440, 56, s * 430, 76, s * 160, 76]), 56, 76, color);
    });
  }
}
