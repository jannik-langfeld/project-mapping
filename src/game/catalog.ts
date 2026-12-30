import type { Vec2 } from '../geometry';
import { readSettings, type Setting } from './rules';

/** Woran ein Element hängt: oben auf einer Kante, unter einer Decke, an jeder Kante oder frei in der Luft. */
export type Mount = 'floor' | 'ceiling' | 'edge' | 'free';
export type ElementGroup = 'move' | 'help' | 'enemy' | 'danger' | 'world';
export const ELEMENT_GROUPS: { id: ElementGroup; name: string }[] = [
  { id: 'move', name: 'Bewegung' },
  { id: 'help', name: 'Hilfe' },
  { id: 'enemy', name: 'Gegner' },
  { id: 'danger', name: 'Gefahren' },
  { id: 'world', name: 'Umgebung' },
];

interface ElementInfo {
  name: string;
  text: string;
  group: ElementGroup;
  mount: Mount;
  /** Hat eine Richtung, die man umdrehen kann. */
  turns?: boolean;
  /** Grundfarbe, je Element änderbar. */
  color: string;
  /** Was sich per Rechtsklick einstellen lässt. */
  set: Setting[];
}

const set = (key: string, label: string, min: number, max: number, def: number, unit = '', step = max - min > 20 ? 5 : 0.1): Setting => ({ key, label, min, max, step, def, unit });
const power = (label = 'Stärke'): Setting => set('power', label, 0.2, 3, 1, '×');
const speed = set('speed', 'Tempo', 0.2, 4, 1, '×');
const hp = (def: number): Setting => set('hp', 'Leben', 5, 500, def);
const damage = (def: number): Setting => set('damage', 'Schaden', 0, 200, def, '', 1);
const back = (def: number): Setting => set('back', 'Kehrt zurück nach', 1, 60, def, 's', 1);
const on = (def: number): Setting => set('on', 'An für', 0.3, 15, def, 's');
const off = (def: number): Setting => set('off', 'Aus für', 0, 15, def, 's');
/** Für jedes Element gleich. */
const SIZE = set('size', 'Größe', 0.4, 3, 1, '×');

