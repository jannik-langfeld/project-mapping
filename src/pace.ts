/** Stufen der Zeichenfläche: Anteil der vollen Auflösung. */
const SCALES = [1, 0.8, 0.65];
/** Ab dieser Lücke in Millisekunden fehlt bei 60 Hz mindestens ein Bild. */
const LATE = 25;
/** So viele Bilder zählen für eine Entscheidung. */
const WINDOW = 180;

/**
 * Wacht über die Bildrate im Spiel. Kommt der Rechner nicht mit, wird etwas gröber gezeichnet, statt zu ruckeln.
 * Hilft das nicht, liegt es nicht an der Auflösung: Dann geht es zurück zum schärferen Bild und dabei bleibt es.
 */
export class Pace {
  private step = 0;
  private best = 0;
  private frames = 0;
  private late = 0;
  private before = 0;
  private settled = false;

  get scale(): number {
    return SCALES[this.step];
  }

  /** Nimmt den Abstand zum letzten Bild und meldet, ob sich die Auflösung ändert. */
  tick(gap: number): boolean {
    // Lange Pausen sind ein verdecktes Fenster oder ein neues Level, keine zu schwache Grafik.
    if (this.settled || gap > 250) return false;
    this.frames++;
    // Direkt nach dem Start oder einem Wechsel stockt es immer kurz.
    if (this.frames <= 60) return false;
    if (gap > LATE) this.late++;
    if (this.frames < 60 + WINDOW) return false;
    const share = this.late / WINDOW;
    this.frames = this.late = 0;
    const helped = this.step === 0 || share < this.before * 0.7;
    if (helped) this.best = this.step;
    const old = this.step;
    if (!helped) [this.step, this.settled] = [this.best, true];
    else if (share > 0.1 && this.step < SCALES.length - 1) [this.step, this.before] = [this.step + 1, share];
    return this.step !== old;
  }
}
