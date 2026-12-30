import { BOT, nameOf, PLAYER_STYLES, RADIUS, type GameEvent, type Player } from './arena';
import { Brawl, WEAPONS, type Fighter } from './brawl';
import { Climb } from './climb';
import { drawBattle, drawFighters, drawLevel, drawLives, drawParticles, drawPlayer, drawScores, drawStar, drawTanks, drawTurn, type Particle } from './draw';
import { drawBolts, drawMachine, drawPower } from './gear';
import { defaultPanels, onPanel, type PanelId } from './hud';
import { buildLevel, levelKey, type Level } from './level';
import { POWERS } from './machines';
import { personKey, Stats } from './stats';
import { text } from './text';
import { SHELLS, Tanks, type Tank } from './tanks';
import { VIRTUAL_HEIGHT, type RoomMap } from '../model';
import { Host } from '../net/host';
import { joinUrl, NAME_LENGTH, type GameId, type Phase, type PhoneAction, type RoundAction, type Tally, type ToPhone } from '../net/protocol';
import { drawQr } from '../net/qr';

export type { GameId };
type Game = Climb | Brawl | Tanks;
const create = (id: GameId, level: Level, size: number): Game =>
  id === 'climb' ? new Climb(level, size) : id === 'brawl' ? new Brawl(level, size) : new Tanks(level, size);

export interface GameStatus {
  url: string;
  ready: boolean;
  error: string;
  phase: Phase;
  paused: boolean;
  players: { name: string; color: string; score: number; rtt: number; local: string }[];
}

const KEYBOARD = 'keyboard';
export const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'w', 'x'];

/** Ein laufendes Spiel im Beamerfenster. Hier kommen die Handys direkt an, ohne Umweg über das Bedienfenster. */
export class GameSession {
  private game: Game;
  private host: Host;
  private particles: Particle[] = [];
  private levelKey = '';
  private panels = defaultPanels();
  private told = new Map<string, string>();
  private keys = new Set<string>();
  /** Namen je Handy, auch über einen Verbindungsabbruch hinweg. */
  private names = new Map<string, string>();
  private stats = new Stats();
  /** Was die laufende Runde bringt; erst der Sieg schreibt es in die Statistik. */
  private round: Map<string, Tally> | null = null;
  private keyJumps = 0;
  private keyShots = 0;
  private stop = new AbortController();

  constructor(map: RoomMap, aspect: number, size: number, id: GameId, private choose: (id: GameId) => void = () => undefined) {
    this.game = create(id, buildLevel(map, aspect, size), size);
    this.host = new Host({
      join: (token) => {
        const p = this.game.join(token);
        if (p) p.name = this.names.get(token) ?? '';
        return p !== null;
      },
      leave: (token) => {
        this.game.leave(token);
        this.told.delete(token);
      },
      input: (token, m) => {
        this.game.input(token, {
          x: m.x, jump: m.j === 1, jumps: m.c, aim: m.a, dir: m.d ? { x: m.d[0], y: m.d[1] } : null, controller: m.k, trigger: m.f === 1, shots: m.s,
        });
        const p = this.game.players.find((q) => q.token === token);
        if (p) p.rtt = m.r;
      },
      act: (token, action) => this.obey(token, action),
    });
    const signal = this.stop.signal;
    addEventListener('keydown', (e) => this.key(e.key, true, e.repeat), { signal });
    addEventListener('keyup', (e) => this.key(e.key, false, false), { signal });
    addEventListener('blur', () => { this.keys.clear(); this.keyInput(); }, { signal });
  }

  /** Wechselt das Spiel; die Handys bleiben dabei verbunden. */
  play(id: GameId): void {
    if (id === this.game.id) return;
    const { players, level, size } = this.game;
    this.game = create(id, level, size);
    for (const p of players) {
      const next = p.token === BOT ? null : this.game.join(p.token);
      if (next) next.name = p.name;
    }
    this.round = null;
    this.particles = [];
    this.told.clear();
  }

