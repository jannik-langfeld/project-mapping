import { BOT, nameOf, PLAYER_STYLES, RADIUS, type GameEvent, type Player } from './arena';
import { Bash, type Basher } from './bash';
import { drawArena, drawBash } from './bash-draw';
import { BashHud } from './bash-hud';
import { Brawl, WEAPONS, type Fighter } from './brawl';
import { Climb } from './climb';
import { drawBattle, drawFighters, drawLevel, drawParticles, drawPlayer, drawStar, drawTanks, type Particle } from './draw';
import { drawBolts, drawMachine, drawPower } from './gear';
import { defaultPanels } from './hud';
import { buildLevel, levelKey, type Level } from './level';
import { POWERS } from './machines';
import { Screens } from './screens';
import type { SkinId } from './skins';
import { personKey, Stats } from './stats';
import { text } from './text';
import { SHELLS, Tanks, type Tank } from './tanks';
import { Wave, type Guard } from './wave';
import { drawWave } from './wave-draw';
import { goodForKey, GOOD_KEYS, READY_KEY, WaveHud } from './wave-hud';
import { GUNS, TRAPS } from './goods';
import { VIRTUAL_HEIGHT, type RoomMap } from '../model';
import { Host } from '../net/host';
import { joinUrl, NAME_LENGTH, type Board, type GameId, type Phase, type PhoneAction, type RoundAction, type ToPhone } from '../net/protocol';

export type { GameId };
type Game = Climb | Brawl | Tanks | Wave | Bash;
const create = (id: GameId, level: Level, size: number): Game =>
  id === 'climb' ? new Climb(level, size) : id === 'brawl' ? new Brawl(level, size) : id === 'wave' ? new Wave(level, size) : id === 'bash' ? new Bash(level, size) : new Tanks(level, size);

export interface GameStatus {
  url: string;
  ready: boolean;
  error: string;
  phase: Phase;
  paused: boolean;
  players: { name: string; color: string; score: number; rtt: number; local: string }[];
}

const MOST_SPARKS = 260;
const KEYBOARD = 'keyboard';
export const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'w', 'x', ...GOOD_KEYS, READY_KEY];

/** Ein laufendes Spiel im Beamerfenster. Hier kommen die Handys direkt an, ohne Umweg über das Bedienfenster. */
export class GameSession {
  private game: Game;
  private host: Host;
  private particles: Particle[] = [];
  private levelKey = '';
  private panels = defaultPanels();
  private screens = new Screens();
  private waveHud = new WaveHud();
  private bashHud = new BashHud();
  /** Das unveränderte Level; einzelne Spiele bauen es für sich um. */
  private level: Level;
  private told = new Map<string, string>();
  private keys = new Set<string>();
  /** Namen je Handy, auch über einen Verbindungsabbruch hinweg. */
  private names = new Map<string, string>();
  private skins = new Map<string, SkinId>();
  private stats = new Stats();
  /** Bestenliste auf der Wand, bis die Zeit um ist oder die Runde beginnt. */
  private hall: { board: Board; left: number } | null = null;
  private keyJumps = 0;
  private keyShots = 0;
  private stop = new AbortController();

