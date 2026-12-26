import { el } from '../dom';
import type { ControllerId } from './protocol';

/** Was die neuen Controller an die Verbindung melden. */
export interface PadOutput {
  x: number;
  dir: [number, number] | 0;
  held: 0 | 1;
  trigger: 0 | 1;
}
export interface PadActions {
  /** Neue Werte übernehmen und senden. */
  set(change: Partial<PadOutput>): void;
  jump(): void;
  shoot(): void;
}
export interface Deck {
  node: HTMLElement;
  show(id: ControllerId): void;
  /** Tippen auf die Auswahl; das iPhone gibt die Sensoren nur direkt nach einem Tipp frei. */
  chosen(id: ControllerId): void;
  update(m: { tank: boolean; labels: [string, string] }): void;
  release(): void;
}

const BASE = 62;
const round = (v: number): number => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const ramp = (v: number, dead: number, full: number): number =>
  Math.abs(v) < dead ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - dead) / (full - dead));

/** Hochkant ist die Seite um 90 Grad gedreht, damit sie auch bei gesperrter Drehung quer passt. */
export const isTurned = (): boolean => innerHeight > innerWidth;
export function localPoint(e: PointerEvent, node: HTMLElement): { x: number; y: number } {
  const r = node.getBoundingClientRect();
  return isTurned() ? { x: e.clientY - r.top, y: r.right - e.clientX } : { x: e.clientX - r.left, y: e.clientY - r.top };
}

/**
 * Erkennt „Daumen nach oben“, egal wo der Daumen gerade steht.
 * Ein kleines Stück zurück reicht für den nächsten Sprung.
 */
export class Lift {
  private low = 0;
  private high = 0;
  up = false;

  constructor(private distance: number) {}

  begin(y: number): void {
    this.low = this.high = y;
    this.up = false;
  }

  /** Meldet einen neuen Sprung. */
  move(y: number): boolean {
    if (!this.up) {
      this.low = Math.max(this.low, y);
      if (this.low - y < this.distance) return false;
      this.up = true;
      this.high = y;
      return true;
    }
    this.high = Math.min(this.high, y);
    if (y - this.high > this.distance * 0.4) {
      this.up = false;
      this.low = y;
    }
    return false;
  }
}

/**
 * Wie weit das quer gehaltene Handy nach rechts geneigt ist, in Grad.
 * Zählt beides: drehen wie ein Lenkrad und flach zur Seite kippen. Bezug ist die Schwerkraft, deshalb driftet nichts.
 */
export function leanOf(beta: number, flipped: boolean): number {
  const lean = (Math.asin(Math.sin((beta * Math.PI) / 180)) * 180) / Math.PI;
  return flipped ? -lean : lean;
}

/** Ab wann die Figur losläuft und ab wann sie voll rennt, in Grad. */
const LEAN_START = 4;
const LEAN_FULL = 17;

interface Stick {
  zone: HTMLElement;
  base: HTMLElement;
  knob: HTMLElement;
}

