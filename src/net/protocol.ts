import { GOODS, type GoodId, type Offer } from '../game/goods';
import { readSkin, type SkinId } from '../game/skins';
import type { Vec2 } from '../geometry';
import { ALL_STEPS } from '../scan/stripes';

/** Was das Handy schickt. Der ganze Zustand steckt in jeder Nachricht, ein verlorenes Paket schadet also nicht. */
export interface PhoneInput {
  t: 'in';
  /** Laufende Nummer; ältere Pakete werden verworfen. */
  n: number;
  /** Laufrichtung von -1 bis 1. */
  x: number;
  /** Sprungtaste gehalten. */
  j: 0 | 1;
  /** Zahl der bisherigen Sprünge, damit auch ein kurzer Tipp nie verloren geht. */
  c: number;
  /** Zielen nach oben (-1) bis unten (1). */
  a: number;
  /** Schießknopf gehalten und Zahl der bisherigen Schüsse. */
  f: 0 | 1;
  s: number;
  /** Zielrichtung frei in alle Richtungen, 0 ohne Zielen. Nur Controller 2 und 3. */
  d: [number, number] | 0;
  /** Benutzter Controller. */
  k: ControllerId;
  /** Zuletzt gemessene Laufzeit hin und zurück in Millisekunden. */
  r: number;
}
export interface PhonePing { t: 'ping'; at: number }
/** Steuerung der Runde vom Menü am Handy aus. Jeder Mitspieler darf das. */
export type RoundAction = 'start' | 'pause' | 'resume' | 'end';
export type PhoneAction = { t: RoundAction } | { t: 'game'; id: GameId } | { t: 'skin'; id: SkinId } | { t: 'buy'; id: GoodId } | { t: 'ready' } | { t: 'stats' }
  /** `sure`: Die Figur gilt. Sonst ist sie nur ein Vorschlag, falls der Laptop zum Namen keine kennt. */
  | { t: 'name'; name: string; skin?: SkinId; sure?: boolean }
  /** Bestenliste für eine Weile auf der Wand zeigen. */
  | { t: 'hall' };
/** Handy-Scan: Streifenmuster anfordern (-1 beendet), Umriss auf der Wand zeigen, Fläche übernehmen. */
export type FromScan = { t: 'pattern'; n: number } | { t: 'outline'; p: Vec2[] | null } | { t: 'surface'; p: Vec2[] };
export type FromPhone = PhoneInput | PhonePing | PhoneAction | FromScan;

export type ToPhone =
  | { t: 'pong'; at: number }
  /** `person` ist der vergebene Name, bei Doppelten mit Nummer; das Handy merkt ihn sich. */
  | { t: 'you'; name: string; person: string; color: string; skin: SkinId; score: number; phase: Phase; text: string; pad: Pad; labels: [string, string]; wait: boolean; tank: boolean; paused: boolean; game: GameId }
  | { t: 'stats'; board: Board }
  /** Laden in der Bauzeit von „Welle“; `left` sind Sekunden bis zur nächsten Welle. */
  | { t: 'shop'; open: boolean; left: number; wave: number; money: number; ready: boolean; carry: boolean; offers: Offer[] }
  /** Dieselbe Person spielt in einem anderen Tab weiter. */
  | { t: 'replaced' }
  | { t: 'full' }
  | { t: 'buzz'; ms: number }
  /** Handy-Scan: Muster `n` ist jetzt im Bild; Fläche ist angekommen. */
  | { t: 'shown'; n: number; aspect: number }
  | { t: 'saved' };

/** 1: ein Joystick und Knöpfe, 2: zwei Joysticks, 3: Kippen zum Laufen. */
export type ControllerId = 1 | 2 | 3;
/** Aufteilung auf dem Handy: hochkant mit Wischen oder quer mit Joystick und Schießknopf. */
export type Pad = 'jump' | 'shoot';
export type Phase = 'lobby' | 'countdown' | 'play' | 'won';

export const GAME_IDS = ['climb', 'brawl', 'tanks', 'wave', 'bash'] as const;
export type GameId = (typeof GAME_IDS)[number];
export const GAME_NAMES: Record<GameId, string> = { climb: 'Regalklettern', brawl: 'Möbelkrieg', tanks: 'Panzerschlacht', wave: 'Welle', bash: 'Abrissparty' };

/** Ein Wert, den ein Spiel je Runde mit `Arena.mark` meldet und der in Rangliste und Rekorden auftaucht. */
export interface StatDef {
  key: string;
  /** Überschrift beim Rekord. */
  record: string;
  /** Kurze Spaltenüberschrift; ohne sie erscheint der Wert nur als Rekord. */
  column?: string;
  /** Über alle Runden zusammenzählen oder die beste Runde behalten; bei `min` ist weniger besser. */
  mode: 'sum' | 'max' | 'min';
  /** Gemeldeter Wert, falls er anders heißt als `key`. */
  from?: string;
  unit?: string;
}
/** Neues Spiel: hier seine Werte eintragen, im Spiel mit `mark` melden. Speichern, Ranglisten und Rekorde entstehen daraus von selbst. */
export const GAME_STATS: Record<GameId, StatDef[]> = {
  climb: [
    { key: 'stars', record: 'Meiste Sterne', column: 'Sterne', mode: 'sum' },
    { key: 'pace', record: 'Schnellster Sieg, je Stern', mode: 'min', unit: 's' },
  ],
  brawl: [
    { key: 'kills', record: 'Meiste Kills', column: 'Kills', mode: 'sum' },
    { key: 'best', from: 'kills', record: 'Meiste Kills in einer Runde', column: 'Rekord', mode: 'max' },
  ],
  tanks: [
    { key: 'kills', record: 'Meiste Panzer zerstört', column: 'Kills', mode: 'sum' },
    { key: 'direct', record: 'Meiste Volltreffer', column: 'Volltreffer', mode: 'sum' },
  ],
  wave: [
    { key: 'kills', record: 'Meiste Maschinen zerlegt', column: 'Kills', mode: 'sum' },
    { key: 'wave', record: 'Meiste Wellen geschafft', column: 'Welle', mode: 'max' },
    { key: 'helps', record: 'Meiste Wiederbelebungen', mode: 'sum' },
  ],
  bash: [
    { key: 'outs', record: 'Meiste Rauswürfe', column: 'Rauswürfe', mode: 'sum' },
    { key: 'flight', record: 'Weitester Rauswurf', column: 'Weite', mode: 'max', unit: 'm' },
    { key: 'saves', record: 'Meiste Rettungen am Haken', mode: 'sum' },
  ],
};
export interface BoardRow { rank: number; name: string; me: boolean; style: number; skin: SkinId; score: number; rounds: number; wins: number; values: Record<string, number> }
export interface BoardRecord { game: GameId; key: string; name: string; style: number; value: number }
/** Bestenliste: gesamt, je Spiel und die Rekorde. */
export interface Board { all: BoardRow[]; games: Record<GameId, BoardRow[]>; records: BoardRecord[] }

