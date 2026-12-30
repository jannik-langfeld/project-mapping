import { text } from './text';

/** Anzeigen auf der Wand, die nicht zum Level gehören und überall liegen dürfen, auch außerhalb des Spielfelds. */
export type PanelId = 'score' | 'turn' | 'message' | 'qr';
export interface PanelSpot {
  /** Mitte als Anteil des Beamerbilds. */
  x: number;
  y: number;
  scale: number;
  hidden: boolean;
}
export type Panels = Record<PanelId, PanelSpot>;

export const PANELS: { id: PanelId; name: string; w: number; h: number; sample: string }[] = [
  { id: 'qr', name: 'QR-Code', w: 920, h: 520, sample: 'QR-Code' },
  { id: 'score', name: 'Leben und Punkte', w: 560, h: 64, sample: '♥ ♥ ♥    ♥ ♥ ♥' },
  { id: 'turn', name: 'Wer dran ist, nächste Welle', w: 460, h: 100, sample: 'Pink ist dran  24' },
  { id: 'message', name: 'Countdown und Sieger', w: 820, h: 240, sample: 'Gelb gewinnt!' },
];
export const MIN_SCALE = 0.3;
export const MAX_SCALE = 2;

export const defaultPanels = (): Panels => ({
  score: { x: 0.5, y: 0.04, scale: 1, hidden: false },
  turn: { x: 0.5, y: 0.12, scale: 1, hidden: false },
  message: { x: 0.5, y: 0.45, scale: 1, hidden: false },
  qr: { x: 0.5, y: 0.44, scale: 1, hidden: false },
});

export function parsePanels(raw: unknown): Panels {
  const panels = defaultPanels();
  const all = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Partial<PanelSpot> | null | undefined>;
  const num = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  for (const { id } of PANELS) {
    const [p, d] = [all[id], panels[id]];
    if (p && typeof p === 'object') panels[id] = { x: num(p.x, 0, 1, d.x), y: num(p.y, 0, 1, d.y), scale: num(p.scale, MIN_SCALE, MAX_SCALE, 1), hidden: p.hidden === true };
  }
  return panels;
}

/** Zeichnet um die Mitte der Anzeige herum, in ihrer Größe. `width` und `height` sind das ganze Bild in virtuellen Pixeln. */
export function onPanel(ctx: CanvasRenderingContext2D, spot: PanelSpot, width: number, height: number, draw: () => void): void {
  if (spot.hidden) return;
  ctx.save();
  ctx.translate(spot.x * width, spot.y * height);
  ctx.scale(spot.scale, spot.scale);
  draw();
  ctx.restore();
}

/** Rahmen und Beispieltext zum Verschieben, in der Vorschau wie auf der Wand. */
export function drawPanelFrames(ctx: CanvasRenderingContext2D, panels: Panels, width: number, height: number, active: PanelId | null, tanks: boolean): void {
  for (const { id, name, w, h, sample } of PANELS) {
    if (id === 'turn' && !tanks) continue;
    // Nur die gewählte Anzeige deckt etwas zu, von den anderen genügt ein blasser Rahmen.
    const on = id === active;
    onPanel(ctx, panels[id], width, height, () => {
      ctx.globalAlpha = on ? 1 : 0.3;
      ctx.fillStyle = 'rgba(8,12,20,.72)';
      if (on) ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([16, 10]);
      ctx.strokeStyle = id === active ? '#22e0ff' : 'rgba(255,255,255,.7)';
      ctx.lineWidth = id === active ? 6 : 3;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([]);
      if (on) text(ctx, sample, 0, id === 'qr' ? -h / 2 + 50 : -4, Math.min(90, h * (id === 'qr' ? 0.1 : 0.5)));
      text(ctx, name, 0, h / 2 + 22, 26, on ? '#22e0ff' : '#ffffff');
    });
  }
}