  key(name: string, down: boolean, repeat: boolean): void {
    if (!GAME_KEYS.includes(name) || repeat) return;
    if (down) {
      if (!this.game.join(KEYBOARD)) return;
      this.keyInput();
      this.keys.add(name);
      if (name === ' ' || (name === 'ArrowUp' && this.game.id !== 'tanks')) this.keyJumps++;
      if (name === 'x') this.keyShots++;
    } else {
      this.keys.delete(name);
    }
    this.keyInput();
  }

  private keyInput(): void {
    const x = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'));
    this.game.input(KEYBOARD, {
      dir: null, controller: 1,
      x, jump: this.keys.has('ArrowUp') || this.keys.has(' '), jumps: this.keyJumps,
      aim: Number(this.keys.has('ArrowDown')) - Number(this.keys.has('w') || (this.game.id === 'tanks' && this.keys.has('ArrowUp'))), trigger: this.keys.has('x'), shots: this.keyShots,
    });
  }

  act(action: RoundAction): void {
    if (action === 'start') this.game.start();
    else if (action === 'end') this.game.toLobby();
    else this.game.pause(action === 'pause');
  }

  private obey(token: string, m: PhoneAction): void {
    if (m.t === 'name') this.rename(token, m.name);
    else if (m.t === 'stats') this.host.send(token, { t: 'stats', rows: this.stats.rows(this.names.get(token) ?? '') });
    // Ein anderes Spiel gibt es nur zwischen den Runden, sonst wäre die Runde der anderen weg.
    else if (m.t === 'game') { if (this.game.phase === 'lobby') this.choose(m.id); }
    else this.act(m.t);
  }

  /** Zwei gleichzeitige Mitspieler mit demselben Namen bekommen eine Nummer, damit sich ihre Statistik nicht mischt. */
  private rename(token: string, wish: string): void {
    const taken = new Set(this.game.players.filter((p) => p.token !== token && p.name).map((p) => personKey(p.name)));
    let name = wish;
    for (let i = 2; taken.has(personKey(name)); i++) name = `${wish.slice(0, NAME_LENGTH - 2).trim()} ${i}`;
    this.names.set(token, name);
    // Den Namen schickt jede neue Verbindung zuerst; sie kennt den Stand noch nicht, auch wenn er gleich geblieben ist.
    this.told.delete(token);
    const p = this.game.players.find((q) => q.token === token);
    if (p) p.name = name;
  }

  private tally(p: Player): Tally {
    this.round ??= new Map();
    let t = this.round.get(p.token);
    if (!t) this.round.set(p.token, (t = { rounds: 0, wins: 0, points: 0 }));
    return t;
  }

  /** Runde zu Ende gespielt. Allein ohne Gegner zählen nur die Punkte, denn ein Sieg wäre geschenkt. */
  private count(winner: Player): void {
    const contest = (this.round?.size ?? 0) > 1;
    for (const [token, t] of this.round ?? []) {
      const name = this.names.get(token);
      if (name) this.stats.add(name, this.game.id, { rounds: Number(contest), wins: Number(contest && token === winner.token), points: t.points });
    }
    this.stats.save();
    this.round = null;
  }

  status(): GameStatus {
    return {
      url: joinUrl(this.host.code),
      ready: this.host.ready,
      error: this.host.error,
      phase: this.game.phase,
      paused: this.game.paused,
      players: this.game.players.map((p) => ({
        name: nameOf(p), color: PLAYER_STYLES[p.style].color,
        score: p.score, rtt: p.rtt, local: p.token === KEYBOARD ? 'Tastatur' : p.token === BOT ? 'Computer' : '',
      })),
    };
  }