export function createDeck(actions: PadActions): Deck {
  const makeStick = (side: string, hint: string): Stick => {
    const knob = el('div', { className: 'knob' });
    const base = el('div', { className: 'base' }, el('i', { className: 'ring' }), knob);
    const zone = el('div', { className: `zone ${side}` }, base, el('small', { textContent: hint }));
    return { zone, base, knob };
  };
  const left = makeStick('run', '');
  const right = makeStick('aim', '');
  const needle = el('div', { className: 'needle' });
  const gauge = el('div', { className: 'gauge' }, needle);
  const allow = el('button', { textContent: 'Kippen erlauben', hidden: true });
  const middle = el('button', { textContent: 'Mitte setzen' });
  const jumpText = el('strong', { textContent: 'Springen' });
  const jumpPad = el('div', { className: 'zone leap' }, el('div', { className: 'chevrons', textContent: '︿' }), jumpText);
  const node = el('div', { className: 'deck' }, left.zone, jumpPad, el('div', { className: 'tilt' }, gauge, middle, allow), right.zone);

  let id: ControllerId = 1;
  let tank = false;
  const lost: (() => void)[] = [];

  // ---------- Linker Joystick: laufen, hoch springt ----------
  /** Verfolgt genau einen Finger auf einer Fläche. */
  const track = (zone: HTMLElement, down: (p: { x: number; y: number }) => void, move: (p: { x: number; y: number }) => void, up: () => void): void => {
    let pointer: number | null = null;
    const end = (): void => {
      if (pointer === null) return;
      pointer = null;
      zone.classList.remove('on');
      up();
    };
    zone.addEventListener('pointerdown', (e) => {
      if (pointer !== null) return;
      pointer = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      zone.classList.add('on');
      down(localPoint(e, zone));
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === pointer) for (const c of e.getCoalescedEvents?.().slice(-1) ?? []) move(localPoint(c, zone));
    });
    for (const type of ['pointerup', 'pointercancel'] as const) zone.addEventListener(type, (e) => { if (e.pointerId === pointer) end(); });
    lost.push(end);
  };
  const placeBase = (s: Stick, p: { x: number; y: number }): void => {
    s.base.style.left = `${p.x}px`;
    s.base.style.top = `${p.y}px`;
  };
  const resetStick = (s: Stick): void => {
    s.base.removeAttribute('style');
    s.knob.removeAttribute('style');
  };

  const runLift = new Lift(24);
  let runFrom = { x: 0, y: 0 };
  track(left.zone, (p) => {
    runFrom = p;
    placeBase(left, p);
    runLift.begin(p.y);
  }, (p) => {
    // Laufen hängt nur an links und rechts: Hochschieben zum Springen bremst nicht.
    const dx = p.x - runFrom.x;
    if (Math.abs(dx) > BASE) runFrom.x = p.x - Math.sign(dx) * BASE;
    const dy = p.y - runFrom.y;
    if (Math.abs(dy) > BASE) runFrom.y = p.y - Math.sign(dy) * BASE;
    placeBase(left, runFrom);
    left.knob.style.translate = `${p.x - runFrom.x}px ${p.y - runFrom.y}px`;
    if (runLift.move(p.y)) actions.jump();
    left.zone.classList.toggle('lift', runLift.up);
    const x = round(ramp((p.x - runFrom.x) / BASE, 0.16, 0.62));
    actions.set({ x, held: runLift.up ? 1 : 0 });
  }, () => {
    resetStick(left);
    left.zone.classList.remove('lift');
    actions.set({ x: 0, held: 0 });
  });

  // ---------- Rechter Joystick: zielen, außen schießen ----------
  let aimFrom = { x: 0, y: 0 };
  let firing = false;
  const setFire = (on: boolean): void => {
    if (on === firing) return;
    firing = on;
    if (on) actions.shoot();
    right.zone.classList.toggle('fire', on);
  };
  track(right.zone, (p) => {
    aimFrom = p;
    placeBase(right, p);
  }, (p) => {
    const dx = p.x - aimFrom.x;
    const dy = p.y - aimFrom.y;
    const d = Math.hypot(dx, dy);
    const k = Math.min(1, BASE / Math.max(1, d));
    if (k < 1) aimFrom = { x: p.x - dx * k, y: p.y - dy * k };
    placeBase(right, aimFrom);
    right.knob.style.translate = `${dx * k}px ${dy * k}px`;
    const far = Math.min(1, d / BASE);
    // Beim Panzer lädt das Halten die Kraft auf; dort feuert erst das Loslassen.
    setFire(far > (firing ? 0.5 : 0.62) || (tank && firing));
    actions.set({ dir: far > 0.2 ? [round(dx / d), round(dy / d)] : 0, trigger: firing ? 1 : 0 });
  }, () => {
    setFire(false);
    resetStick(right);
    actions.set({ dir: 0, trigger: 0 });
  });

  // ---------- Controller 3: kippen läuft, linker Daumen springt ----------
  track(jumpPad, () => actions.jump(), () => undefined, () => actions.set({ held: 0 }));

  let lean = 0;
  let zero = 0;
  let felt = false;
  let listening = false;
  const onTilt = (e: DeviceOrientationEvent): void => {
    if (e.beta === null) return;
    felt = true;
    allow.hidden = true;
    middle.hidden = false;
    const angle = (window as unknown as { orientation?: number }).orientation ?? screen.orientation?.angle ?? 0;
    lean = leanOf(e.beta, !isTurned() && (angle === 270 || angle === -90));
    if (id !== 3) return;
    const x = round(ramp(lean - zero, LEAN_START, LEAN_FULL));
    needle.style.rotate = `${clamp(lean - zero, -40, 40)}deg`;
    gauge.classList.toggle('on', x !== 0);
    actions.set({ x });
  };
  const listen = async (): Promise<void> => {
    const sensor = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    try {
      const answer = (await sensor?.requestPermission?.()) ?? 'granted';
      if (answer !== 'granted') throw new Error(answer);
      if (!listening) addEventListener('deviceorientation', onTilt);
      listening = true;
      setTimeout(() => {
        if (felt || id !== 3) return;
        allow.hidden = false;
        middle.hidden = true;
        allow.textContent = 'Kein Sensor gefunden';
      }, 1500);
    } catch {
      allow.hidden = false;
      middle.hidden = true;
      allow.textContent = 'Kippen erlauben';
    }
  };
  allow.onclick = () => void listen();
  middle.onclick = () => { zero = lean; };

  const texts = (): void => {
    left.zone.querySelector('small')!.textContent = tank ? 'Fahren · hoch wechselt Geschoss' : 'Laufen · hoch springt';
    right.zone.querySelector('small')!.textContent = tank ? 'Zielen · außen Kraft laden · loslassen feuert' : 'Zielen · außen schießen';
  };

  return {
    node,
    show(next) {
      id = next;
      texts();
      if (id === 3 && !listening) {
        const sensor = window.DeviceOrientationEvent as unknown as { requestPermission?: unknown } | undefined;
        // Nach dem Neuladen braucht das iPhone erst wieder einen Tipp.
        if (sensor?.requestPermission) { allow.hidden = false; middle.hidden = true; } else void listen();
      }
    },
    chosen(next) {
      if (next === 3) void listen();
    },
    update(m) {
      tank = m.tank;
      jumpText.textContent = m.labels[1];
      texts();
    },
    release() {
      lost.forEach((end) => end());
      actions.set({ x: 0 });
    },
  };
}
