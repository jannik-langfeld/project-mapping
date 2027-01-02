import { readSkin, type SkinId } from './skins';
import { GAME_IDS, GAME_STATS, type Board, type BoardRow, type GameId, type StatDef } from '../net/protocol';

const KEY = 'project-mapping-stats';
/** Mehr Personen merkt sich die App nicht; die am längsten nicht mehr dabei waren, fallen heraus. */
const MOST = 200;

interface Tally { score: number; rounds: number; wins: number; values: Record<string, number> }
interface Profile {
  name: string;
  /** Zuletzt dabei, in Millisekunden seit 1970. */
  seen: number;
  /** Zuletzt gespielte Farbe. */
  style: number;
  /** Gewählte Figur. */
  skin?: SkinId;
  games: Record<GameId, Tally>;
}
export interface RoundResult {
  won: boolean;
  /** Menschliche Gegner und ob überhaupt jemand dagegenhielt, etwa der Computer. */
  rivals: number;
  contest: boolean;
  /** Gemeinsam gegen Maschinen, siehe `Arena.coop`. */
  coop?: boolean;
  style: number;
  /** Mit `Arena.mark` gemeldete Werte. */
  marks: Record<string, number>;
}

const tally = (): Tally => ({ score: 0, rounds: 0, wins: 0, values: {} });
const byGame = <T>(make: (id: GameId) => T): Record<GameId, T> => Object.fromEntries(GAME_IDS.map((id) => [id, make(id)])) as Record<GameId, T>;
/** Groß- und Kleinschreibung zählen nicht: „patrick“ und „Patrick“ sind dieselbe Person. */
export const personKey = (name: string): string => name.toLocaleLowerCase('de');
const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
const count = (v: unknown): number => Math.floor(amount(v));
const better = (def: StatDef, a: number, b: number): boolean => (def.mode === 'min' ? a < b : a > b);

/**
 * Ranglistenpunkte: Mitspielen gibt einen, ein Sieg zwei weitere je menschlichem Gegner.
 * Gemeinsam gegen Maschinen gibt es einen, bei Erfolg drei, egal zu wievielt.
 * Gegen den Computer zählt nur der Sieg, mit einem Punkt, sonst könnte man sich allein hochspielen.
 */
export const scoreOf = (r: Pick<RoundResult, 'won' | 'rivals' | 'contest' | 'coop'>): number =>
  r.coop ? (r.won ? 3 : 1) : r.rivals > 0 ? 1 + (r.won ? 2 * r.rivals : 0) : r.contest && r.won ? 1 : 0;

function readTally(raw: Record<string, unknown> | undefined, id: GameId): Tally {
  const [rounds, wins] = [count(raw?.rounds), count(raw?.wins)];
  const values: Record<string, number> = {};
  const saved = (raw?.values ?? {}) as Record<string, unknown>;
  for (const { key } of GAME_STATS[id]) if (amount(saved[key]) > 0) values[key] = amount(saved[key]);
  // Die erste Fassung kannte je Spiel nur `points` und keine Ranglistenpunkte.
  const old = count(raw?.points);
  if (old && !raw?.values) values[GAME_STATS[id][0].key] = old;
  return { rounds, wins, score: raw?.score === undefined ? rounds + 2 * wins : count(raw.score), values };
}

/** Statistik je Name. Sie liegt im Browser des Laptops, nicht auf dem Handy; so zählt auch ein neues Handy weiter. */
export class Stats {
  private people = new Map<string, Profile>();

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    try {
      const saved: unknown = JSON.parse(storage.getItem(KEY) ?? '[]');
      for (const raw of Array.isArray(saved) ? saved : []) {
        if (typeof raw?.name !== 'string' || !raw.name) continue;
        this.people.set(personKey(raw.name), { name: raw.name, seen: count(raw.seen), style: count(raw.style) % 4, skin: readSkin(raw.skin) ?? undefined, games: byGame((id) => readTally(raw.games?.[id], id)) });
      }
    } catch (error) {
      console.warn('Statistik konnte nicht gelesen werden.', error);
    }
  }

  skinOf(name: string): SkinId | null { return this.people.get(personKey(name))?.skin ?? null; }
  /** Merkt sich die Figur zum Namen, auch wenn die Person noch keine Runde gespielt hat. */
  wear(name: string, skin: SkinId): void {
    const key = personKey(name);
    const p = this.people.get(key) ?? { name, seen: 0, style: 0, games: byGame(tally) };
    if (p.skin === skin) return;
    this.people.set(key, Object.assign(p, { skin, seen: Date.now() }));
    this.save();
  }

  add(name: string, game: GameId, round: RoundResult): void {
    const key = personKey(name);
    const p = this.people.get(key) ?? { name, seen: 0, style: 0, games: byGame(tally) };
    Object.assign(p, { name, seen: Date.now(), style: round.style });
    const g = p.games[game];
    g.score += scoreOf(round);
    // Allein ohne Gegner zählen nur die Werte, denn ein Sieg wäre geschenkt.
    g.rounds += Number(round.contest);
    g.wins += Number(round.contest && round.won);
    for (const def of GAME_STATS[game]) {
      const value = round.marks[def.from ?? def.key];
      if (!value) continue;
      const before = g.values[def.key];
      if (def.mode === 'sum') g.values[def.key] = (before ?? 0) + value;
      else if (before === undefined || better(def, value, before)) g.values[def.key] = value;
    }
    this.people.set(key, p);
  }

  save(): void {
    const all = [...this.people.values()].sort((a, b) => b.seen - a.seen).slice(0, MOST);
    try {
      this.storage.setItem(KEY, JSON.stringify(all));
    } catch (error) {
      console.warn('Statistik konnte nicht gespeichert werden.', error);
    }
  }

  /** Die Besten gesamt und je Spiel; wer fragt, steht mit seinem echten Rang immer mit drin. */
  board(me = '', most = 8): Board {
    const mine = personKey(me);
    const people = [...this.people.entries()];
    const rank = (pick: (p: Profile) => Tally): BoardRow[] => people
      .map(([key, p]) => ({ rank: 0, name: p.name, me: key === mine, style: p.style, skin: p.skin ?? 'soldier', ...pick(p) }))
      .filter((r) => r.rounds > 0 || Object.keys(r.values).length > 0)
      .sort((a, b) => b.score - a.score || b.wins - a.wins || a.rounds - b.rounds)
      .map((r, i) => ({ ...r, rank: i + 1 }))
      .filter((r) => r.rank <= most || r.me);
    const total = (p: Profile): Tally => GAME_IDS.reduce((t, id) => {
      const g = p.games[id];
      return { score: t.score + g.score, rounds: t.rounds + g.rounds, wins: t.wins + g.wins, values: { ...t.values, ...(Object.keys(g.values).length ? { games: 1 } : {}) } };
    }, tally());
    const records = GAME_IDS.flatMap((game) => GAME_STATS[game].flatMap((def) => {
      const best = people.map(([, p]) => ({ game, key: def.key, name: p.name, style: p.style, value: p.games[game].values[def.key] }))
        .filter((r) => r.value !== undefined)
        .reduce<{ game: GameId; key: string; name: string; style: number; value: number } | null>((a, b) => (!a || better(def, b.value, a.value) ? b : a), null);
      return best ? [best] : [];
    }));
    return { all: rank(total), games: byGame((id) => rank((p) => p.games[id])), records };
  }
}

/** Wert so, wie er angezeigt wird, etwa `2,4 s`. */
export const showValue = (def: StatDef, value: number): string =>
  `${value.toLocaleString('de', { maximumFractionDigits: 1 })}${def.unit ? ` ${def.unit}` : ''}`;
