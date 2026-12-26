import { emptyMap, parseMap, type RoomMap } from './model';

const KEY = 'project-mapping';

interface Saved {
  current: number;
  maps: unknown[];
}

/** Alle Räume liegen im Browser. Zum Mitnehmen gibt es den Export als Datei. */
export class Store {
  maps: RoomMap[] = [emptyMap()];
  current = 0;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
      const maps = (saved?.maps ?? []).flatMap((m) => {
        try {
          return [parseMap(m)];
        } catch {
          return [];
        }
      });
      if (maps.length) {
        this.maps = maps;
        this.current = Math.min(Math.max(0, saved?.current ?? 0), maps.length - 1);
      }
    } catch (error) {
      console.warn('Gespeicherte Räume konnten nicht gelesen werden.', error);
    }
  }

  get map(): RoomMap {
    return this.maps[this.current];
  }

  set map(map: RoomMap) {
    this.maps[this.current] = map;
  }

  add(map: RoomMap): void {
    this.maps.push(map);
    this.current = this.maps.length - 1;
  }

  remove(): void {
    this.maps.splice(this.current, 1);
    if (!this.maps.length) this.maps.push(emptyMap());
    this.current = Math.min(this.current, this.maps.length - 1);
  }

  /** Meldet, ob das Speichern geklappt hat. */
  save(): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify({ current: this.current, maps: this.maps } satisfies Saved));
      return true;
    } catch {
      return false;
    }
  }
}
