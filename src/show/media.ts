/** Eigene Bilder und Videos. Das Bedienfenster speichert sie im Browser, das Beamerfenster bekommt sie von dort. */
export interface MediaFile {
  id: string;
  name: string;
  blob: Blob;
}

const MAX_SIDE = 2048;
export const MAX_BYTES = 500e6;
/** Bis hierhin kommen Bilder und Videos mit in die gesicherte Raumdatei. */
export const MAX_EMBED = 150e6;

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('project-mapping-media', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('files', { keyPath: 'id' }); };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
async function run<T>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const action = db.transaction('files', mode);
      const request = work(action.objectStore('files'));
      action.oncomplete = () => resolve(request.result);
      action.onerror = action.onabort = () => reject(action.error ?? request.error);
    });
  } finally {
    db.close();
  }
}
export const saveMedia = (file: MediaFile): Promise<unknown> => run('readwrite', (files) => files.put(file));
export const deleteMedia = (id: string): Promise<unknown> => run('readwrite', (files) => files.delete(id));
export const allMedia = (): Promise<MediaFile[]> => run<MediaFile[]>('readonly', (files) => files.getAll());

/** Prüft eine Datei und verkleinert große Fotos, damit sie flüssig laufen. */
export async function readFile(file: File): Promise<Blob> {
  if (file.size > MAX_BYTES) throw new Error('Die Datei ist größer als 500 MB. Bitte kürze das Video vorher.');
  if (file.type.startsWith('video/')) {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error('Dieses Videoformat kann der Browser nicht abspielen. MP4 mit H.264 oder WebM geht immer.'));
        video.muted = true;
        video.preload = 'auto';
        video.src = url;
      });
    } finally {
      video.removeAttribute('src');
      URL.revokeObjectURL(url);
    }
    return file;
  }
  // SVG hat oft keine eigene Größe, deshalb über ein Bildelement statt createImageBitmap.
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('Diese Datei ist kein Bild oder Video, das der Browser kennt.'); });
    const k = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 1024) * k));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 1024) * k));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9));
    if (!blob) throw new Error('Das Bild lässt sich nicht umwandeln.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const toDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
/** Nur Bilder und Videos aus Raumdateien, sonst null. */
export function fromDataUrl(text: unknown): Blob | null {
  const m = typeof text === 'string' ? /^data:((?:image|video)\/[a-z0-9.+-]+);base64,/i.exec(text) : null;
  if (!m) return null;
  try {
    const raw = atob((text as string).slice(m[0].length));
    return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: m[1] });
  } catch {
    return null;
  }
}

type Picture = HTMLImageElement | HTMLVideoElement;
interface Entry {
  name: string;
  blob: Blob;
  element: Picture;
  ready: boolean;
  used: number;
}

/** Hält geladene Bilder und Videos bereit; Videos laufen nur, solange sie zu sehen sind. */
export class MediaPool {
  private entries = new Map<string, Entry>();
  private asked = new Map<string, number>();

  /** `missing` wird für unbekannte Kennungen aufgerufen, höchstens alle zwei Sekunden. */
  constructor(private missing: (id: string) => void = () => undefined) {
    setInterval(() => {
      for (const e of this.entries.values()) {
        if (e.element instanceof HTMLVideoElement && !e.element.paused && performance.now() - e.used > 1500) e.element.pause();
      }
    }, 1000);
  }

  add({ id, name, blob }: MediaFile): void {
    this.remove(id);
    const url = URL.createObjectURL(blob);
    const video = blob.type.startsWith('video/');
    const element: Picture = video
      ? Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto' })
      : new Image();
    const entry: Entry = { name, blob, element, ready: false, used: 0 };
    const done = (): void => { entry.ready = true; };
    if (video) (element as HTMLVideoElement).onloadeddata = done;
    else element.onload = done;
    element.src = url;
    this.entries.set(id, entry);
  }

  remove(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (e.element instanceof HTMLVideoElement) e.element.pause();
    URL.revokeObjectURL(e.element.src);
    this.entries.delete(id);
  }

  list(): MediaFile[] {
    return [...this.entries].map(([id, { name, blob }]) => ({ id, name, blob }));
  }

  get(id: string): MediaFile | null {
    const e = this.entries.get(id);
    return e ? { id, name: e.name, blob: e.blob } : null;
  }

  /** Aktuelles Bild; `stamp` ändert sich, wenn es neu auf die Grafikkarte muss. */
  frame(id: string, speed: number): { source: Picture; width: number; height: number; stamp: string } | null {
    const e = this.entries.get(id);
    if (!e) {
      const now = performance.now();
      if (now - (this.asked.get(id) ?? -1e9) > 2000) {
        this.asked.set(id, now);
        this.missing(id);
      }
      return null;
    }
    if (!e.ready) return null;
    e.used = performance.now();
    const { element } = e;
    if (element instanceof HTMLImageElement) return { source: element, width: element.naturalWidth, height: element.naturalHeight, stamp: element.src };
    if (speed < 0.07) {
      if (!element.paused) element.pause();
    } else {
      if (element.playbackRate !== speed) element.playbackRate = speed;
      if (element.paused) element.play().catch(() => undefined);
    }
    return { source: element, width: element.videoWidth, height: element.videoHeight, stamp: `${element.src}@${element.currentTime}` };
  }
}
