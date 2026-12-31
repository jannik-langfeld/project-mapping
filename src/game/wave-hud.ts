import { nameOf, PLAYER_STYLES } from './arena';
import { FOES, TWISTS, type FoeKind } from './foes';
import { GOODS, type GoodId } from './goods';
import { onPanel, type PanelId, type Panels } from './hud';
import { ease, fit, frame, say, shine, Sprite } from './screens';
import { chip, fade, neon, poly, STYLE, type Ctx } from './style';
import { VIRTUAL_HEIGHT } from '../model';
import type { Guard, Wave } from './wave';
import { drawFoeIcon } from './wave-draw';

const CYAN = '#22e0ff';
const SOFT = '#a9c4e6';
/** Kaufen ohne Handy: eine Taste je Ware, dazu `r` für bereit. */
export const GOOD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'q', 'e'];
export const READY_KEY = 'r';

export type Title<P> = [string, (p: P) => number];
const TITLES: Title<Guard>[] = [
  ['Rettungsengel', (p) => p.run.helps],
  ['Ingenieur', (p) => p.run.traps],
  ['Vollstrecker', (p) => p.run.kills],
  ['Abrissbirne', (p) => p.run.damage],
  ['Unkaputtbar', (p) => (p.run.damage ? 1 / (1 + p.run.downs) : 0)],
];
/** Jeder bekommt einen eigenen Titel für das, worin er die anderen übertrifft. */
export function titles<P>(players: P[], list: Title<P>[]): Map<P, string> {
  const out = new Map<P, string>();
  const free = [...list];
  while (out.size < players.length && free.length) {
    let best: { p: P; t: Title<P>; lead: number } | null = null;
    for (const p of players) {
      if (out.has(p)) continue;
      for (const t of free) {
        const total = players.reduce((n, q) => n + t[1](q), 0);
        const lead = total ? t[1](p) / total : 0;
        if (!best || lead > best.lead) best = { p, t, lead };
      }
    }
    if (!best || best.lead <= 0) break;
    out.set(best.p, best.t[0]);
    free.splice(free.indexOf(best.t), 1);
  }
  return out;
}

export const waveTitles = (players: Guard[]): Map<Guard, string> => titles(players, TITLES);

/** Anzeigen von „Welle“: Reaktor, nächste Welle, Ansage, Boss und das Ergebnis. */
export class WaveHud {
  private top = new Sprite();
  private next = new Sprite();
  private call = new Sprite();
  private bossName = new Sprite();
  private result = new Sprite();
  private shop = new Sprite();
  private stage = '';
  private since = 0;

