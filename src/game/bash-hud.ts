import { nameOf, PLAYER_STYLES } from './arena';
import type { Bash, Basher } from './bash';
import { ABYSS, heatTone } from './bash-draw';
import { drawPlayer } from './draw';
import { onPanel, type PanelId, type Panels } from './hud';
import { ease, fit, frame, say, shine, Sprite } from './screens';
import { chip, fade, neon, poly, STYLE, TAU, type Ctx } from './style';
import { titles, type Title } from './wave-hud';
import { VIRTUAL_HEIGHT } from '../model';

const CYAN = '#22e0ff';
const SOFT = '#a9c4e6';
const TILE = 268;
const TITLES: Title<Basher>[] = [
  ['Rausschmeißer', (p) => p.run.outs],
  ['Weitwerfer', (p) => p.run.far],
  ['Dampfhammer', (p) => p.run.damage],
  ['Hakenkünstler', (p) => p.run.saves],
  ['Fels in der Brandung', (p) => (p.run.damage ? 1 / (1 + p.run.falls) : 0)],
  ['Bruchpilot', (p) => p.run.falls],
];
/** Was die Hände können, steht beim Aufwärmen an der Wand. */
const MOVES = [['Schlag tippen', 'Zuschlagen'], ['Schlag halten', 'Greifhaken'], ['Anlauf und Schlag', 'Rammen'], ['Hoch oder runter', 'Heber, Stampfer'], ['2× springen', 'Doppelsprung']];
const metres = (v: number): string => `${v.toLocaleString('de', { maximumFractionDigits: 1 })} m`;

/** Anzeigen von „Abrissparty“: Schaden und Leben, Rauswürfe, Schlussphase und das Ergebnis. */
export class BashHud {
  private tiles = new Map<number, Sprite>();
  private moves = new Sprite();
  private news = new Sprite();
  private call = new Sprite();
  private result = new Sprite();
  private phase = '';
  private since = 0;

