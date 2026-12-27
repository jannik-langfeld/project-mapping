import { text } from '../game/text';
import type { Vec2 } from '../geometry';
import { VIRTUAL_HEIGHT } from '../model';
import { Host } from '../net/host';
import { joinUrl } from '../net/protocol';
import { drawQr } from '../net/qr';
import { drawStripes } from './stripes';

export interface ScanStatus {
  url: string;
  ready: boolean;
  error: string;
  phase: 'wait' | 'ready' | 'measure';
}

/** Beamerseite des Handy-Scans. Das Handy gibt den Takt vor, hier werden nur Muster und Umrisse gezeigt. */
export class ScanSession {
  private host: Host;
  /** Zuletzt verbundenes Handy; ein neues löst das alte ab. */
  private phone: string | null = null;
  private pattern = -1;
  /** Bilder, bis das Muster sicher auf dem Weg zum Beamer ist. */
  private wait = 0;
  private outline: Vec2[] | null = null;
  /** Das Zimmer ist vermessen, ab jetzt sind die Flächen wieder zu sehen. */
  scanned = false;

  constructor(add: (points: Vec2[]) => void) {
    this.host = new Host({
      join: (token) => {
        this.phone = token;
        this.pattern = -1;
        return true;
      },
      leave: (token) => {
        if (token !== this.phone) return;
        this.phone = null;
        this.pattern = -1;
        this.outline = null;
      },
      input: () => undefined,
      start: () => undefined,
      scan: (token, m) => {
        if (token !== this.phone) return;
        if (m.t === 'pattern') {
          if (this.measuring && m.n < 0) this.scanned = true;
          this.pattern = m.n;
          this.wait = 2;
          this.outline = null;
        } else if (m.t === 'outline') {
          this.outline = m.p;
          this.scanned = true;
        } else {
          this.outline = null;
          add(m.p);
          this.host.send(token, { t: 'saved' });
        }
      },
    }, 'project-mapping-scan');
  }

  get measuring(): boolean {
    return this.pattern >= 0;
  }

  status(): ScanStatus {
    return { url: joinUrl(this.host.code, 'scan'), ready: this.host.ready, error: this.host.error, phase: this.measuring ? 'measure' : this.phone ? 'ready' : 'wait' };
  }

  draw(ctx: CanvasRenderingContext2D, aspect: number): void {
    if (this.measuring) {
      drawStripes(ctx, this.pattern);
      if (this.wait > 0 && --this.wait === 0 && this.phone) this.host.send(this.phone, { t: 'shown', n: this.pattern, aspect });
      return;
    }
    const height = VIRTUAL_HEIGHT;
    const width = height * aspect;
    ctx.save();
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
    ctx.lineJoin = 'round';
    if (!this.phone || !this.scanned) {
      // Der helle Rand zeigt, was die Kamera sehen muss.
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 12;
      ctx.strokeRect(6, 6, width - 12, height - 12);
    }
    if (!this.phone) {
      const s = 420;
      if (this.host.ready) drawQr(ctx, joinUrl(this.host.code, 'scan'), (width - s) / 2, (height - s) / 2, s);
      text(ctx, this.host.ready ? 'Mit dem Handy scannen' : this.host.error || 'Verbindung wird aufgebaut …', width / 2, height / 2 - s / 2 - 60, 54);
    } else if (!this.scanned) {
      text(ctx, 'Handy so anlehnen, dass es diesen Rahmen ganz sieht', width / 2, height / 2, 54);
    }
    if (this.outline) {
      ctx.beginPath();
      for (const p of this.outline) ctx.lineTo(p.x * width, p.y * height);
      ctx.closePath();
      ctx.strokeStyle = '#22e0ff';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.restore();
  }

  close(): void {
    this.host.close();
  }
}