  constructor(map: RoomMap, aspect: number, size: number, id: GameId, private choose: (id: GameId) => void = () => undefined) {
    this.level = buildLevel(map, aspect, size);
    this.game = create(id, this.level, size);
    this.host = new Host({
      join: (token) => {
        const p = this.game.join(token);
        if (p) Object.assign(p, { name: this.names.get(token) ?? '', skin: this.skins.get(token) ?? p.skin });
        return p !== null;
      },
      leave: (token) => {
        this.game.leave(token);
        this.told.delete(token);
        this.told.delete(`shop ${token}`);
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
    const { players, size } = this.game;
    this.game = create(id, this.level, size);
    for (const p of players) {
      const next = p.token === BOT ? null : this.game.join(p.token);
      if (next) Object.assign(next, { name: p.name, skin: p.skin });
    }
    this.particles = [];
    this.told.clear();
  }

  key(name: string, down: boolean, repeat: boolean): void {
    if (!GAME_KEYS.includes(name) || repeat) return;
    // Tasten für den Laden gibt es nur in „Welle“, sonst brächten sie eine Figur ins Spiel.
    if (name === READY_KEY || GOOD_KEYS.includes(name)) {
      const good = goodForKey(name);
      if (down && this.game.id === 'wave') good ? this.game.buy(KEYBOARD, good) : this.game.ready(KEYBOARD);
      return;
    }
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
    if (m.t === 'name') this.rename(token, m);
    else if (m.t === 'skin') this.dress(token, m.id);
    else if (m.t === 'stats') this.host.send(token, { t: 'stats', board: this.stats.board(this.names.get(token)) });
    else if (m.t === 'buy') { if (this.game.id === 'wave') this.game.buy(token, m.id); }
    else if (m.t === 'ready') { if (this.game.id === 'wave') this.game.ready(token); }
    else if (m.t === 'hall') this.hall = this.hall ? null : { board: this.stats.board('', 5), left: 25 };
    // Ein anderes Spiel gibt es nur zwischen den Runden, sonst wäre die Runde der anderen weg.
    else if (m.t === 'game') { if (this.game.phase === 'lobby') this.choose(m.id); }
    else this.act(m.t);
  }

  /** Zwei gleichzeitige Mitspieler mit demselben Namen bekommen eine Nummer, damit sich ihre Statistik nicht mischt. */
  private rename(token: string, { name: wish, skin, sure }: Extract<PhoneAction, { t: 'name' }>): void {
    const taken = new Set(this.game.players.filter((p) => p.token !== token && p.name).map((p) => personKey(p.name)));
    let name = wish;
    for (let i = 2; taken.has(personKey(name)); i++) name = `${wish.slice(0, NAME_LENGTH - 2).trim()} ${i}`;
    this.names.set(token, name);
    // Den Namen schickt jede neue Verbindung zuerst; sie kennt den Stand noch nicht, auch wenn er gleich geblieben ist.
    this.told.delete(token);
    this.told.delete(`shop ${token}`);
    const p = this.game.players.find((q) => q.token === token);
    if (p) p.name = name;
    this.dress(token, (sure && skin) || this.stats.skinOf(name) || skin || this.skins.get(token) || 'soldier');
  }

  /** Nur das Aussehen ändert sich, deshalb geht das auch mitten in der Runde. */
  private dress(token: string, skin: SkinId): void {
    this.skins.set(token, skin);
    const p = this.game.players.find((q) => q.token === token);
    if (p) p.skin = skin;
    const name = this.names.get(token);
    if (name) this.stats.wear(name, skin);
  }

  /** Runde zu Ende gespielt. Abgebrochene Runden kommen hier nie an. */
  private count(winner: Player | null): void {
    const { marks, id, players, coop } = this.game;
    const people = [...marks.keys()].filter((t) => t !== BOT);
    for (const token of people) {
      const name = this.names.get(token);
      if (!name) continue;
      this.stats.add(name, id, {
        won: coop ? winner !== null : token === winner?.token, rivals: people.length - 1, contest: coop || marks.size > 1, coop, marks: marks.get(token)!,
        style: players.find((p) => p.token === token)?.style ?? 0,
      });
    }
    this.stats.save();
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
      if (this.levelKey) this.game.setLevel((this.level = buildLevel(map, aspect, size)), size);
      this.levelKey = key;
    }
    if (this.hall && ((this.hall.left -= seconds) <= 0 || this.game.phase !== 'lobby')) this.hall = null;
    this.game.update(seconds);
    this.game.events.splice(0).forEach((e) => this.react(e));
    this.particles = this.particles.filter((p) => (p.life -= seconds) > 0);
    for (const p of this.particles) {
      p.vy += 900 * seconds;
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
    }
    this.tellPhones();
    if (this.game.id === 'wave') this.tellShop(this.game);
    this.panels = map.panels;
    this.draw(ctx, t);
  }

  private burst(x: number, y: number, n: number, colors: string[], speed: number): void {
    // Bei einem ganzen Schwarm reicht weniger je Knall, sonst kostet das Feuerwerk die Bildrate.
    n = Math.min(n, Math.max(2, Math.round((MOST_SPARKS - this.particles.length) / 4)));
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
    if (e.type === 'win') this.count(e.player);
    if (e.type === 'star') this.burst(e.x, e.y, 36, ['#ffe14a', '#ffffff', color], 420);
    else if (e.type === 'stomp') this.burst(e.x, e.y, 14, ['#ffffff', color], 260);
    else if (e.type === 'burn') this.burst(e.x, e.y, 26, ['#ff5a1f', '#ffb300'], 340);
    else if (e.type === 'portal') this.burst(e.x, e.y, 16, ['#c9b3ff', '#8bb8ff'], 260);
    else if (e.type === 'hit') this.burst(e.x, e.y, 8, ['#ffffff', color], 240);
    else if (e.type === 'boom') this.burst(e.x, e.y, 40, ['#ffcf4a', '#ff6a2a', '#ff3b30', '#ffffff'], 640);
    else if (e.type === 'out') this.burst(e.x, e.y, 40, [color, '#ffffff'], 520);
    else if (e.type === 'pickup') this.burst(e.x, e.y, 14, ['#ffffff', '#ffe14a'], 240);
    else if (e.type === 'wreck') this.burst(e.x, e.y, 9, ['#ffb060', '#ffffff', '#ff5a5a'], 380);
    else if (e.type === 'zap') this.burst(e.x, e.y, 3, ['#7fe9ff', '#ffffff'], 220);
    else if (e.type === 'block') this.burst(e.x, e.y, 3, ['#b48cff', '#ffffff'], 260);
    else if (e.type === 'build' || e.type === 'revive') this.burst(e.x, e.y, 18, [color, '#ffffff'], 300);
    else if (e.type === 'smash') this.burst(e.x, e.y, 24, ['#ffffff', color, '#ffcf4a'], 560);
    else if (e.type === 'crash') this.burst(e.x, e.y, 9, ['#bfe4ff', '#ffffff'], 340);
    else if (e.type === 'slam') this.burst(e.x, e.y, 14, ['#ffffff', color], 360);
    else if (e.type === 'snap') this.burst(e.x, e.y, 8, ['#3fa9ff', '#a5d6ff', '#ffffff'], 300);
    else if (e.type === 'alarm') this.burst(e.x, e.y, 8, ['#ff3b30', '#ffcf4a'], 300);
    else if (e.type === 'win' && (e.player || !this.game.coop)) for (let i = 0; i < 6; i++) this.burst(((i + 0.5) / 6) * this.game.level.width, 260, 40, PLAYER_STYLES.map((s) => s.color), 620);
    const buzz = { win: 300, out: 250, hit: 60, smash: 130, slam: 40, rope: 20, burn: 60, stomp: 60, star: 60, pickup: 30, build: 40, revive: 120, turn: 200 }[e.type as string];
    if (buzz && e.player) this.host.send(e.player.token, { t: 'buzz', ms: buzz });
  }

  private tellPhones(): void {
    const { phase, winner, players } = this.game;
    for (const p of players) {
      if (p.token === KEYBOARD) continue;
      const style = PLAYER_STYLES[p.style];
      const words = phase === 'won' && this.game.id === 'wave' ? (this.game.saved ? 'Reaktor gerettet!' : `Reaktor verloren in Welle ${this.game.wave}`) : phase === 'won' ? (winner === p ? 'Gewonnen!' : `${winner ? nameOf(winner) : 'Niemand'} gewinnt`)
        : this.game.paused ? 'Pause'
        : phase === 'lobby' ? (this.game.id === 'bash' ? 'Aufwärmen · Schlag halten wirft den Haken' : 'Aufwärmen') : this.progress(p);
      const { game } = this;
      const waiting = phase !== 'lobby' && phase !== 'won' && (p.out || (game.id === 'tanks' && phase === 'play' && game.active !== p));
      const message: ToPhone = { t: 'you', name: nameOf(p), person: p.name, color: style.color, skin: p.skin, score: p.score, phase, text: words, pad: game.id === 'climb' ? 'jump' : 'shoot',
        labels: game.id === 'tanks' ? ['Halten zum Schießen', `Geschoss: ${SHELLS[(p as Tank).shell].name}`] : [game.id === 'wave' && (p as Guard).carry ? 'Aufstellen' : game.id === 'bash' ? 'Schlag · halten: Haken' : 'Schießen', 'Springen'], wait: waiting, tank: game.id === 'tanks', paused: game.paused, game: game.id };
      const now = JSON.stringify(message);
      if (this.told.get(p.token) === now) continue;
      this.told.set(p.token, now);
      this.host.send(p.token, message);
    }
  }

  /** Der Laden am Handy bekommt nur dann Post, wenn sich etwas geändert hat. */
  private tellShop(game: Wave): void {
    for (const p of game.players) {
      if (p.token === KEYBOARD) continue;
      const message: ToPhone = game.open
        ? { t: 'shop', open: true, left: Math.ceil(game.left), wave: game.wave, money: p.money, ready: p.ready, carry: p.carry !== null, offers: game.offers(p) }
        : { t: 'shop', open: false, left: 0, wave: game.wave, money: 0, ready: false, carry: false, offers: [] };
      const now = JSON.stringify(message);
      const key = `shop ${p.token}`;
      if (this.told.get(key) === now) continue;
      this.told.set(key, now);
      this.host.send(p.token, message);
    }
  }

  private progress(p: Player): string {
    if (this.game.id === 'wave') {
      const g = p as Guard;
      if (g.down > 0) return 'Am Boden! Ein Mitspieler kann dir aufhelfen';
      if (g.out) return 'Ausgefallen bis zur nächsten Welle';
      if (g.carry) return `${TRAPS[g.carry].name} in der Hand, stell sie auf`;
      return `Welle ${this.game.wave} · ${GUNS[g.gun].name} · ${g.money} Schrott`;
    }
    if (this.game.id === 'bash') {
      const b = p as Basher;
      if (!b.lives) return 'Ausgeschieden';
      return `${'♥'.repeat(b.lives)} ${Math.round(b.heat)} %${b.hammer ? ` · Hammer ${b.hammer}×` : ''}`;
    }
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
    const { width } = game.level;
    ctx.save();
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / VIRTUAL_HEIGHT);
    // Unerreichbares nur vor der Runde zeigen, solange man noch etwas ändern kann.
    drawLevel(ctx, game.id === 'bash' ? game.scene : game.level, game.size, t, game.phase === 'lobby');
    if (game.machines) {
      for (const m of game.machines.list) if (m.type !== 'reactor') drawMachine(ctx, m, game.size, t);
      drawBolts(ctx, game.machines.bolts, game.size);
    }
    if (game.id === 'bash') drawArena(ctx, game, t);
    this.screens.lobby(ctx, game, this.panels, { url: joinUrl(this.host.code), ready: this.host.ready, error: this.host.error }, t, this.hall !== null);
    if (game.id === 'climb') {
      if (game.star) drawStar(ctx, game.star.x, game.star.y, 26 * game.size, t);
      for (const p of game.players) drawPlayer(ctx, p, game.size, t);
    } else if (game.id === 'tanks') {
      drawTanks(ctx, game, t);
    } else if (game.id === 'wave') {
      drawWave(ctx, game, t);
    } else if (game.id === 'bash') {
      drawBash(ctx, game, t);
    } else {
      drawBattle(ctx, game, t);
      drawFighters(ctx, game, t);
    }
    for (const p of game.players) if (!p.out && p.power?.id !== 'ghost') drawPower(ctx, p, game.size);
    // Vor der Runde sieht jeder, welche Figur seine ist; danach stören Namen nur.
    if (game.phase === 'lobby' || game.phase === 'countdown') {
      for (const p of game.players) if (p.name && !p.out) text(ctx, p.name, p.x, p.y - RADIUS * game.size * 2.75, 30, PLAYER_STYLES[p.style].color);
    }
    drawParticles(ctx, this.particles);
    this.screens.over(ctx, game, this.panels, t, this.hall?.board);
    if (game.id === 'wave') this.waveHud.draw(ctx, game, this.panels, t, game.players.find((p) => p.token === KEYBOARD) ?? null);
    if (game.id === 'bash') this.bashHud.draw(ctx, game, this.panels, t, this.hall !== null);
    ctx.restore();
  }

  close(): void {
    this.stop.abort();
    this.host.close();
  }
}
