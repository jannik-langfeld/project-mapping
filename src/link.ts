import type { PanelId } from './game/hud';
import type { GameId, GameStatus } from './game/session';
import type { Vec2 } from './geometry';
import type { RoomMap } from './model';
import type { RoundAction } from './net/protocol';
import type { ScanStatus } from './scan/session';
import type { MediaFile } from './show/media';
import type { Play } from './show/program';
import type { Sound } from './show/sound';

/** Was das Beamerfenster zeigen soll. */
export interface Frame {
  map: RoomMap;
  black: boolean;
  /** Ausgewählte Fläche mit Griffen, damit man beim Schieben auf die Wand schauen kann. */
  guide: { surface: string; corner: number | null; fine: boolean } | null;
  /** Mauszeiger als Kreuz auf der Wand. */
  pointer: { x: number; y: number } | null;
  /** Gesetzt im Spielemodus. */
  game: { id: GameId; size: number } | null;
  /** Gesetzt, während die Anzeigen verschoben werden. */
  panels: { active: PanelId | null } | null;
  /** Flächen werden gerade mit dem Handy gescannt; ein laufendes Spiel pausiert so lange. */
  scan: boolean;
  /** Läuft gerade das Programm der Show? Jede Änderung hier übernimmt das Beamerfenster, dazwischen rechnet es selbst weiter. */
  play: Play | null;
  /** Marken zum Neuanpassen des Raums. */
  marks: { x: number; y: number; on: boolean; set: boolean }[] | null;
}

export type ToOutput = { type: 'frame'; frame: Frame } | { type: 'sound'; sound: Sound | null } | { type: 'media'; file: MediaFile } | { type: 'act'; act: RoundAction } | { type: 'key'; key: string; down: boolean };
export type ToEditor =
  | { type: 'hello'; width: number; height: number; fullscreen: boolean; /** Gezeigte Bilder je Sekunde. */ rate: number; game: GameStatus | null; scan: ScanStatus | null }
  /** Dieses Bild oder Video fehlt dem Beamerfenster noch. */
  | { type: 'need'; id: string }
  /** Am Handy wurde ein anderes Spiel gewählt. */
  | { type: 'choose'; game: GameId }
  /** Neue Fläche vom Handy-Scan. */
  | { type: 'scanned'; points: Vec2[] };

/** Als lokale Datei geöffnete Seiten haben keine Herkunft; dort zählt nur der Absender. */
export const targetOrigin = location.protocol === 'file:' ? '*' : location.origin;
export const sameOrigin = (origin: string): boolean => location.protocol === 'file:' || origin === location.origin;
