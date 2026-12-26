import type { RoomMap } from './model';

/** Was das Beamerfenster zeigen soll. */
export interface Frame {
  map: RoomMap;
  black: boolean;
  /** Ausgewählte Fläche mit Griffen, damit man beim Schieben auf die Wand schauen kann. */
  guide: { surface: string; corner: number | null } | null;
  /** Mauszeiger als Kreuz auf der Wand. */
  pointer: { x: number; y: number } | null;
}

export type ToOutput = { type: 'frame'; frame: Frame };
export type ToEditor = { type: 'hello'; width: number; height: number; fullscreen: boolean };

/** Als lokale Datei geöffnete Seiten haben keine Herkunft; dort zählt nur der Absender. */
export const targetOrigin = location.protocol === 'file:' ? '*' : location.origin;
export const sameOrigin = (origin: string): boolean => location.protocol === 'file:' || origin === location.origin;
