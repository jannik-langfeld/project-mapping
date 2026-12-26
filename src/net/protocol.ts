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
export interface PhoneAction { t: 'start' }
export type FromPhone = PhoneInput | PhonePing | PhoneAction;

export type ToPhone =
  | { t: 'pong'; at: number }
  | { t: 'you'; name: string; color: string; score: number; phase: Phase; text: string; pad: Pad; labels: [string, string]; wait: boolean; tank: boolean }
  | { t: 'full' }
  | { t: 'buzz'; ms: number };

/** 1: ein Joystick und Knöpfe, 2: zwei Joysticks, 3: Kippen zum Laufen. */
export type ControllerId = 1 | 2 | 3;
/** Aufteilung auf dem Handy: hochkant mit Wischen oder quer mit Joystick und Schießknopf. */
export type Pad = 'jump' | 'shoot';
export type Phase = 'lobby' | 'countdown' | 'play' | 'won';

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

/** Nimmt nur gültige Nachrichten an; was vom Handy kommt, ist fremder Inhalt. */
export function readPhone(raw: unknown): FromPhone | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  if (m.t === 'start') return { t: 'start' };
  if (m.t === 'ping') return { t: 'ping', at: clean(m.at, 0, Number.MAX_SAFE_INTEGER) };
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
export function joinUrl(code: string): string {
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  return `${local ? PUBLIC_URL : location.href.split(/[?#]/)[0]}#spiel=${code}`;
}

/** Nur für Tests: `?broker=localhost:9000` nimmt einen eigenen Vermittler. */
export function brokerOptions(): object {
  const broker = new URLSearchParams(location.search).get('broker');
  if (!broker || !['localhost', '127.0.0.1'].includes(location.hostname)) return {};
  const [host, port] = broker.split(':');
  return { host, port: Number(port), path: '/', secure: false, config: { iceServers: [] } };
}