export const NAME_LENGTH = 14;
/** Name ohne Steuerzeichen und doppelte Leerzeichen, höchstens NAME_LENGTH Zeichen; leer, wenn nichts übrig bleibt. */
export const cleanName = (v: unknown): string =>
  typeof v !== 'string' ? '' : [...v.slice(0, 200).normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim();

export const PUBLIC_URL = 'https://jannik-langfeld.github.io/project-mapping/';
export const PEER_PREFIX = 'project-mapping-';
/** Kanalnummer für Eingaben: ungeordnet und ohne Wiederholung, damit nie auf alte Pakete gewartet wird. */
export const INPUT_CHANNEL = { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 } as const;

const clean = (v: unknown, lo: number, hi: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0;

/** Richtung auf Länge 1; zu kurze oder kaputte Angaben zählen als kein Zielen. */
const direction = (v: unknown): [number, number] | 0 => {
  if (!Array.isArray(v)) return 0;
  const [x, y] = [clean(v[0], -1, 1), clean(v[1], -1, 1)];
  const n = Math.hypot(x, y);
  return n < 0.1 ? 0 : [x / n, y / n];
};

/** Genau vier Ecken im oder nahe am Beamerbild. */
const corners = (v: unknown): Vec2[] | null => {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const near = (n: unknown): n is number => typeof n === 'number' && n >= -1 && n <= 2;
  return v.every((p) => near(p?.x) && near(p?.y)) ? v.map(({ x, y }) => ({ x, y })) : null;
};

/** Nimmt nur gültige Nachrichten an; was vom Handy kommt, ist fremder Inhalt. */
export function readPhone(raw: unknown): FromPhone | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  if (m.t === 'start' || m.t === 'pause' || m.t === 'resume' || m.t === 'end' || m.t === 'stats' || m.t === 'hall') return { t: m.t };
  if (m.t === 'game') {
    const id = GAME_IDS.find((g) => g === m.id);
    return id ? { t: 'game', id } : null;
  }
  if (m.t === 'ready') return { t: 'ready' };
  if (m.t === 'buy') {
    const good = GOODS.find((g) => g.id === m.id);
    return good ? { t: 'buy', id: good.id } : null;
  }
  if (m.t === 'name') {
    const name = cleanName(m.name);
    const skin = readSkin(m.skin);
    return name ? { t: 'name', name, ...(skin && { skin, sure: m.sure === true }) } : null;
  }
  if (m.t === 'skin') {
    const id = readSkin(m.id);
    return id && { t: 'skin', id };
  }
  if (m.t === 'ping') return { t: 'ping', at: clean(m.at, 0, Number.MAX_SAFE_INTEGER) };
  if (m.t === 'pattern') return Number.isInteger(m.n) && Number(m.n) >= -1 && Number(m.n) < ALL_STEPS ? { t: 'pattern', n: Number(m.n) } : null;
  if (m.t === 'outline') return { t: 'outline', p: corners(m.p) };
  if (m.t === 'surface') {
    const p = corners(m.p);
    return p && { t: 'surface', p };
  }
  if (m.t !== 'in') return null;
  return {
    t: 'in',
    n: clean(m.n, 0, Number.MAX_SAFE_INTEGER),
    x: clean(m.x, -1, 1),
    j: m.j ? 1 : 0,
    c: clean(m.c, 0, Number.MAX_SAFE_INTEGER),
    a: clean(m.a, -1, 1),
    s: clean(m.s, 0, Number.MAX_SAFE_INTEGER),
    f: m.f ? 1 : 0,
    d: direction(m.d),
    k: m.k === 2 || m.k === 3 ? m.k : 1,
    r: clean(m.r, 0, 9999),
  };
}

/** Adresse für den QR-Code. Vom Handy aus ist nur eine echte Webadresse erreichbar. */
export function joinUrl(code: string, way: 'spiel' | 'scan' = 'spiel'): string {
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  return `${local ? PUBLIC_URL : location.href.split(/[?#]/)[0]}#${way}=${code}`;
}

/** Nur für Tests: `?broker=localhost:9000` nimmt einen eigenen Vermittler. */
export function brokerOptions(): object {
  const broker = new URLSearchParams(location.search).get('broker');
  if (!broker || !['localhost', '127.0.0.1'].includes(location.hostname)) return {};
  const [host, port] = broker.split(':');
  return { host, port: Number(port), path: '/', secure: false, config: { iceServers: [] } };
}
