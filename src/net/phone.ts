import Peer, { type DataConnection } from 'peerjs';
import { el } from '../dom';
import { brokerOptions, INPUT_CHANNEL, PEER_PREFIX, type FromPhone, type ToPhone } from './protocol';

/** Seite auf dem Handy: links laufen, rechts springen. */
export function startPhone(code: string): void {
  document.title = 'Controller · Project Mapping';
  document.body.className = 'phone';
  const token = sessionStorage.getItem('player') ?? crypto.randomUUID();
  sessionStorage.setItem('player', token);

  const name = el('strong', { textContent: 'Verbinde …' });
  const info = el('span', { textContent: '' });
  const delay = el('span', { className: 'delay' });
  const start = el('button', { textContent: 'Runde starten', hidden: true });
  const thumb = el('div', { className: 'thumb' });
  const move = el('div', { className: 'pad move' }, el('span', { textContent: '◀' }), thumb, el('span', { textContent: '▶' }));
  const jump = el('div', { className: 'pad jump' }, 'Springen');
  document.body.append(el('div', { className: 'bar' }, name, info, delay, start), move, jump);

  let conn: DataConnection | null = null;
  let fast: RTCDataChannel | null = null;
  let peer: Peer | null = null;
  let retry = 0;
  let heard = 0;
  let full = false;
  let n = 0;
  let x = 0;
  let held: 0 | 1 = 0;
  let jumps = 0;
  let rtt = 0;

  const post = (m: FromPhone): void => {
    if (fast?.readyState === 'open') fast.send(JSON.stringify(m));
    else if (conn?.open) conn.send(JSON.stringify(m));
  };
  const send = (): void => post({ t: 'in', n: ++n, x, j: held, c: jumps, r: Math.round(rtt) });

  const receive = (raw: unknown): void => {
    const m = JSON.parse(String(raw)) as ToPhone;
    heard = performance.now();
    if (m.t === 'pong') {
      const now = performance.now() - m.at;
      rtt = rtt ? rtt * 0.8 + now * 0.2 : now;
      delay.textContent = `${Math.round(rtt / 2)} ms`;
    } else if (m.t === 'you') {
      name.textContent = m.name;
      info.textContent = m.text;
      start.hidden = m.phase !== 'lobby';
      document.body.style.setProperty('--player', m.color);
    } else if (m.t === 'buzz') {
      navigator.vibrate?.(m.ms);
    } else {
      full = true;
      name.textContent = 'Alle Plätze sind belegt';
      info.textContent = 'Lade neu, sobald jemand geht.';
    }
  };

  const lost = (text: string): void => {
    if (full) return;
    name.textContent = text;
    info.textContent = 'Neuer Versuch läuft …';
    start.hidden = true;
    clearTimeout(retry);
    retry = window.setTimeout(connect, 1500);
  };

  function connect(): void {
    clearTimeout(retry);
    peer?.destroy();
    fast = null;
    const mine = (peer = new Peer(brokerOptions()));
    const giveUp = window.setTimeout(() => { if (peer === mine && !conn?.open) lost('Keine Verbindung'); }, 12000);
    mine.on('open', () => {
      const c = mine.connect(PEER_PREFIX + code, { metadata: { token }, reliable: true, serialization: 'raw' });
      conn = c;
      c.on('open', () => {
        if (peer !== mine) return;
        clearTimeout(giveUp);
        heard = performance.now();
        name.textContent = 'Verbunden';
        fast = c.peerConnection.createDataChannel('input', INPUT_CHANNEL);
        fast.onmessage = (e) => receive(e.data);
      });
      c.on('data', receive);
      c.on('close', () => { if (peer === mine) lost('Verbindung verloren'); });
    });
    mine.on('error', (e) => {
      if (peer !== mine || conn?.open) return;
      clearTimeout(giveUp);
      lost(e.type === 'peer-unavailable' ? 'Spiel nicht gefunden' : 'Keine Verbindung');
    });
  }

  // ---------- Eingabe ----------
  let moveId: number | null = null;
  const steer = (e: PointerEvent): void => {
    const r = move.getBoundingClientRect();
    const raw = ((e.clientX - r.left) / r.width) * 2 - 1;
    // Kleine tote Zone in der Mitte, voller Ausschlag schon vor dem Rand.
    const next = Math.abs(raw) < 0.08 ? 0 : Math.max(-1, Math.min(1, raw * 1.8));
    thumb.style.translate = `${raw * r.width * 0.5 * 0.8}px 0`;
    if (Math.abs(next - x) > 0.04 || (next === 0) !== (x === 0)) { x = next; send(); }
  };
  // Wischen nach oben springt; so lange der Finger oben bleibt, gilt die Sprungtaste als gehalten.
  let low = { y: 0, at: 0 };
  let swiped = false;
  const swipe = (e: PointerEvent): void => {
    const now = performance.now();
    if (e.clientY > low.y || (now - low.at > 220 && !swiped)) low = { y: e.clientY, at: now };
    if (!swiped && low.y - e.clientY > 36) {
      swiped = true;
      held = 1;
      jumps++;
      send();
    } else if (swiped && low.y - e.clientY < 14) {
      swiped = false;
      held = 0;
    }
  };
  move.addEventListener('pointerdown', (e) => {
    moveId = e.pointerId;
    move.setPointerCapture(e.pointerId);
    move.classList.add('on');
    low = { y: e.clientY, at: performance.now() };
    steer(e);
  });
  move.addEventListener('pointermove', (e) => { if (e.pointerId === moveId) { steer(e); swipe(e); } });
  const release = (e: PointerEvent): void => {
    if (e.pointerId !== moveId) return;
    moveId = null;
    if (swiped) held = 0;
    swiped = false;
    x = 0;
    thumb.style.translate = '0 0';
    move.classList.remove('on');
    send();
  };
  move.addEventListener('pointerup', release);
  move.addEventListener('pointercancel', release);
  jump.addEventListener('pointerdown', (e) => { jump.setPointerCapture(e.pointerId); held = 1; jumps++; jump.classList.add('on'); send(); });
  const letGo = (): void => { held = 0; jump.classList.remove('on'); send(); };
  jump.addEventListener('pointerup', letGo);
  jump.addEventListener('pointercancel', letGo);
  start.onclick = () => { if (conn?.open) conn.send(JSON.stringify({ t: 'start' } satisfies FromPhone)); };
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart']) document.addEventListener(type, (e) => e.preventDefault());

  let lock: WakeLockSentinel | null = null;
  const awake = async (): Promise<void> => {
    if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  };
  document.addEventListener('visibilitychange', () => {
    x = 0;
    held = 0;
    void awake();
  });
  document.addEventListener('pointerup', () => void awake());

  // Dauerndes Senden hält das WLAN des Handys wach; sonst kommt der erste Druck verspätet an.
  setInterval(send, 25);
  setInterval(() => {
    post({ t: 'ping', at: performance.now() });
    if (conn?.open && performance.now() - heard > 5000) { conn.close(); lost('Verbindung verloren'); }
  }, 500);
  connect();
}
