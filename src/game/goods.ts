/** Alles, was es in „Welle“ zu kaufen gibt. Laptop und Handy lesen dieselbe Liste, das Handy schickt nur die Kennung. */
export type GunId = 'blaster' | 'rifle' | 'scatter' | 'lance' | 'launcher' | 'arc';
export type TrapId = 'mine' | 'zap' | 'frost' | 'turret';
export type GoodId = Exclude<GunId, 'blaster'> | TrapId | 'power' | 'armor' | 'repair';

export interface Gun { name: string; color: string; cooldown: number; damage: number; speed: number; spread: number }
/** `damage` gilt je Geschoss. Strahl und Blitz treffen sofort und brauchen kein Tempo. */
export const GUNS: Record<GunId, Gun> = {
  blaster: { name: 'Blaster', color: '#dfe9ff', cooldown: 0.27, damage: 17, speed: 1250, spread: 0 },
  rifle: { name: 'Sturmgewehr', color: '#ffd23c', cooldown: 0.105, damage: 12, speed: 1450, spread: 0.05 },
  scatter: { name: 'Streuer', color: '#ff9a3c', cooldown: 0.62, damage: 13, speed: 1150, spread: 0.075 },
  lance: { name: 'Laserlanze', color: '#ff4ad8', cooldown: 0.75, damage: 72, speed: 0, spread: 0 },
  launcher: { name: 'Raketenwerfer', color: '#ff6a2a', cooldown: 0.95, damage: 85, speed: 900, spread: 0 },
  arc: { name: 'Blitzwerfer', color: '#7fd4ff', cooldown: 0.36, damage: 30, speed: 0, spread: 0 },
};

export interface Trap { name: string; color: string; hp: number }
export const TRAPS: Record<TrapId, Trap> = {
  mine: { name: 'Mine', color: '#ff5a4a', hp: 1 },
  zap: { name: 'Stromfeld', color: '#7fe9ff', hp: 420 },
  frost: { name: 'Kältefeld', color: '#9db8ff', hp: 50 },
  turret: { name: 'Geschütz', color: '#7dff5a', hp: 130 },
};

export type Shelf = 'gun' | 'trap' | 'team';
export interface Good { id: GoodId; shelf: Shelf; name: string; text: string; color: string; /** Preis je Stufe. */ prices: number[] }
const gun = (id: Exclude<GunId, 'blaster'>, price: number, text: string): Good => ({ id, shelf: 'gun', name: GUNS[id].name, color: GUNS[id].color, prices: [price], text });
const trap = (id: TrapId, price: number, text: string): Good => ({ id, shelf: 'trap', name: TRAPS[id].name, color: TRAPS[id].color, prices: [price], text });
export const GOODS: Good[] = [
  gun('rifle', 350, 'Schnelles Dauerfeuer'),
  gun('scatter', 400, 'Stark aus der Nähe'),
  gun('lance', 700, 'Durchbohrt alle in einer Linie'),
  gun('launcher', 850, 'Großer Knall mit Umkreis'),
  gun('arc', 1000, 'Springt von Gegner zu Gegner'),
  trap('mine', 60, 'Explodiert beim ersten Gegner'),
  trap('frost', 140, 'Bremst alles im Umkreis'),
  trap('zap', 150, 'Grillt, was darüberläuft'),
  trap('turret', 320, 'Schießt von allein'),
  { id: 'power', shelf: 'team', name: 'Mehr Schaden', text: 'Alle deine Waffen +30 %', color: '#ff5fb0', prices: [300, 550, 900] },
  { id: 'armor', shelf: 'team', name: 'Panzerung', text: 'Du hältst 40 mehr aus', color: '#ffcf4a', prices: [220, 380, 600] },
  { id: 'repair', shelf: 'team', name: 'Reaktor flicken', text: 'Füllt ein Viertel auf', color: '#4dffa0', prices: [180] },
];
export const goodOf = (id: GoodId): Good => GOODS.find((g) => g.id === id)!;

/** Ein Angebot aus Sicht eines Spielers. */
export interface Offer { id: GoodId; price: number; level: number; state: 'ok' | 'poor' | 'own' | 'full' }