  frame(ctx: CanvasRenderingContext2D, map: RoomMap, aspect: number, size: number, seconds: number, t: number): void {
    const key = levelKey(map, aspect, size);
    if (key !== this.levelKey) {
      if (this.levelKey) this.game.setLevel(buildLevel(map, aspect, size), size);
      this.levelKey = key;
    }
    if (this.game.phase === 'lobby') this.round = null;
    else if (this.game.phase === 'countdown' && !this.round) this.game.players.forEach((p) => this.tally(p));
    this.game.update(seconds);
    this.game.events.splice(0).forEach((e) => this.react(e));
    this.particles = this.particles.filter((p) => (p.life -= seconds) > 0);
    for (const p of this.particles) {
      p.vy += 900 * seconds;
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
    }
    this.tellPhones();
    this.panels = map.panels;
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
    const color = e.player ? PLAYER_STYLES[e.player.style].color : '#ff9a5c';
    if (e.player && (e.type === 'kill' || e.type === 'star')) this.tally(e.player).points++;
    if (e.player && e.type === 'win') this.count(e.player);
    if (e.type === 'star') this.burst(e.x, e.y, 36, ['#ffe14a', '#ffffff', color], 420);
    else if (e.type === 'stomp') this.burst(e.x, e.y, 14, ['#ffffff', color], 260);
    else if (e.type === 'burn') this.burst(e.x, e.y, 26, ['#ff5a1f', '#ffb300'], 340);
    else if (e.type === 'portal') this.burst(e.x, e.y, 16, ['#c9b3ff', '#8bb8ff'], 260);
    else if (e.type === 'hit') this.burst(e.x, e.y, 8, ['#ffffff', color], 240);
    else if (e.type === 'boom') this.burst(e.x, e.y, 40, ['#ffcf4a', '#ff6a2a', '#ff3b30', '#ffffff'], 640);
    else if (e.type === 'out') this.burst(e.x, e.y, 40, [color, '#ffffff'], 520);
    else if (e.type === 'pickup') this.burst(e.x, e.y, 14, ['#ffffff', '#ffe14a'], 240);
    else if (e.type === 'win') for (let i = 0; i < 6; i++) this.burst(((i + 0.5) / 6) * this.game.level.width, 260, 40, PLAYER_STYLES.map((s) => s.color), 620);
    const buzz = { win: 300, out: 250, hit: 60, burn: 60, stomp: 60, star: 60, pickup: 30, turn: 200 }[e.type as string];
    if (buzz && e.player) this.host.send(e.player.token, { t: 'buzz', ms: buzz });
  }

  private tellPhones(): void {
    const { phase, winner, players } = this.game;
    for (const p of players) {
      if (p.token === KEYBOARD) continue;
      const style = PLAYER_STYLES[p.style];
      const words = phase === 'won' ? (winner === p ? 'Gewonnen!' : `${winner ? nameOf(winner) : 'Niemand'} gewinnt`)
        : this.game.paused ? 'Pause'
        : phase === 'lobby' ? 'Aufwärmen' : this.progress(p);
      const { game } = this;
      const waiting = phase !== 'lobby' && phase !== 'won' && (p.out || (game.id === 'tanks' && phase === 'play' && game.active !== p));
      const message: ToPhone = { t: 'you', name: nameOf(p), person: p.name, color: style.color, score: p.score, phase, text: words, pad: game.id === 'climb' ? 'jump' : 'shoot',
        labels: game.id === 'tanks' ? ['Halten zum Schießen', `Geschoss: ${SHELLS[(p as Tank).shell].name}`] : ['Schießen', 'Springen'], wait: waiting, tank: game.id === 'tanks', paused: game.paused, game: game.id };
      const now = JSON.stringify(message);
      if (this.told.get(p.token) === now) continue;
      this.told.set(p.token, now);
      this.host.send(p.token, message);
    }
  }

  private progress(p: Player): string {
    if (this.game.id === 'climb') return `${p.score} ${p.score === 1 ? 'Stern' : 'Sterne'}`;
    if (this.game.id === 'tanks') {
      const { active } = this.game;
      const own = '♥'.repeat((p as Tank).lives);
      if (!own) return 'Ausgeschieden';
      return `${own} ${active === p ? 'Du bist dran' : active ? `${nameOf(active)} ist dran` : ''}`;
    }
    const { lives, weapon, ammo } = p as Fighter;
    if (!lives) return 'Ausgeschieden';
    if (p.power) return `${'♥'.repeat(lives)} ${POWERS[p.power.id].name}`;
    return `${'♥'.repeat(lives)} ${WEAPONS[weapon].name}${Number.isFinite(ammo) ? ` ${ammo}` : ''}`;
  }

