/** Gegner in „Welle“ und wie eine Welle zusammengestellt wird. Hier stehen alle Zahlen zur Schwierigkeit. */
export type FoeKind = 'crawler' | 'drone' | 'gunner' | 'bomber' | 'brute' | 'warden' | 'core';
export interface FoeInfo {
  name: string;
  color: string;
  hp: number;
  /** Pixel je Sekunde und Radius bei Figurengröße 1. */
  speed: number;
  radius: number;
  damage: number;
  /** Sekunden zwischen zwei Angriffen. */
  rate: number;
  /** Reichweite für Schüsse, 0 für Nahkampf. */
  range: number;
  flies: boolean;
  bounty: number;
  /** Was dieser Gegner vom Budget der Welle verbraucht und ab welcher Welle er kommt. */
  cost: number;
  from: number;
  weight: number;
}
export const FOES: Record<FoeKind, FoeInfo> = {
  crawler: { name: 'Krabbler', color: '#ff5a5a', hp: 26, speed: 205, radius: 17, damage: 7, rate: 0.8, range: 0, flies: false, bounty: 12, cost: 1, from: 1, weight: 5 },
  drone: { name: 'Drohne', color: '#ff4ad8', hp: 32, speed: 165, radius: 20, damage: 8, rate: 2.3, range: 560, flies: true, bounty: 18, cost: 1.6, from: 2, weight: 3 },
  gunner: { name: 'Schütze', color: '#ffb347', hp: 58, speed: 105, radius: 25, damage: 10, rate: 2, range: 620, flies: false, bounty: 26, cost: 2.2, from: 3, weight: 2.4 },
  bomber: { name: 'Sprenger', color: '#c8ff3c', hp: 42, speed: 185, radius: 21, damage: 42, rate: 0.55, range: 0, flies: false, bounty: 22, cost: 2, from: 4, weight: 2 },
  brute: { name: 'Brecher', color: '#b48cff', hp: 300, speed: 66, radius: 38, damage: 26, rate: 1.4, range: 0, flies: false, bounty: 75, cost: 6, from: 6, weight: 1.6 },
  warden: { name: 'Der Wächter', color: '#ff7a3c', hp: 1500, speed: 90, radius: 66, damage: 11, rate: 3, range: 1600, flies: true, bounty: 260, cost: 0, from: 0, weight: 0 },
  core: { name: 'Der Schwarmkern', color: '#ff2f5e', hp: 3900, speed: 80, radius: 84, damage: 13, rate: 2.6, range: 1600, flies: true, bounty: 500, cost: 0, from: 0, weight: 0 },
};
export const isBoss = (kind: FoeKind): boolean => kind === 'warden' || kind === 'core';

export type TwistId = 'rush' | 'swarm' | 'steel' | 'air';
/** Besondere Wellen. Sie werden angekündigt, damit man passend einkauft. */
export const TWISTS: Record<TwistId, { name: string; text: string }> = {
  rush: { name: 'Eilmarsch', text: 'Alle sind schneller' },
  swarm: { name: 'Schwarm', text: 'Doppelt so viele Krabbler' },
  steel: { name: 'Gepanzert', text: 'Alle halten mehr aus, dafür mehr Schrott' },
  air: { name: 'Luftangriff', text: 'Fast alles fliegt' },
};

export interface WavePlan { kinds: { kind: FoeKind; at: number }[]; twist: TwistId | null; boss: FoeKind | null }

/** Mehr Spieler bekommen mehr Gegner, aber nicht ganz im selben Maß, denn man steht sich auch im Weg. */
export const crowd = (players: number): number => 0.55 + 0.45 * Math.max(1, players);
export const toughness = (wave: number): number => 1 + 0.085 * (wave - 1);

export function planWave(wave: number, waves: number, players: number, threat: number, random: () => number): WavePlan {
  const boss: FoeKind | null = wave === waves ? 'core' : waves >= 6 && wave === Math.round(waves / 2) ? 'warden' : null;
  const names = Object.keys(TWISTS) as TwistId[];
  const twist = !boss && wave >= 3 && random() < 0.45 ? names[Math.floor(random() * names.length)] : null;
  let budget = (6 + 4 * wave) * crowd(players) * ([0.7, 1, 1.4][threat - 1] ?? 1) * (boss ? 0.45 : 1);
  const kinds: FoeKind[] = [];
  const add = (kind: FoeKind): void => { kinds.push(kind); budget -= FOES[kind].cost; };
  const open = (Object.keys(FOES) as FoeKind[]).filter((k) => FOES[k].weight > 0 && FOES[k].from <= wave);
  // Ein neuer Gegner zeigt sich in seiner ersten Welle sicher.
  for (const k of open) if (FOES[k].from === wave && wave > 1) { add(k); if (FOES[k].cost < 3) add(k); }
  const weight = (k: FoeKind): number => FOES[k].weight * (twist === 'air' ? (FOES[k].flies ? 6 : 0.5) : twist === 'swarm' && k === 'crawler' ? 4 : 1);
  if (twist === 'swarm') budget *= 1.25;
  while (budget >= 1) {
    const fits = open.filter((k) => FOES[k].cost <= budget);
    let pick = random() * fits.reduce((n, k) => n + weight(k), 0);
    add(fits.find((k) => (pick -= weight(k)) <= 0) ?? 'crawler');
  }
  // Die Gegner kommen in Schüben, dazwischen kann man kurz durchatmen.
  const pushes = 2 + Math.floor(wave / 3);
  const span = 12 + 1.7 * wave;
  const list = kinds.map((kind, i) => ({ kind, at: ((i % pushes) / pushes) * span + random() * 4.5 }));
  if (boss) list.push({ kind: boss, at: 1.5 });
  return { kinds: list.sort((a, b) => a.at - b.at), twist, boss };
}