export const ELEMENTS = {
  trampoline: { name: 'Trampolin', text: 'Schleudert dich hoch in die Luft.', group: 'move', mount: 'floor', color: '#ff5fb0', set: [power('Sprunghöhe')] },
  lift: { name: 'Aufzug', text: 'Fährt langsam auf und ab.', group: 'move', mount: 'free', color: '#7fd4ff', set: [set('reach', 'Fahrhöhe', 60, 1000, 420), speed] },
  conveyor: { name: 'Förderband', text: 'Schiebt alle in eine Richtung.', group: 'move', mount: 'floor', turns: true, color: '#ffb347', set: [speed] },
  fan: { name: 'Windkanal', text: 'Bläst dich von der Kante weg.', group: 'move', mount: 'edge', color: '#9fe8ff', set: [power('Windstärke'), set('reach', 'Höhe des Winds', 80, 1000, 340)] },
  cannon: { name: 'Kanone', text: 'Hineinlaufen, dann fliegst du quer durchs Zimmer.', group: 'move', mount: 'floor', turns: true, color: '#ffd23c', set: [power('Schusskraft'), set('angle', 'Winkel', 5, 90, 48, '°')] },
  bumper: { name: 'Prallkugel', text: 'Stößt dich weg wie im Flipper.', group: 'move', mount: 'free', color: '#ff3d7f', set: [power('Abstoßung')] },
  heal: { name: 'Heilstation', text: 'Füllt Energie auf, bis der Vorrat leer ist.', group: 'help', mount: 'floor', color: '#5cf08c', set: [set('amount', 'Vorrat', 10, 400, 70), back(9)] },
  arsenal: { name: 'Waffenautomat', text: 'Gibt alle paar Sekunden eine neue Waffe. Nur im Möbelkrieg.', group: 'help', mount: 'floor', color: '#ff7a3c', set: [back(8)] },
  shield: { name: 'Schild', text: 'Macht kurz unverwundbar.', group: 'help', mount: 'floor', color: '#6fb7ff', set: [set('time', 'Schutz für', 1, 20, 4, 's'), back(13)] },
  powers: { name: 'Fähigkeiten', text: 'Hier erscheinen zufällige Spezialfähigkeiten.', group: 'help', mount: 'floor', color: '#ffe14a', set: [{ key: 'which', label: 'Fähigkeit', min: 0, max: 6, step: 1, def: 0, names: ['Zufall', 'Doppelsprung', 'Jetpack', 'Unsichtbar', 'Turbo', 'Zeitlupe für andere', 'Schnellfeuer'] }, back(13)] },
  start: { name: 'Startpunkt', text: 'Hier kommen Spieler ins Spiel.', group: 'help', mount: 'floor', color: '#5cf08c', set: [] },
  reactor: { name: 'Reaktor', text: 'Ihn verteidigt ihr in „Welle“. Ohne dieses Element steht er mitten auf dem Boden.', group: 'help', mount: 'floor', color: '#22e0ff', set: [] },
  turret: { name: 'Geschützturm', text: 'Schießt auf jeden, den er sieht. Lässt sich zerstören.', group: 'enemy', mount: 'edge', color: '#ff5a5a', set: [hp(60), damage(12), set('rate', 'Schuss alle', 0.2, 8, 1.5, 's'), set('reach', 'Reichweite', 150, 2000, 760), back(13)] },
  heli: { name: 'Helikopter', text: 'Verfolgt Spieler und wirft Bomben.', group: 'enemy', mount: 'free', color: '#a4d65e', set: [hp(90), damage(34), speed, set('rate', 'Bombe alle', 0.5, 10, 2.6, 's'), back(13)] },
  robot: { name: 'Wachroboter', text: 'Läuft auf seinem Möbel hin und her.', group: 'enemy', mount: 'floor', color: '#ffb347', set: [hp(50), damage(16), speed, back(13)] },
  spider: { name: 'Deckenspinne', text: 'Lässt sich fallen, wenn jemand unter ihr läuft.', group: 'enemy', mount: 'ceiling', color: '#b48cff', set: [hp(40), damage(20), speed, back(13)] },
  drone: { name: 'Drohne', text: 'Schwebt langsam auf den nächsten Spieler zu.', group: 'enemy', mount: 'free', color: '#ff4040', set: [hp(25), damage(14), speed, back(13)] },
  spikes: { name: 'Stacheln', text: 'Tun weh und werfen dich zurück.', group: 'danger', mount: 'edge', color: '#ff6b6b', set: [damage(18)] },
  saw: { name: 'Kreissäge', text: 'Fährt an ihrer Kante entlang.', group: 'danger', mount: 'edge', color: '#ff4a4a', set: [damage(26), speed, set('way', 'Fahrweg', 0, 500, 110)] },
  shock: { name: 'Stromboden', text: 'Steht immer wieder kurz unter Strom.', group: 'danger', mount: 'floor', color: '#7fe9ff', set: [damage(14), on(1.4), off(2)] },
  laser: { name: 'Laserschranke', text: 'Geht an und aus, der Strahl reicht bis zur nächsten Wand.', group: 'danger', mount: 'edge', color: '#ff4ad8', set: [damage(18), on(2), off(2)] },
  geyser: { name: 'Geysir', text: 'Bricht regelmäßig aus und reißt alle mit nach oben.', group: 'danger', mount: 'floor', color: '#5fc8ff', set: [power(), on(1.1), off(3.4)] },
  mine: { name: 'Mine', text: 'Explodiert, wenn jemand zu nahe kommt.', group: 'danger', mount: 'floor', color: '#ff3030', set: [damage(42), set('radius', 'Umkreis', 50, 500, 150), back(9)] },
  barrel: { name: 'Sprengfass', text: 'Ein Treffer genügt, benachbarte Fässer gehen mit hoch.', group: 'world', mount: 'floor', color: '#ff7a3c', set: [damage(58), set('radius', 'Umkreis', 50, 500, 190), back(13)] },
  crumble: { name: 'Bröckelbrett', text: 'Hält kurz und bricht dann weg.', group: 'world', mount: 'free', color: '#d9a066', set: [set('hold', 'Hält für', 0.1, 5, 0.7, 's'), back(3)] },
  gravity: { name: 'Schwebezone', text: 'Hier fällt man nach oben.', group: 'world', mount: 'free', color: '#8dffcf', set: [power('Auftrieb'), set('reach', 'Umkreis', 60, 600, 170)] },
  hole: { name: 'Schwarzes Loch', text: 'Zieht alle an. In der Mitte wird es ungemütlich.', group: 'world', mount: 'free', color: '#a57bff', set: [power('Anziehung'), set('reach', 'Umkreis', 80, 800, 260), damage(24)] },
} as const satisfies Record<string, ElementInfo>;

