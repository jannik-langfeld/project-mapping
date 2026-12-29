import Peer, { type DataConnection } from 'peerjs';
import { brokerOptions, INPUT_CHANNEL, PEER_PREFIX, readPhone, type FromScan, type PhoneAction, type PhoneInput, type ToPhone } from './protocol';

export interface HostEvents {
  /** Liefert false, wenn kein Platz mehr frei ist. */
  join(token: string): boolean;
  leave(token: string): void;
  input(token: string, input: PhoneInput): void;
  /** Menü am Handy: Runde steuern, Name, Statistik. */
  act?(token: string, action: PhoneAction): void;
  /** Nachrichten des Handy-Scans. */
  scan?(token: string, message: FromScan): void;
}

interface Phone {
  conn: DataConnection;
  last: number;
  seen: number;
}

const randomCode = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

/**
 * Nimmt Handys an. Ein Vermittler im Internet stellt nur den ersten Kontakt her,
 * danach laufen die Eingaben direkt zwischen Handy und diesem Fenster.
 */
export class Host {
  code: string;
  ready = false;
  error = '';
  private peer!: Peer;
  private phones = new Map<string, Phone>();
  private sweep = 0;
  private retry = 0;
  private closed = false;

  /** `storage` merkt sich den Code über das Neuladen hinweg; Spiel und Scan haben je einen eigenen. */
  constructor(private events: HostEvents, private storage = 'project-mapping-code') {
    this.code = sessionStorage.getItem(storage) ?? randomCode();
    this.open();
    // Handys, die ohne Abmeldung verschwinden, fallen nach ein paar Sekunden heraus.
    this.sweep = window.setInterval(() => {
      for (const [token, p] of this.phones) if (performance.now() - p.seen > 8000) this.drop(token, p.conn);
    }, 1000);
  }

  private open(): void {
    sessionStorage.setItem(this.storage, this.code);
    this.peer = new Peer(PEER_PREFIX + this.code, brokerOptions());
    this.peer.on('open', () => {
      this.ready = true;
      this.error = '';
    });
    this.peer.on('connection', (conn) => this.accept(conn));
    this.peer.on('disconnected', () => {
      // Laufende Handys bleiben verbunden, nur neue könnten nicht beitreten.
      this.ready = false;
      this.later(() => !this.peer.destroyed && this.peer.reconnect());
    });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id') {
        this.peer.destroy();
        this.code = randomCode();
        this.later(() => this.open(), 100);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        this.ready = false;
        this.error = 'Keine Verbindung zum Internet. Zum Beitreten wird es kurz gebraucht.';
        if (this.peer.destroyed) this.later(() => this.open());
      } else {
        console.warn('Handyverbindung:', e.type, e.message);
      }
    });
  }

  private later(run: () => void, ms = 3000): void {
    clearTimeout(this.retry);
    this.retry = window.setTimeout(() => { if (!this.closed) run(); }, ms);
  }

  private accept(conn: DataConnection): void {
    const token = String((conn.metadata as { token?: unknown } | undefined)?.token ?? conn.peer).slice(0, 40);
    const fast = conn.peerConnection.createDataChannel('input', INPUT_CHANNEL);
    const receive = (raw: unknown): void => {
      const phone = this.phones.get(token);
      if (phone?.conn !== conn) return;
      const m = readPhone(raw);
      if (!m) return;
      phone.seen = performance.now();
      if (m.t === 'ping') {
        const pong = JSON.stringify({ t: 'pong', at: m.at } satisfies ToPhone);
        if (fast.readyState === 'open') fast.send(pong);
      } else if (m.t === 'in') {
        if (m.n <= phone.last) return;
        phone.last = m.n;
        this.events.input(token, m);
      } else if (m.t === 'pattern' || m.t === 'outline' || m.t === 'surface') {
        this.events.scan?.(token, m);
      } else {
        this.events.act?.(token, m);
      }
    };
    fast.onmessage = (e) => receive(e.data);
    conn.on('data', receive);
    conn.on('open', () => {
      const before = this.phones.get(token);
      if (!before && !this.events.join(token)) {
        conn.send(JSON.stringify({ t: 'full' } satisfies ToPhone));
        setTimeout(() => conn.close(), 500);
        return;
      }
      this.phones.set(token, { conn, last: -1, seen: performance.now() });
      if (!before) return;
      // Sonst holen sich zwei offene Tabs desselben Handys den Platz endlos gegenseitig weg.
      if (before.conn.open) before.conn.send(JSON.stringify({ t: 'replaced' } satisfies ToPhone));
      setTimeout(() => before.conn.close(), 500);
    });
    conn.on('close', () => this.drop(token, conn));
    conn.on('error', () => this.drop(token, conn));
  }

  private drop(token: string, conn: DataConnection): void {
    if (this.phones.get(token)?.conn !== conn) return;
    this.phones.delete(token);
    this.events.leave(token);
    conn.close();
  }

  send(token: string, message: ToPhone): void {
    const conn = this.phones.get(token)?.conn;
    if (conn?.open) conn.send(JSON.stringify(message));
  }

  close(): void {
    this.closed = true;
    clearInterval(this.sweep);
    clearTimeout(this.retry);
    this.phones.clear();
    this.peer.destroy();
  }
}
