import type { RoomMap, Surface } from '../model';
import { parseLayers, parseLook, pickLook, putLook, type Layer, type Look } from './look';

/** Wie eine Szene die vorige ablöst; die Nummer kennt auch der Shader in `renderer.ts`. */
export const TRANSITIONS = [
  { id: 'fade', name: 'Überblenden' },
  { id: 'cut', name: 'Harter Schnitt' },
  { id: 'right', name: 'Wischen zur Seite' },
  { id: 'up', name: 'Von unten füllen' },
  { id: 'circle', name: 'Kreis öffnet sich' },
  { id: 'dissolve', name: 'Zerbröseln' },
  { id: 'blinds', name: 'Jalousie' },
  { id: 'flash', name: 'Weißer Blitz' },
] as const;
export type Transition = (typeof TRANSITIONS)[number]['id'];

/** In welcher Reihenfolge die Flächen beim Übergang wechseln. */
export const ORDERS = [
  { id: 'all', name: 'Alle zugleich' },
  { id: 'right', name: 'Von links nach rechts' },
  { id: 'down', name: 'Von oben nach unten' },
  { id: 'out', name: 'Von der Mitte nach außen' },
  { id: 'mixed', name: 'Durcheinander' },
] as const;
export type Order = (typeof ORDERS)[number]['id'];

/** Aussehen einer Fläche in einer Szene. Sie leuchtet von `from` bis `to` (Anteile der Szene). */
export interface Part extends Look {
  layers: Layer[];
  visible: boolean;
  from: number;
  to: number;
}

export interface Scene {
  id: string;
  name: string;
  seconds: number;
  transition: Transition;
  order: Order;
  /** Dauer des Übergangs in diese Szene hinein. */
  fade: number;
  /** Nach Kennung der Fläche. */
  parts: Record<string, Part>;
}

export interface Program {
  scenes: Scene[];
  /** Szene, die gerade bearbeitet wird; ihre Teile und die Flächen sind immer gleich. */
  current: number;
  loop: boolean;
  /** Mit Musik wartet jeder Wechsel auf den nächsten Schlag. */
  onBeat: boolean;
}

export const MAX_SCENES = 40;
export const MAX_SECONDS = 600;
const EDGE = 0.4;

const partOf = (s: Surface, old?: Part): Part => ({ ...pickLook(s), visible: s.visible, from: old?.from ?? 0, to: old?.to ?? 1 });
const newId = (): string => Math.random().toString(36).slice(2, 10);

/** Fügt hinter der aktuellen Szene eine neue ein, die so aussieht wie der Raum gerade, und wählt sie aus. */
export function addScene(map: RoomMap): void {
  map.program ??= { scenes: [], current: 0, loop: true, onBeat: false };
  const p = map.program;
  if (p.scenes.length >= MAX_SCENES) return;
  const last = p.scenes[p.current];
  let n = p.scenes.length + 1;
  while (p.scenes.some((s) => s.name === `Szene ${n}`)) n++;
  const scene: Scene = {
    id: newId(), name: `Szene ${n}`,
    seconds: last?.seconds ?? 10, transition: last?.transition ?? 'fade', order: last?.order ?? 'all', fade: last?.fade ?? 1.5,
    parts: Object.fromEntries(map.surfaces.map((s) => [s.id, partOf(s, last?.parts[s.id])])),
  };
  const at = p.scenes.length ? p.current + 1 : 0;
  p.scenes.splice(at, 0, scene);
  p.current = at;
}

export function removeScene(map: RoomMap, index: number): void {
  const p = map.program;
  if (!p) return;
  p.scenes.splice(index, 1);
  if (!p.scenes.length) delete map.program;
  else openScene(map, Math.min(p.current > index ? p.current - 1 : p.current, p.scenes.length - 1));
}

export function moveScene(map: RoomMap, from: number, to: number): void {
  const p = map.program;
  if (!p || to < 0 || to >= p.scenes.length) return;
  const open = p.scenes[p.current];
  p.scenes.splice(to, 0, ...p.scenes.splice(from, 1));
  p.current = p.scenes.indexOf(open);
}

