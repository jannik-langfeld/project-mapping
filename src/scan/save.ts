import type { Photo } from './outline';
import type { ScanMap } from './stripes';

/** Höchster Wert je Achse; er steht für „kein Beamerlicht“. */
const NONE = 4095;

/**
 * Ein Scan als ein Bild: oben das Foto, darunter die Zuordnung mit 12 Bit je Achse in den Farben.
 * So lässt er sich verschicken und später Punkt für Punkt nachrechnen.
 */
export function packScan(photo: Photo, map: ScanMap): Photo {
  const n = map.width * map.height;
  const data = new Uint8ClampedArray(n * 8);
  data.set(photo.data);
  for (let i = 0; i < n; i++) {
    const [x, y] = [map.x[i], map.y[i]].map((v) => (Number.isNaN(v) ? NONE : Math.min(NONE - 1, Math.round(v * (NONE - 1)))));
    data.set([x >> 4, ((x & 15) << 4) | (y >> 8), y & 255, 255], (n + i) * 4);
  }
  return { width: map.width, height: map.height * 2, data };
}

export function unpackScan(image: Photo): { photo: Photo; map: ScanMap } {
  const { width } = image;
  const height = image.height / 2;
  const n = width * height;
  const map: ScanMap = { width, height, x: new Float32Array(n), y: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const [r, g, b] = image.data.subarray((n + i) * 4);
    const read = (v: number): number => (v === NONE ? NaN : v / (NONE - 1));
    map.x[i] = read((r << 4) | (g >> 4));
    map.y[i] = read(((g & 15) << 8) | b);
  }
  return { photo: { width, height, data: image.data.slice(0, n * 4) }, map };
}
