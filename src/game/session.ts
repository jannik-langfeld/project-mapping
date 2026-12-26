import { drawLevel, drawParticles, drawPlayer, drawScores, drawStar, text, type Particle } from './draw';
import { Climb, PLAYER_STYLES, type GameEvent } from './climb';
import { buildLevel } from './level';
import type { Surface } from '../model';
import { VIRTUAL_HEIGHT } from '../model';
import { Host } from '../net/host';
import { joinUrl, type Phase } from '../net/protocol';
import { drawQr } from '../net/qr';

export interface GameStatus {
  url: string;
  ready: boolean;
  error: string;
  phase: Phase;
  players: { name: string; color: string; score: number; rtt: number; keyboard: boolean }[];
}

const KEYBOARD = 'keyboard';

/** Ein laufendes Spiel im Beamerfenster. Hier kommen die Handys direkt an, ohne Umweg über das Bedienfenster. */
export class GameSession {
  private game: Climb;
  private host: Host;
  private particles: Particle[] = [];
  private levelKey = '';
  private told = new Map<string, string>();
  private keys = new Set<string>();
  private keyJumps = 0;
  private stop = new AbortController();

  constructor(surfaces: Surface[], aspect: number, size: number) {
    this.game = new Climb(buildLevel(surfaces, aspect, size), size);
    this.host = new Host({
      join: (token) => this.game.join(token) !== null,
      leave: (token) => {
        this.game.leave(token);
        this.told.delete(token);
      },
      input: (token, m) => {
        this.game.input(token, m.x, m.j === 1, m.c);
        const p = this.game.players.find((q) => q.token === token);
        if (p) p.rtt = m.r;
      },
      start: () => this.game.start(),
    });
    const signal = this.stop.signal;
    addEventListener('keydown', (e) => this.key(e.key, true, e.repeat), { signal });
    addEventListener('keyup', (e) => this.key(e.key, false, false), { signal });
    addEventListener('blur', () => { this.keys.clear(); this.keyInput(); }, { signal });
  }

  key(name: string, down: boolean, repeat: boolean): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(name) || repeat) return;
    if (down) {
      if (!this.game.join(KEYBOARD)) return;
      this.keyInput();
      this.keys.add(name);
      if (name === 'ArrowUp' || name === ' ') this.keyJumps++;
    } else {
      this.keys.delete(name);
    }
    this.keyInput();
  }

  private keyInput(): void {
    const x = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'));
    this.game.input(KEYBOARD, x, this.keys.has('ArrowUp') || this.keys.has(' '), this.keyJumps);
  }

  start(): void {
    this.game.start();
  }

  status(): GameStatus {
    return {
      url: joinUrl(this.host.code),
      ready: this.host.ready,
      error: this.host.error,
      phase: this.game.phase,
      players: this.game.players.map((p) => ({
        name: PLAYER_STYLES[p.style].name, color: PLAYER_STYLES[p.style].color,
        score: p.score, rtt: p.rtt, keyboard: p.token === KEYBOARD,
      })),
    };
  }

  frame(ctx: CanvasRenderingContext2D, surfaces: Surface[], aspect: number, size: number, seconds: number, t: number): void {
    const key = JSON.stringify([aspect, size, surfaces.map((s) => [s.points, s.role, s.visible, s.kind])]);
    if (key !== this.levelKey) {
      if (this.levelKey) this.game.setLevel(buildLevel(surfaces, aspect, size), size);
      this.levelKey = key;
    }
    this.game.update(seconds);
    this.game.events.splice(0).forEach((e) => this.react(e));
    this.particles = this.particles.filter((p) => (p.life -= seconds) > 0);
    for (const p of this.particles) {
      p.vy += 900 * seconds;
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
    }
    this.tellPhones();
    this.draw(ctx, t);
  }

  private burst(x: number, y: number, n: number, colors: string[], speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.5, life: 0.4 + Math.random() * 0.7,
        color: colors[i % colors.length], size: 6 + Math.random() * 9,
      });
    }
  }

  private react(e: GameEvent): void {
    const { color } = PLAYER_STYLES[e.player.style];
    if (e.type === 'star') this.burst(e.x, e.y, 36, ['#ffe14a', '#fff', color], 420);
    else if (e.type === 'stomp') this.burst(e.x, e.y, 14, ['#fff', color], 260);
    else if (e.type === 'burn') this.burst(e.x, e.y, 26, ['#ff5a1f', '#ffb300'], 340);
    else if (e.type === 'portal') this.burst(e.x, e.y, 16, ['#c9b3ff', '#8bb8ff'], 260);
    else if (e.type === 'win') for (let i = 0; i < 6; i++) this.burst(((i + 0.5) / 6) * this.game.level.width, 260, 40, PLAYER_STYLES.map((s) => s.color), 620);
    if (e.type !== 'jump' && e.type !== 'portal') this.host.send(e.player.token, { t: 'buzz', ms: e.type === 'win' ? 300 : 60 });
  }

  private tellPhones(): void {
    const { phase, winner, players } = this.game;
    for (const p of players) {
      if (p.token === KEYBOARD) continue;
      const style = PLAYER_STYLES[p.style];
      const words = phase === 'won' ? (winner === p ? 'Gewonnen!' : `${winner ? PLAYER_STYLES[winner.style].name : 'Niemand'} gewinnt`)
        : phase === 'lobby' ? 'Aufwärmen' : `${p.score} ${p.score === 1 ? 'Stern' : 'Sterne'}`;
      const message = { t: 'you', name: style.name, color: style.color, score: p.score, phase, text: words } as const;
      const now = JSON.stringify(message);
      if (this.told.get(p.token) === now) continue;
      this.told.set(p.token, now);
      this.host.send(p.token, message);
    }
  }

  private draw(ctx: CanvasRenderingContext2D, t: number): void {
    const { game } = this;
    const { width, height } = game.level;
    ctx.save();
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / VIRTUAL_HEIGHT);
    drawLevel(ctx, game.level, game.size, t);
    if (game.phase === 'lobby') this.drawLobby(ctx, width, height);
    if (game.star) drawStar(ctx, game.star.x, game.star.y, 26 * game.size, t);
    for (const p of game.players) drawPlayer(ctx, p, game.size, t);
    drawParticles(ctx, this.particles);
    if (game.phase !== 'lobby') drawScores(ctx, game);
    if (game.phase === 'countdown') {
      text(ctx, String(Math.ceil(game.timer)), width / 2, height * 0.42, 260 * (0.8 + 0.2 * (game.timer % 1)));
      text(ctx, 'Hol dir 5 Sterne', width / 2, height * 0.64, 64);
    }
    if (game.phase === 'won' && game.winner) {
      const style = PLAYER_STYLES[game.winner.style];
      text(ctx, `${style.name} gewinnt!`, width / 2, height * 0.42, 150, style.color);
    }
    ctx.restore();
  }

  private drawLobby(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const s = 330;
    const x = width / 2 - s / 2;
    const y = height * 0.44 - s / 2;
    if (this.host.ready) {
      drawQr(ctx, joinUrl(this.host.code), x, y, s);
      text(ctx, 'Mit dem Handy scannen und mitspielen', width / 2, y - 50, 48);
    } else {
      text(ctx, this.host.error || 'Verbindung wird aufgebaut …', width / 2, y + s / 2, 44);
    }
    text(ctx, this.game.players.length ? 'Start am Handy oder am Laptop' : 'Oder Pfeiltasten am Laptop drücken', width / 2, y + s + 50, 40, '#a9d8ff');
  }

  close(): void {
    this.stop.abort();
    this.host.close();
  }
}