/** Legt das Aussehen einer Szene auf die Flächen, damit man sie bearbeiten kann. */
export function openScene(map: RoomMap, index: number): void {
  const p = map.program;
  const scene = p?.scenes[index];
  if (!p || !scene) return;
  p.current = index;
  map.surfaces = dress(map.surfaces, scene);
}

/** Schreibt die Flächen in die offene Szene zurück. Neue Flächen kommen in alle Szenen, gelöschte verschwinden. */
export function syncProgram(map: RoomMap): void {
  const p = map.program;
  if (!p) return;
  p.scenes.forEach((scene, i) => {
    scene.parts = Object.fromEntries(map.surfaces.map((s) => {
      const old = scene.parts[s.id];
      return [s.id, old && i !== p.current ? old : partOf(s, old)];
    }));
  });
}

/** Die Flächen, wie sie in einer Szene aussehen; Lage und Namen bleiben. */
export function dress(surfaces: Surface[], scene: Scene): Surface[] {
  return surfaces.map((s) => {
    const part = scene.parts[s.id];
    if (!part) return s;
    const copy = { ...s, visible: part.visible };
    putLook(copy, part);
    return copy;
  });
}

/** Wo der Ablauf steht. Zeiten in Sekunden nach `wall()`. */
export interface Play {
  scene: number;
  /** Vorige Szene und wie weit sie war; null beim Start. */
  from: { scene: number; at: number } | null;
  since: number;
  /** Angehalten nach so vielen Sekunden der Szene. */
  paused: number | null;
}

/** Uhr für den Ablauf, in beiden Fenstern gleich und ohne Sprung um Mitternacht. */
export const wall = (): number => (performance.timeOrigin + performance.now()) / 1000;

/** Länger wartet ein Wechsel nicht auf den nächsten Schlag. */
const PATIENCE = 2;

/**
 * Rückt den Ablauf bis `now` vor. Beide Fenster rechnen selbst, damit die Show weiterläuft,
 * wenn das Bedienfenster verdeckt ist. `beat` heißt: gerade kam ein Schlag, `null` heißt: keine Musik.
 * Gibt null zurück, wenn das Programm zu Ende ist.
 */
export function advance(play: Play, program: Program, now: number, beat: boolean | null): Play | null {
  if (play.paused !== null) return play;
  let p = play;
  // Nach einer langen Pause des Fensters können mehrere Szenen auf einmal vergangen sein.
  for (let guard = 0; guard < 10000; guard++) {
    const scene = program.scenes[p.scene];
    if (!scene) return null;
    const over = now - p.since - scene.seconds;
    if (over < 0) return p;
    const waits = program.onBeat && beat !== null;
    if (waits && !beat && over < PATIENCE) return p;
    const next = p.scene + 1;
    if (next >= program.scenes.length && !program.loop) return null;
    p = { scene: next % program.scenes.length, from: { scene: p.scene, at: scene.seconds }, since: waits && over < PATIENCE + 1 ? now : p.since + scene.seconds, paused: null };
  }
  return p;
}

/** Springt zu einer Szene, mit deren Übergang. */
export const jump = (play: Play, scene: number, now: number): Play => ({ scene, from: { scene: play.scene, at: position(play, now) }, since: now, paused: play.paused === null ? null : 0 });

export const position = (play: Play, now: number): number => play.paused ?? Math.max(0, now - play.since);

/** Deckkraft einer Fläche nach ihrem Einsatz in der Szene. */
export function presence(part: Part | undefined, seconds: number, at: number): number {
  if (!part) return 1;
  const edge = Math.min(EDGE, (seconds * (part.to - part.from)) / 2) || 0.01;
  const rise = part.from <= 0 ? 1 : (at - part.from * seconds) / edge;
  const fall = part.to >= 1 ? 1 : (part.to * seconds - at) / edge;
  return Math.min(1, Math.max(0, Math.min(rise, fall)));
}

/** Eine Fläche im Bild mit ihrer Deckkraft. */
export interface Lit {
  surface: Surface;
  opacity: number;
}

export interface Picture {
  now: Lit[];
  /** Gesetzt, solange ein Übergang läuft. `done` ist der Fortschritt je Fläche. */
  change: { before: Lit[]; transition: Transition; done: Map<string, number> } | null;
}