  private draw(ctx: CanvasRenderingContext2D, t: number): void {
    const { game } = this;
    const { width, height } = game.level;
    ctx.save();
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / VIRTUAL_HEIGHT);
    // Unerreichbares nur vor der Runde zeigen, solange man noch etwas ändern kann.
    drawLevel(ctx, game.level, game.size, t, game.phase === 'lobby');
    if (game.machines) {
      for (const m of game.machines.list) drawMachine(ctx, m, game.size, t);
      drawBolts(ctx, game.machines.bolts, game.size);
    }
    const panel = (id: PanelId, draw: () => void): void => onPanel(ctx, this.panels[id], width, height, draw);
    if (game.phase === 'lobby') panel('qr', () => this.drawLobby(ctx));
    if (game.id === 'climb') {
      if (game.star) drawStar(ctx, game.star.x, game.star.y, 26 * game.size, t);
      for (const p of game.players) drawPlayer(ctx, p, game.size, t);
    } else if (game.id === 'tanks') {
      drawTanks(ctx, game, t);
    } else {
      drawBattle(ctx, game, t);
      drawFighters(ctx, game, t);
    }
    for (const p of game.players) if (!p.out && p.power?.id !== 'ghost') drawPower(ctx, p, game.size);
    // Vor der Runde sieht jeder, welche Figur seine ist; danach stören Namen nur.
    if (game.phase === 'lobby' || game.phase === 'countdown') {
      for (const p of game.players) if (p.name && !p.out) text(ctx, p.name, p.x, p.y - RADIUS * game.size * 2.4, 30, PLAYER_STYLES[p.style].color);
    }
    drawParticles(ctx, this.particles);
    if (game.phase !== 'lobby') {
      panel('score', () => {
        if (game.id === 'climb') drawScores(ctx, game);
        else drawLives(ctx, game);
      });
      if (game.id === 'tanks') panel('turn', () => drawTurn(ctx, game));
    }
    panel('message', () => {
      if (game.paused) {
        text(ctx, 'Pause', 0, -30, 170);
        text(ctx, 'Weiter am Handy oder am Laptop', 0, 90, 44, '#a9d8ff');
      } else if (game.phase === 'countdown') {
        text(ctx, String(Math.ceil(game.timer)), 0, -40, 260 * (0.8 + 0.2 * (game.timer % 1)));
        text(ctx, game.id === 'climb' ? `Hol dir ${game.level.rules.stars} Sterne` : 'Der Letzte gewinnt', 0, 150, 64);
      } else if (game.phase === 'won' && game.winner) {
        const style = PLAYER_STYLES[game.winner.style];
        const words = `${nameOf(game.winner)} gewinnt!`;
        text(ctx, words, 0, 0, Math.min(150, 2000 / words.length), style.color);
      }
    });
    ctx.restore();
  }

  private drawLobby(ctx: CanvasRenderingContext2D): void {
    const s = 330;
    if (this.host.ready) {
      drawQr(ctx, joinUrl(this.host.code), -s / 2, -s / 2, s);
      text(ctx, 'Mit dem Handy scannen und mitspielen', 0, -s / 2 - 50, 48);
    } else {
      text(ctx, this.host.error || 'Verbindung wird aufgebaut …', 0, 0, 44);
    }
    text(ctx, this.game.players.length ? 'Start am Handy oder am Laptop' : 'Oder Pfeiltasten am Laptop drücken', 0, s / 2 + 50, 40, '#a9d8ff');
  }

  close(): void {
    this.stop.abort();
    this.host.close();
  }
}
