import { GAME_IDS, type GameId, type StatsRow, type Tally } from '../net/protocol';

const KEY = 'project-mapping-stats';
/** Mehr Personen merkt sich die App nicht; die am längsten nicht mehr dabei waren, fallen heraus. */
const MOST = 200;

interface Profile {
  name: string;
  /** Letzte gezählte Runde in Millisekunden seit 1970. */
  seen: number;
  games: Record<GameId, Tally>;
}

const empty = (): Record<GameId, Tally> =>
  Object.fromEntries(GAME_IDS.map((id) => [id, { rounds: 0, wins: 0, points: 0 }])) as Record<GameId, Tally>;
/** Groß- und Kleinschreibung zählen nicht: „patrick“ und „Patrick“ sind dieselbe Person. */
export const personKey = (name: string): string => name.toLocaleLowerCase('de');
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

/** Statistik je Name. Sie liegt im Browser des Laptops, nicht auf dem Handy; so zählt auch ein neues Handy weiter. */
export class Stats {
  private people = new Map<string, Profile>();

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    try {
      const saved: unknown = JSON.parse(storage.getItem(KEY) ?? '[]');
      for (const raw of Array.isArray(saved) ? saved : []) {
        if (typeof raw?.name !== 'string' || !raw.name) continue;
        const games = empty();
        for (const id of GAME_IDS) {
          const g = raw.games?.[id];
          games[id] = { rounds: count(g?.rounds), wins: count(g?.wins), points: count(g?.points) };
        }
        this.people.set(personKey(raw.name), { name: raw.name, seen: count(raw.seen), games });
      }
    } catch (error) {
      console.warn('Statistik konnte nicht gelesen werden.', error);
    }
  }

  add(name: string, game: GameId, more: Tally): void {
    const key = personKey(name);
    const p = this.people.get(key) ?? { name, seen: 0, games: empty() };
    p.name = name;
    p.seen = Date.now();
    const g = p.games[game];
    g.rounds += more.rounds;
    g.wins += more.wins;
    g.points += more.points;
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

  /** Die Besten nach Siegen; wer fragt, steht immer mit drin. */
  rows(me: string, most = 20): StatsRow[] {
    const mine = personKey(me);
    const wins = (p: Profile): number => GAME_IDS.reduce((n, id) => n + p.games[id].wins, 0);
    const rounds = (p: Profile): number => GAME_IDS.reduce((n, id) => n + p.games[id].rounds, 0);
    const sorted = [...this.people.entries()].sort(([, a], [, b]) => wins(b) - wins(a) || rounds(a) - rounds(b));
    return sorted
      .map(([key, p], i) => ({ rank: i + 1, name: p.name, me: key === mine, games: p.games }))
      .filter((row, i) => i < most || row.me);
  }
}