/** Rang jeder Fläche von 0 bis 1 in der gewählten Reihenfolge. */
export function ranks(surfaces: Surface[], order: Order): Map<string, number> {
  const middle = (s: Surface): { x: number; y: number } => ({
    x: s.points.reduce((sum, p) => sum + p.x, 0) / s.points.length,
    y: s.points.reduce((sum, p) => sum + p.y, 0) / s.points.length,
  });
  const value = (s: Surface): number => {
    const m = middle(s);
    if (order === 'right') return m.x;
    if (order === 'down') return m.y;
    if (order === 'out') return Math.hypot((m.x - 0.5) * 1.78, m.y - 0.5);
    return (s.seed * 7.919) % 1;
  };
  const sorted = [...surfaces].sort((a, b) => value(a) - value(b));
  return new Map(sorted.map((s, i) => [s.id, order === 'all' || sorted.length < 2 ? 0 : i / (sorted.length - 1)]));
}

/** Berechnet das Bild eines laufenden Programms. */
export function picture(surfaces: Surface[], program: Program, play: Play, now: number): Picture {
  const scene = program.scenes[play.scene];
  if (!scene) return { now: surfaces.map((surface) => ({ surface, opacity: 1 })), change: null };
  const at = position(play, now);
  const lit = (sc: Scene, t: number): Lit[] => dress(surfaces, sc).map((surface) => ({ surface, opacity: presence(sc.parts[surface.id], sc.seconds, t) }));
  const result: Picture = { now: lit(scene, at), change: null };
  const before = play.from ? program.scenes[play.from.scene] : undefined;
  const fade = Math.min(scene.fade, scene.seconds);
  if (!before || scene.transition === 'cut' && scene.order === 'all' || at >= fade || fade <= 0) return result;
  // Nacheinander: Jede Fläche nutzt nur einen Teil der Zeit, der Rest verteilt den Beginn.
  const share = scene.order === 'all' ? 1 : 0.4;
  const rank = ranks(surfaces, scene.order);
  const done = new Map(surfaces.map((s) => {
    const p = Math.min(1, Math.max(0, (at / fade - (rank.get(s.id) ?? 0) * (1 - share)) / share));
    return [s.id, scene.transition === 'cut' ? Math.round(p) : p];
  }));
  result.change = { before: lit(before, Math.min(play.from!.at, before.seconds)), transition: scene.transition, done };
  return result;
}

const num = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);

/** `ids` übersetzt die Kennungen aus der Datei in die neuen Kennungen der Flächen. */
export function parseProgram(raw: unknown, ids: Map<string, string>): Program | null {
  const d = raw as Partial<Program> | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.scenes)) return null;
  const scenes = (d.scenes as unknown[]).slice(0, MAX_SCENES).flatMap((o): Scene[] => {
    const s = o as Partial<Scene> | null;
    if (!s || typeof s !== 'object') return [];
    const parts = Object.entries((s.parts && typeof s.parts === 'object' ? s.parts : {}) as Record<string, Partial<Part> | null>).flatMap(([key, p]): [string, Part][] => {
      const id = ids.get(key);
      if (!id || !p || typeof p !== 'object') return [];
      const from = num(p.from, 0, 0.98, 0);
      return [[id, { ...parseLook(p), layers: parseLayers(p.layers).layers ?? [], visible: p.visible !== false, from, to: num(p.to, from + 0.02, 1, 1) }]];
    });
    return [{
      id: newId(),
      name: String(s.name ?? 'Szene').slice(0, 40),
      seconds: num(s.seconds, 0.5, MAX_SECONDS, 10),
      transition: TRANSITIONS.some((t) => t.id === s.transition) ? s.transition! : 'fade',
      order: ORDERS.some((t) => t.id === s.order) ? s.order! : 'all',
      fade: num(s.fade, 0, 20, 1.5),
      parts: Object.fromEntries(parts),
    }];
  });
  if (!scenes.length) return null;
  return { scenes, current: Math.round(num(d.current, 0, scenes.length - 1, 0)), loop: d.loop !== false, onBeat: d.onBeat === true };
}