export type ElementType = keyof typeof ELEMENTS;
export const ELEMENT_TYPES = Object.keys(ELEMENTS) as ElementType[];
/** Alle Einstellungen eines Elements, die allgemeinen zuerst. */
export const settingsOf = (type: ElementType): Setting[] => [SIZE, ...infoOf(type).set];
const COLOR = /^#[0-9a-f]{6}$/i;
export const infoOf = (type: ElementType): ElementInfo => ELEMENTS[type];

/** Steht als Fläche für den Rand des Spielfelds. */
export const FIELD = 'field';

/** Stelle auf einer Kante: Fläche, Nummer der Kante und Anteil darauf. So wandert ein Element mit seinem Möbel mit. */
export interface Host {
  surface: string;
  edge: number;
  k: number;
}
export interface LevelElement {
  id: string;
  type: ElementType;
  /** Anteile des Beamerbilds; gelten, wenn das Element an keiner Kante hängt. */
  x: number;
  y: number;
  host?: Host;
  flip?: boolean;
  /** Nur was von den üblichen Werten abweicht. */
  set?: Record<string, number>;
  color?: string;
}

/** Fertig berechnete Lage in virtuellen Pixeln; `n` zeigt von der Kante weg. */
export interface Placed {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  n: Vec2;
  flip: boolean;
  set: Record<string, number>;
  color: string;
}

/** Prüft ein geladenes Element; `ids` übersetzt alte Kennungen von Flächen in neue. */
export function parseElement(raw: unknown, id: string, ids: Map<string, string>): LevelElement[] {
  const e = raw as Partial<LevelElement> | null;
  const num = (v: unknown, lo: number, hi: number): number | null =>
    (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  if (!e || typeof e !== 'object' || !ELEMENT_TYPES.includes(e.type as ElementType)) return [];
  const x = num(e.x, 0, 1);
  const y = num(e.y, 0, 1);
  if (x === null || y === null) return [];
  const h = e.host as Partial<Host> | undefined;
  const surface = h && (h.surface === FIELD ? FIELD : ids.get(String(h.surface)));
  const edge = num(h?.edge, 0, 64);
  const k = num(h?.k, 0, 1);
  const host = surface && edge !== null && k !== null ? { surface, edge: Math.floor(edge), k } : null;
  const type = e.type as ElementType;
  const all = readSettings(settingsOf(type), e.set);
  const own = Object.fromEntries(settingsOf(type).filter((o) => all[o.key] !== o.def).map((o) => [o.key, all[o.key]]));
  const color = typeof e.color === 'string' && COLOR.test(e.color) ? { color: e.color } : {};
  return [{ id, type, x, y, ...(host ? { host } : {}), ...(e.flip === true ? { flip: true } : {}), ...(Object.keys(own).length ? { set: own } : {}), ...color }];
}
