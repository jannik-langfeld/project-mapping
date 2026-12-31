/** Was die Musik gerade macht, alles 0 bis 1 außer `beats` und `drive`. */
export interface Sound {
  bass: number;
  /** Springt bei jedem Schlag auf 1 und klingt ab. */
  beat: number;
  /** Gezählte Schläge. */
  beats: number;
  /** Wächst mit dem Bass, treibt Bewegungen an. */
  drive: number;
  /** 16 Frequenzbänder von tief bis hoch. */
  bands: number[];
}

export const BANDS = 16;

/** Ohne Musik bewegen sich Equalizer und Co. trotzdem, in ruhigem Takt. */
export function idleSound(seconds: number): Sound {
  const k = (seconds * 1.6) % 1;
  return {
    bass: 0.35 * Math.exp(-k * 3), beat: Math.exp(-k * 6) * 0.6, beats: Math.floor(seconds * 1.6), drive: 0,
    bands: Array.from({ length: BANDS }, (_, i) => 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(seconds * (1.3 + i * 0.37) + i * 1.9)) + 0.3 * Math.exp(-k * 4) * (1 - i / BANDS)),
  };
}

/** Findet Schläge und gleicht laute und leise Musik an. Getrennt vom Mikrofon, damit es prüfbar ist. */
export class Listener {
  private peaks = Array<number>(BANDS).fill(0.15);
  private slow = 0;
  private last = 0;
  private wait = 0;
  readonly sound: Sound = { bass: 0, beat: 0, beats: 0, drive: 0, bands: Array<number>(BANDS).fill(0) };

  /** `raw` sind 16 Bänder von 0 bis 1, `dt` die Sekunden seit dem letzten Aufruf. */
  hear(raw: number[], dt: number): Sound {
    const s = this.sound;
    raw.forEach((v, i) => {
      this.peaks[i] = Math.max(0.12, v, this.peaks[i] * Math.exp(-dt / 12));
      const level = v < 0.03 ? 0 : (v / this.peaks[i]) ** 1.6;
      s.bands[i] = level > s.bands[i] ? level : s.bands[i] + (level - s.bands[i]) * Math.min(1, dt * 9);
    });
    const low = (raw[0] + raw[1] + raw[2]) / 3;
    this.slow += (low - this.slow) * Math.min(1, dt * 2.2);
    s.bass = (s.bands[0] + s.bands[1] + s.bands[2]) / 3;
    this.wait -= dt;
    s.beat *= Math.exp(-dt * 6);
    if (low > 0.06 && low > this.slow * 1.18 + 0.015 && low > this.last && this.wait <= 0) {
      s.beat = 1;
      s.beats++;
      // Schneller als 214 Schläge je Minute ist keine Musik für die Wand.
      this.wait = 0.28;
    }
    this.last = low;
    s.drive += s.bass * dt;
    return s;
  }
}

export type SoundSource = 'mic' | 'pc';

/** Hört auf das Mikrofon oder auf den Ton des Laptops. */
export class SoundInput {
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private spectrum = new Uint8Array(0);
  private listener = new Listener();
  private last = 0;
  source: SoundSource | null = null;

  constructor(private ended: () => void) {}

  async start(source: SoundSource): Promise<void> {
    this.stop();
    let stream: MediaStream;
    try {
      stream = source === 'mic'
        // Die üblichen Sprachfilter würden Musik wegdrücken.
        ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        // Ton gibt es nur zusammen mit einem Bild, das hier niemand auswertet.
        : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: { suppressLocalAudioPlayback: false }, systemAudio: 'include' } as DisplayMediaStreamOptions);
    } catch {
      throw new Error(source === 'mic' ? 'Ohne Erlaubnis für das Mikrofon hört die Show keine Musik.' : 'Es wurde nichts freigegeben.');
    }
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Es kam kein Ton mit. Wähle im Fenster „Gesamter Bildschirm“ und schalte unten den Ton ein.');
    }
    this.stream = stream;
    this.context = new AudioContext();
    void this.context.resume();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.3;
    this.analyser.minDecibels = -85;
    this.analyser.maxDecibels = -18;
    this.context.createMediaStreamSource(stream).connect(this.analyser);
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.listener = new Listener();
    this.last = performance.now();
    this.source = source;
    stream.getAudioTracks()[0].addEventListener('ended', () => { if (this.stream === stream) { this.stop(); this.ended(); } });
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.context?.close();
    this.stream = this.context = this.analyser = this.source = null;
  }

  read(): Sound | null {
    if (!this.analyser || !this.context) return null;
    this.analyser.getByteFrequencyData(this.spectrum);
    const now = performance.now();
    const dt = Math.min(0.25, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const hz = this.context.sampleRate / this.analyser.fftSize;
    const edge = (i: number): number => 35 * (12000 / 35) ** (i / BANDS);
    const raw = Array.from({ length: BANDS }, (_, i) => {
      const a = Math.max(1, Math.floor(edge(i) / hz));
      const b = Math.max(a + 1, Math.ceil(edge(i + 1) / hz));
      let peak = 0;
      for (let n = a; n < b; n++) peak = Math.max(peak, this.spectrum[n] ?? 0);
      return peak / 255;
    });
    return this.listener.hear(raw, dt);
  }
}
