import type { Vec2 } from '../geometry';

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
}

export const ELEMENTS = {
  trampoline: { name: 'Trampolin', text: 'Schleudert dich hoch in die Luft.', group: 'move', mount: 'floor' },
  lift: { name: 'Aufzug', text: 'Fährt langsam auf und ab.', group: 'move', mount: 'free' },
  conveyor: { name: 'Förderband', text: 'Schiebt alle in eine Richtung.', group: 'move', mount: 'floor', turns: true },
  fan: { name: 'Windkanal', text: 'Bläst dich von der Kante weg.', group: 'move', mount: 'edge' },
  cannon: { name: 'Kanone', text: 'Hineinlaufen, dann fliegst du quer durchs Zimmer.', group: 'move', mount: 'floor', turns: true },
  bumper: { name: 'Prallkugel', text: 'Stößt dich weg wie im Flipper.', group: 'move', mount: 'free' },
  heal: { name: 'Heilstation', text: 'Füllt Energie auf, bis der Vorrat leer ist.', group: 'help', mount: 'floor' },
  arsenal: { name: 'Waffenautomat', text: 'Gibt alle paar Sekunden eine neue Waffe. Nur im Möbelkrieg.', group: 'help', mount: 'floor' },
  shield: { name: 'Schild', text: 'Macht kurz unverwundbar.', group: 'help', mount: 'floor' },
  powers: { name: 'Fähigkeiten', text: 'Hier erscheinen zufällige Spezialfähigkeiten.', group: 'help', mount: 'floor' },
  start: { name: 'Startpunkt', text: 'Hier kommen Spieler ins Spiel.', group: 'help', mount: 'floor' },
  turret: { name: 'Geschützturm', text: 'Schießt auf jeden, den er sieht. Lässt sich zerstören.', group: 'enemy', mount: 'edge' },
  heli: { name: 'Helikopter', text: 'Verfolgt Spieler und wirft Bomben.', group: 'enemy', mount: 'free' },
  robot: { name: 'Wachroboter', text: 'Läuft auf seinem Möbel hin und her.', group: 'enemy', mount: 'floor' },
  spider: { name: 'Deckenspinne', text: 'Lässt sich fallen, wenn jemand unter ihr läuft.', group: 'enemy', mount: 'ceiling' },
  drone: { name: 'Drohne', text: 'Schwebt langsam auf den nächsten Spieler zu.', group: 'enemy', mount: 'free' },
  spikes: { name: 'Stacheln', text: 'Tun weh und werfen dich zurück.', group: 'danger', mount: 'edge' },
  saw: { name: 'Kreissäge', text: 'Fährt an ihrer Kante entlang.', group: 'danger', mount: 'edge' },
  shock: { name: 'Stromboden', text: 'Steht immer wieder kurz unter Strom.', group: 'danger', mount: 'floor' },
  laser: { name: 'Laserschranke', text: 'Geht an und aus, der Strahl reicht bis zur nächsten Wand.', group: 'danger', mount: 'edge' },
  geyser: { name: 'Geysir', text: 'Bricht regelmäßig aus und reißt alle mit nach oben.', group: 'danger', mount: 'floor' },
  mine: { name: 'Mine', text: 'Explodiert, wenn jemand zu nahe kommt.', group: 'danger', mount: 'floor' },
  barrel: { name: 'Sprengfass', text: 'Ein Treffer genügt, benachbarte Fässer gehen mit hoch.', group: 'world', mount: 'floor' },
  crumble: { name: 'Bröckelbrett', text: 'Hält kurz und bricht dann weg.', group: 'world', mount: 'free' },
  gravity: { name: 'Schwebezone', text: 'Hier fällt man nach oben.', group: 'world', mount: 'free' },
  hole: { name: 'Schwarzes Loch', text: 'Zieht alle an. In der Mitte wird es ungemütlich.', group: 'world', mount: 'free' },
} as const satisfies Record<string, ElementInfo>;

export type ElementType = keyof typeof ELEMENTS;
export const ELEMENT_TYPES = Object.keys(ELEMENTS) as ElementType[];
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
}

/** Fertig berechnete Lage in virtuellen Pixeln; `n` zeigt von der Kante weg. */
export interface Placed {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  n: Vec2;
  flip: boolean;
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
  return [{ id, type: e.type as ElementType, x, y, ...(host ? { host } : {}), ...(e.flip === true ? { flip: true } : {}) }];
}