  draw(ctx: Ctx, game: Wave, panels: Panels, t: number, keyboard: Guard | null): void {
    if (game.phase === 'lobby' || game.paused) return;
    const stage = `${game.phase}${game.stage}${game.wave}`;
    if (stage !== this.stage) [this.stage, this.since] = [stage, t];
    const age = t - this.since;
    const at = (id: PanelId, draw: () => void): void => onPanel(ctx, panels[id], game.level.width, VIRTUAL_HEIGHT, () => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      draw();
    });
    at('score', () => this.drawTop(ctx, game, t));
    if (game.phase === 'won') return at('message', () => this.drawResult(ctx, game, age));
    if (game.phase !== 'play') return;
    at('turn', () => (game.stage === 'build' ? this.drawNext(ctx, game, age) : this.drawBoss(ctx, game)));
    // Die Ansage entsteht schon in der Bauzeit, unsichtbar, damit der Beginn der Welle nicht stockt.
    const calling = game.stage === 'fight' && age < 2.4;
    if (calling || (game.stage === 'build' && age < 0.1)) at('message', () => this.drawCall(ctx, game, calling ? age : -1));
    else if (game.rescue > 0) at('message', () => this.drawRescue(ctx, game, t));
    if (keyboard && game.open) at('message', () => this.drawShop(ctx, game, keyboard));
  }

  private drawTop(ctx: Ctx, game: Wave, t: number): void {
    const { reactor } = game;
    const share = Math.max(0, reactor.hp / reactor.max);
    const tone = share > 0.5 ? CYAN : share > 0.25 ? STYLE.gold : STYLE.danger;
    const left = game.phase === 'won' ? (game.saved ? 'Geschafft' : 'Vorbei') : game.stage === 'fight' ? `noch ${game.remaining}` : 'Bauzeit';
    this.top.draw(ctx, JSON.stringify([game.wave, game.waves, left, tone, game.phase]), 760, 104, (c) => {
      frame(c, -365, -40, 730, 80, tone, 16);
      say(c, 'WELLE', -340, -16, 20, SOFT, 'left');
      say(c, `${game.wave}/${game.waves}`, -340, 13, 36, '#fff', 'left');
      say(c, 'REAKTOR', -215, -18, 18, SOFT, 'left');
      say(c, left, 340, 2, 28, '#fff', 'right');
      neon(c, chip(-217, -2, 404, 26, 6), fade(tone, 0.6), 1.6, false);
    });
    ctx.fillStyle = share > 0.25 || Math.sin(t * 12) > 0 ? tone : '#ffffff';
    ctx.fillRect(-212, 3, 394 * share, 16);
  }

  private drawNext(ctx: Ctx, game: Wave, age: number): void {
    const { plan } = game;
    const amount = new Map<FoeKind, number>();
    for (const { kind } of plan.kinds) amount.set(kind, (amount.get(kind) ?? 0) + 1);
    const list = [...amount].sort((a, b) => FOES[b[0]].cost - FOES[a[0]].cost);
    const secs = Math.max(0, Math.ceil(game.left));
    const twist = plan.twist ? TWISTS[plan.twist] : null;
    const tone = plan.boss ? STYLE.danger : twist ? STYLE.gold : CYAN;
    const ready = game.players.filter((p) => p.ready).length;
    ctx.translate(0, 24 - (1 - ease(age * 3)) * 60);
    ctx.globalAlpha = ease(age * 3);
    this.next.draw(ctx, JSON.stringify([game.wave, list, plan.twist, ready, game.players.length]), 760, 160, (c) => {
      frame(c, -365, -62, 730, 124, tone, 18);
      const words = plan.boss ? `Boss: ${FOES[plan.boss].name}` : twist ? `${twist.name}: ${twist.text}` : `Welle ${game.wave} kommt`;
      say(c, words, -342, -38, fit(c, words, 28, 500), tone, 'left');
      say(c, `${ready}/${game.players.length} bereit`, 342, 42, 21, SOFT, 'right');
      let x = -315;
      for (const [kind, n] of list) {
        drawFoeIcon(c, kind, x, 16, kind === 'core' || kind === 'warden' ? 0.32 : kind === 'brute' ? 0.52 : 0.74);
        say(c, `×${n}`, x + 30, 32, 24, '#fff', 'left');
        x += 96;
      }
    });
    say(ctx, String(secs), 340, -14, 58, secs <= 5 ? STYLE.danger : '#fff', 'right');
    ctx.globalAlpha = 1;
  }

  private drawBoss(ctx: Ctx, game: Wave): void {
    const { boss } = game;
    if (!boss) return;
    const { name, color } = FOES[boss.kind];
    ctx.translate(0, 14);
    this.bossName.draw(ctx, name, 900, 90, (c) => {
      frame(c, -430, -36, 860, 72, color, 14);
      say(c, name.toUpperCase(), 0, -14, 26, color);
    });
    ctx.fillStyle = 'rgba(40,16,26,.9)';
    ctx.fillRect(-405, 6, 810, 18);
    ctx.fillStyle = boss.flash > 0 ? '#ffffff' : color;
    ctx.fillRect(-405, 6, 810 * Math.max(0, boss.hp / boss.max), 18);
  }

  private drawCall(ctx: Ctx, game: Wave, age: number): void {
    const { plan, wave, waves } = game;
    const twist = plan.twist ? TWISTS[plan.twist] : null;
    const tone = plan.boss ? STYLE.danger : twist ? STYLE.gold : CYAN;
    const come = ease(age * 4);
    ctx.save();
    ctx.globalAlpha = age < 0 ? 0 : Math.min(come, Math.max(0, (2.4 - age) * 2.5));
    ctx.translate(age < 0 ? 0 : (1 - come) * -300 + Math.max(0, age - 2) * 500, -40);
    this.call.draw(ctx, JSON.stringify([wave, plan.twist, plan.boss]), 1000, 330, (c, k) => {
      for (const s of [-1, 1]) {
        c.fillStyle = fade(tone, 0.8);
        c.fill(poly([s * 60, 62, s * 440, 62, s * 420, 70, s * 60, 70]));
      }
      const words = plan.boss ? FOES[plan.boss].name.toUpperCase() : wave === waves ? 'LETZTE WELLE' : `WELLE ${wave}`;
      shine(c, words, 0, -20, fit(c, words, 140, 860), tone, k);
      say(c, plan.boss ? 'Triff den Kern, wenn er gelb leuchtet' : twist ? `${twist.name}: ${twist.text}` : 'Beschützt den Reaktor', 0, 106, 38, SOFT);
    });
    ctx.restore();
  }

  private drawRescue(ctx: Ctx, game: Wave, t: number): void {
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 10);
    say(ctx, 'NOTSTROM', 0, -30, 96, STYLE.danger);
    say(ctx, game.reactor.hp > game.reactor.max * 0.25 ? 'Der Reaktor holt euch zurück' : 'Der Reaktor ist zu schwach', 0, 46, 36, '#fff');
    ctx.globalAlpha = 1;
  }

  /** Der Laden an der Wand, nur wenn jemand ohne Handy an der Tastatur spielt. */
  private drawShop(ctx: Ctx, game: Wave, p: Guard): void {
    const offers = game.offers(p);
    ctx.translate(0, 40);
    this.shop.draw(ctx, JSON.stringify([offers, p.money, p.carry, p.ready]), 1000, 330, (c) => {
      frame(c, -480, -150, 960, 300, PLAYER_STYLES[p.style].color, 20);
      say(c, `Schrott ${p.money}`, -455, -120, 28, '#fff', 'left');
      say(c, p.carry ? 'X stellt die Falle auf' : `${READY_KEY.toUpperCase()} = ${p.ready ? 'doch nicht bereit' : 'bereit'}`, 455, -120, 26, SOFT, 'right');
      offers.forEach((o, i) => {
        const good = GOODS[i];
        const [x, y] = [-455 + Math.floor(i / 4) * 306, -78 + (i % 4) * 56];
        const on = o.state === 'ok';
        c.globalAlpha = on || o.state === 'own' ? 1 : 0.42;
        c.fillStyle = fade(good.color, 0.16);
        c.fill(chip(x, y, 296, 48, 8));
        say(c, GOOD_KEYS[i].toUpperCase(), x + 22, y + 25, 26, good.color);
        say(c, good.name, x + 44, y + 25, fit(c, good.name, 23, 170), '#fff', 'left');
        say(c, o.state === 'own' ? 'deins' : o.state === 'full' ? 'voll' : String(o.price), x + 284, y + 25, 23, on ? STYLE.gold : SOFT, 'right');
        c.globalAlpha = 1;
      });
    });
  }

  private drawResult(ctx: Ctx, game: Wave, age: number): void {
    const tone = game.saved ? STYLE.heal : STYLE.danger;
    const k = ease(age * 2);
    ctx.globalAlpha = k;
    ctx.translate(0, 30 + (1 - k) * 60);
    this.result.draw(ctx, `${game.saved}${game.cleared}`, 1160, 660, (c, scale) => {
      frame(c, -560, -310, 1120, 620, tone, 34);
      shine(c, game.saved ? 'REAKTOR GERETTET' : 'REAKTOR VERLOREN', 0, -232, 92, tone, scale);
      say(c, game.saved ? `Alle ${game.waves} Wellen überstanden` : `${game.cleared} von ${game.waves} Wellen geschafft`, 0, -160, 34, SOFT);
      const heads: [string, number][] = [['Kills', 40], ['Schaden', 210], ['Fallen', 345], ['Geholfen', 508]];
      for (const [words, x] of heads) say(c, words, x, -108, 22, SOFT, 'right');
      const names = waveTitles(game.players);
      const best = Math.max(1, ...game.players.map((p) => p.run.kills));
      [...game.players].sort((a, b) => b.run.kills - a.run.kills).forEach((p, i) => {
        const { color } = PLAYER_STYLES[p.style];
        const y = -84 + i * 90;
        const row = chip(-535, y, 1070, 80, 12);
        c.fillStyle = fade(color, 0.14);
        c.fill(row);
        c.strokeStyle = fade(color, 0.7);
        c.lineWidth = 2;
        c.stroke(row);
        say(c, nameOf(p), -510, y + 28, fit(c, nameOf(p), 36, 400), color, 'left');
        say(c, names.get(p) ?? '', -510, y + 58, 22, '#fff', 'left');
        const values = [p.run.kills, Math.round(p.run.damage), p.run.traps, p.run.helps];
        values.forEach((v, j) => say(c, v.toLocaleString('de'), heads[j][1], y + 38, 34, '#fff', 'right'));
        c.fillStyle = color;
        c.fillRect(-523, y + 75, (1046 * p.run.kills) / best, 5);
      });
    });
    ctx.globalAlpha = 1;
  }
}
export const goodForKey = (key: string): GoodId | null => GOODS[GOOD_KEYS.indexOf(key)]?.id ?? null;