  draw(ctx: Ctx, game: Bash, panels: Panels, t: number, hall: boolean): void {
    if (game.paused) return;
    if (game.phase !== this.phase) [this.phase, this.since] = [game.phase, t];
    const age = t - this.since;
    const at = (id: PanelId, draw: () => void): void => onPanel(ctx, panels[id], game.level.width, VIRTUAL_HEIGHT, () => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      draw();
    });
    if (game.phase === 'lobby') {
      if (!hall) at('turn', () => this.drawMoves(ctx));
      return;
    }
    // Erst fliegt der Letzte in Zeitlupe hinaus, dann kommt das Ergebnis.
    if (game.phase === 'won' && age > 1.5) return at('message', () => this.drawResult(ctx, game, age - 1.5, t));
    at('score', () => this.drawScore(ctx, game, t));
    if (game.news && game.news.age < 2.6) at('turn', () => this.drawNews(ctx, game));
    // Die Ansage entsteht im Countdown, unsichtbar, damit sie später nicht stockt.
    const calling = game.phase === 'play' && game.surge > 0 && game.surge < 2.6;
    if (calling || (game.phase === 'countdown' && age < 0.2)) at('message', () => this.drawCall(ctx, calling ? game.surge : -1));
  }

  private drawMoves(ctx: Ctx): void {
    this.moves.draw(ctx, 'moves', 1240, 110, (c) => {
      frame(c, -605, -42, 1210, 84, CYAN, 16);
      MOVES.forEach(([how, what], i) => {
        const x = -484 + i * 242;
        say(c, how, x, -17, fit(c, how, 21, 215), SOFT);
        say(c, what, x, 15, fit(c, what, 27, 215), '#fff');
        if (i) neon(c, poly([x - 121, -24, x - 121, 24], false), fade(CYAN, 0.4), 1.5, false);
      });
    });
  }

  private drawScore(ctx: Ctx, game: Bash, t: number): void {
    const max = game.level.rules.bashLives;
    const x0 = -((game.players.length - 1) * TILE) / 2;
    game.players.forEach((p, i) => {
      const { color } = PLAYER_STYLES[p.style];
      const gone = p.lives <= 0;
      let tile = this.tiles.get(p.style);
      if (!tile) this.tiles.set(p.style, (tile = new Sprite()));
      ctx.save();
      ctx.translate(x0 + i * TILE, p.flash > 0 ? Math.sin(t * 90) * 3 : 0);
      ctx.globalAlpha = gone ? 0.4 : 1;
      tile.draw(ctx, JSON.stringify([nameOf(p), p.lives, max, p.hammer > 0]), TILE, 104, (c) => {
        frame(c, -125, -40, 250, 80, p.hammer > 0 ? '#ff9a3c' : color, 14);
        say(c, nameOf(p), -110, -16, fit(c, nameOf(p), 24, 125), color, 'left');
        const pitch = Math.min(27, 128 / max);
        for (let j = 0; j < max; j++) {
          const x = -108 + j * pitch;
          const s = pitch / 27;
          const cell = poly([x + 5 * s, 6, x + 21 * s, 6, x + 16 * s, 26, x, 26]);
          c.fillStyle = j < p.lives ? color : 'rgba(255,255,255,.05)';
          c.fill(cell);
          neon(c, cell, j < p.lives ? color : fade(color, 0.35), 1.5, false);
        }
      });
      const words = gone ? 'RAUS' : p.out ? '…' : `${Math.round(p.heat)}%`;
      say(ctx, words, 113, 3, (gone ? 32 : 44) * (p.flash > 0 ? 1.22 : 1), gone ? SOFT : heatTone(p.heat), 'right');
      ctx.restore();
    });
  }

  private drawNews(ctx: Ctx, game: Bash): void {
    const { by, who, far, age, n } = game.news!;
    const come = ease(age * 5);
    ctx.globalAlpha = Math.min(come, (2.6 - age) * 3);
    ctx.translate((1 - come) * -160, 14);
    this.news.draw(ctx, String(n), 900, 100, (c) => {
      const color = PLAYER_STYLES[(by ?? who).style].color;
      frame(c, -430, -36, 860, 72, color, 16);
      const left = by ? `${nameOf(by)} wirft ${nameOf(who)} raus` : `${nameOf(who)} stürzt ab`;
      say(c, left, by ? -408 : 0, 2, fit(c, left, 34, by ? 640 : 800), '#fff', by ? 'left' : 'center');
      if (by) say(c, metres(far), 408, 2, 36, color, 'right');
    });
    ctx.globalAlpha = 1;
  }

  private drawCall(ctx: Ctx, age: number): void {
    const come = ease(age * 4);
    ctx.globalAlpha = age < 0 ? 0 : Math.min(come, Math.max(0, (2.6 - age) * 2.5));
    ctx.translate(0, age < 0 ? 0 : (1 - come) * 140 - 60);
    this.call.draw(ctx, 'call', 1160, 300, (c, k) => {
      shine(c, 'DER ABGRUND STEIGT', 0, -24, 100, ABYSS, k);
      say(c, 'Jeder Schlag wird jetzt immer wuchtiger', 0, 64, 38, SOFT);
    });
    ctx.globalAlpha = 1;
  }

  private drawResult(ctx: Ctx, game: Bash, age: number, t: number): void {
    const { winner } = game;
    if (!winner) return;
    const { color } = PLAYER_STYLES[winner.style];
    const k = ease(age * 2);
    ctx.globalAlpha = k;
    ctx.translate(0, 20 + (1 - k) * 60);
    this.result.draw(ctx, `${winner.token}${nameOf(winner)}`, 1360, 700, (c, scale) => {
      frame(c, -660, -325, 1320, 650, color, 34);
      const words = `${nameOf(winner)} gewinnt`.toUpperCase();
      shine(c, words, 0, -246, fit(c, words, 88, 1200), color, scale);
      const heads: [string, number][] = [['Rauswürfe', 215], ['Weite', 350], ['Schaden', 490], ['Stürze', 612]];
      for (const [head, x] of heads) say(c, head, x, -164, 22, SOFT, 'right');
      const names = titles(game.players, TITLES);
      const best = Math.max(1, ...game.players.map((p) => p.run.outs));
      const list = [...game.players].sort((a, b) => Number(b === winner) - Number(a === winner) || b.run.outs - a.run.outs || a.run.falls - b.run.falls);
      list.forEach((p, i) => {
        const own = PLAYER_STYLES[p.style].color;
        const y = -140 + i * 108;
        const row = chip(-260, y, 895, 96, 12);
        c.fillStyle = fade(own, p === winner ? 0.24 : 0.12);
        c.fill(row);
        c.strokeStyle = fade(own, 0.7);
        c.lineWidth = 2;
        c.stroke(row);
        say(c, nameOf(p), -238, y + 34, fit(c, nameOf(p), 38, 300), own, 'left');
        say(c, names.get(p) ?? '', -238, y + 69, 24, '#fff', 'left');
        const values = [String(p.run.outs), p.run.far ? metres(p.run.far) : '–', `${Math.round(p.run.damage)}%`, String(p.run.falls)];
        values.forEach((v, j) => say(c, v, heads[j][1], y + 45, fit(c, v, 34, 128), '#fff', 'right'));
        c.fillStyle = own;
        c.fillRect(-248, y + 90, (871 * p.run.outs) / best, 5);
      });
    });
    // Strahlen und Figur bewegen sich, alles andere ist ein fertiges Bild.
    ctx.translate(-455, 70);
    ctx.fillStyle = fade(color, 0.16);
    for (let i = 0; i < 9; i++) {
      const a = t * 0.3 + (i * TAU) / 9;
      ctx.fill(poly([0, 0, Math.cos(a) * 190, Math.sin(a) * 190, Math.cos(a + 0.3) * 190, Math.sin(a + 0.3) * 190]));
    }
    drawPlayer(ctx, { ...winner, x: 0, y: 10, vx: 0, vy: 1100, dir: 1, stunned: 0, ground: game.whole[0] }, 4.4, t);
    ctx.fillStyle = STYLE.gold;
    ctx.fill(poly([-34, -168, -34, -192, -17, -180, 0, -202, 17, -180, 34, -192, 34, -168]));
    ctx.globalAlpha = 1;
  }
}
