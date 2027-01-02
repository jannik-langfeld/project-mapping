import Peer, { type DataConnection } from 'peerjs';
import { el } from '../dom';
import { readSkin, SKINS } from '../game/skins';
import { createJoin, createMenu } from './menu';
import { icon } from './art';
import { createShop } from './shop';
import { createDeck, isTurned } from './pads';
import { brokerOptions, cleanName, INPUT_CHANNEL, PEER_PREFIX, type ControllerId, type FromPhone, type PhoneAction, type ToPhone } from './protocol';

/** Tote Zone in der Mitte, danach von 0 bis 1 gleichmäßig ansteigend. */
const axis = (v: number, dead: number): number => (Math.abs(v) < dead ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - dead) / (0.92 - dead)));
/** Kleine tote Zone, in der Mitte fein und ohne Sprung am Rand der toten Zone. */
const aimCurve = (v: number): number => {
  const k = axis(v, 0.1);
  return Math.round(Math.sign(k) * Math.abs(k) ** 1.35 * 1000) / 1000;
};
const round = (v: number): number => Math.round(v * 100) / 100;

/** Seite auf dem Handy: links laufen und hochwischen, rechts springen und je nach Spiel zielen. */
export function startPhone(code: string): void {
  document.title = 'Controller · Project Mapping';
  document.body.className = 'phone';
  // Bleibt auch in einem neuen Tab gleich, damit Farbe und Leben beim erneuten Scannen erhalten sind.
  const token = localStorage.getItem('player') ?? crypto.randomUUID();
  localStorage.setItem('player', token);
  let person = cleanName(localStorage.getItem('name'));

  const kept = readSkin(localStorage.getItem('skin'));
  /** Beim ersten Mal ein zufälliger Vorschlag, damit nicht alle gleich aussehen. */
  let skin = kept ?? SKINS[Math.floor(Math.random() * SKINS.length)].id;
  /** Selbst gewählt oder schon bestätigt. Sonst darf der Laptop die Figur nehmen, die er zum Namen kennt. */
  let sure = kept !== null;

  const name = el('strong', { textContent: 'Verbinde …' });
  const info = el('span', { textContent: '' });
  const delay = el('span', { className: 'delay' });
  const start = el('button', { className: 'start', textContent: 'Runde starten', hidden: true });
  const thumb = el('div', { className: 'thumb' });
  const move = el('div', { className: 'pad move' }, el('span', { textContent: '◀' }), thumb, el('span', { textContent: '▶' }));
  const jumpText = el('span', { textContent: 'Springen' });
  const jump = el('div', { className: 'pad jump' }, icon('jump'), jumpText);
  const open = el('button', { className: 'open-menu', textContent: 'Menü' });
  const shootText = el('span', { textContent: 'Schießen' });
  const shoot = el('div', { className: 'pad shoot' }, icon('aim'), shootText);
  const flash = el('div', { className: 'flash' });
  document.body.append(el('div', { className: 'bar' }, el('div', { className: 'who' }, name, info), delay, start, open), move, el('div', { className: 'right-side' }, shoot, jump));

  let conn: DataConnection | null = null;
  let fast: RTCDataChannel | null = null;
  let peer: Peer | null = null;
  let retry = 0;
  let heard = 0;
  /** Kein Platz oder in einem anderen Tab ersetzt: nicht von selbst neu verbinden. */
  let full = false;
  let paused = false;
  let n = 0;
  let x = 0;
  let held: 0 | 1 = 0;
  let jumps = 0;
  let aim = 0;
  let trigger: 0 | 1 = 0;
  let shots = 0;
  let shooter = false;
  let dir: [number, number] | 0 = 0;
  const saved = Number(localStorage.getItem('controller'));
  let controller: ControllerId = saved === 2 || saved === 3 ? saved : 1;
  let rtt = 0;

  const post = (m: FromPhone): void => {
    if (fast?.readyState === 'open') fast.send(JSON.stringify(m));
    else if (conn?.open) conn.send(JSON.stringify(m));
  };
  /** Über den verlässlichen Kanal, denn ein Knopfdruck im Menü wird nicht wiederholt. */
  const act = (action: PhoneAction): void => { if (conn?.open) conn.send(JSON.stringify(action)); };
  const send = (): void => post({ t: 'in', n: ++n, x, j: held, c: jumps, a: aim, f: trigger, s: shots, d: dir, k: shooter ? controller : 1, r: Math.round(rtt) });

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
      // Sonst tauschen zwei gleichnamige Personen nach dem Neuladen ihre Statistik.
      if (m.person && m.person !== person) localStorage.setItem('name', (person = m.person));
      if (m.person) {
        localStorage.setItem('skin', (skin = m.skin));
        sure = true;
        join.suggest(skin);
      }
      start.hidden = m.phase !== 'lobby' && !m.paused;
      paused = m.paused;
      start.textContent = paused ? 'Weiter' : 'Runde starten';
      menu.update(m);
      shootText.textContent = m.labels[0];
      jumpText.textContent = m.labels[1];
      document.body.classList.toggle('wait', m.wait);
      deck.update(m);
      if (shooter !== (m.pad === 'shoot')) {
        shooter = m.pad === 'shoot';
        document.body.classList.toggle('shooter', shooter);
        rest();
      }
      document.body.style.setProperty('--player', m.color);
    } else if (m.t === 'buzz') {
      navigator.vibrate?.(m.ms);
      // Das iPhone kann im Browser nicht vibrieren, dort blitzt der Rand auf.
      flash.animate({ opacity: [1, 0] }, 120 + m.ms);
    } else if (m.t === 'shop') {
      shop.update(m);
    } else if (m.t === 'stats') {
      menu.stats(m.board);
    } else if (m.t === 'replaced') {
      full = true;
      start.hidden = true;
      name.textContent = 'Du spielst in einem anderen Tab';
      info.textContent = 'Lade neu, um hier weiterzuspielen.';
    } else if (m.t === 'full') {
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
        act({ t: 'name', name: person, skin, sure });
        fast = c.peerConnection.createDataChannel('input', INPUT_CHANNEL);
        fast.onmessage = (e) => receive(e.data);
      });
      c.on('data', (raw) => { if (peer === mine) receive(raw); });
      c.on('close', () => { if (peer === mine) lost('Verbindung verloren'); });
    });
    mine.on('error', (e) => {
      if (peer !== mine || conn?.open) return;
      clearTimeout(giveUp);
      lost(e.type === 'peer-unavailable' ? 'Spiel nicht gefunden' : 'Keine Verbindung');
    });
  }

  // ---------- Controller 2 und 3 ----------
  let planned = 0;
  /** Höchstens alle 8 ms senden, aber den letzten Stand nie liegen lassen. */
  const soon = (): void => {
    if (planned) return;
    planned = window.setTimeout(() => { planned = 0; }, 8);
    send();
    changedSince = false;
  };
  let changedSince = false;
  setInterval(() => { if (changedSince && !planned) soon(); }, 8);
  const deck = createDeck({
    set(change) {
      const urgent = (change.trigger ?? trigger) !== trigger || (change.held ?? held) !== held;
      x = change.x ?? x;
      dir = change.dir ?? dir;
      held = change.held ?? held;
      trigger = change.trigger ?? trigger;
      changedSince = true;
      if (urgent) send();
      else soon();
    },
    jump() { jumps++; held = 1; navigator.vibrate?.(12); send(); },
    shoot() { shots++; trigger = 1; send(); },
  });
  const menu = createMenu({
    act: (action) => act(action),
    opened: () => { deck.release(); rest(); },
    controller: () => controller,
    useController: (id) => { useController(id); deck.chosen(id); },
    rename: () => { document.body.classList.add('naming'); join.show(person, skin, true); },
  });
  open.onclick = menu.toggle;
  const shop = createShop((action) => act(action), () => { deck.release(); rest(); });
  open.before(shop.button);
  const join = createJoin((wish, picked) => {
    const next = cleanName(wish);
    if (!next) return;
    // Ein anderer Name ist eine andere Person mit eigener Figur.
    sure = picked !== null || (sure && next === person);
    skin = picked ?? skin;
    person = next;
    localStorage.setItem('name', person);
    join.node.hidden = true;
    document.body.classList.remove('naming');
    goFull();
    if (peer) act({ t: 'name', name: person, skin, sure });
    else connect();
  });
  document.body.append(flash, deck.node, shop.node, menu.node, join.node);

  const useController = (id: ControllerId): void => {
    deck.release();
    rest();
    controller = id;
    localStorage.setItem('controller', String(id));
    document.body.classList.toggle('c2', id === 2);
    document.body.classList.toggle('c3', id === 3);
    deck.show(id);
  };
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

  // Joystick: Die Mitte ist dort, wo der Daumen aufsetzt.
  const REACH = 58;
  /** Zielen bekommt mehr Weg, damit ein Pixel nur ein kleiner Winkel ist. */
  const REACH_AIM = 84;
  let origin = { x: 0, y: 0 };
  // Hochkant gehalten ist die Shooter-Seite um 90 Grad gedreht, damit sie auch bei gesperrter Drehung quer passt.
  const turned = (): boolean => shooter && isTurned();
  const stick = (e: PointerEvent): void => {
    const sx = e.clientX - origin.x;
    const sy = e.clientY - origin.y;
    let [dx, dy] = turned() ? [sy, -sx] : [sx, sy];
    // Beide Achsen getrennt begrenzen: Wer voll läuft, kann trotzdem ganz hoch zielen.
    // Wer weiterzieht, nimmt die Mitte mit; so reagiert der Richtungswechsel sofort.
    const overX = dx - Math.max(-REACH, Math.min(REACH, dx));
    const overY = dy - Math.max(-REACH_AIM, Math.min(REACH_AIM, dy));
    dx -= overX;
    dy -= overY;
    origin.x += turned() ? -overY : overX;
    origin.y += turned() ? overX : overY;
    thumb.style.translate = `${dx}px ${dy}px`;
    x = round(axis(dx / REACH, 0.25));
    aim = aimCurve(dy / REACH_AIM);
    send();
  };
  const placeStick = (e: PointerEvent): void => {
    const r = move.getBoundingClientRect();
    const [px, py] = turned() ? [e.clientY - r.top, r.right - e.clientX] : [e.clientX - r.left, e.clientY - r.top];
    thumb.style.left = `${px - 38}px`;
    thumb.style.top = `${py - 38}px`;
    origin = { x: e.clientX, y: e.clientY };
  };
  function rest(): void {
    moveId = null;
    x = 0;
    aim = 0;
    dir = 0;
    held = 0;
    trigger = 0;
    thumb.removeAttribute('style');
    for (const pad of [move, jump, shoot]) pad.classList.remove('on');
    send();
  }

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
    if (moveId !== null) return;
    moveId = e.pointerId;
    move.setPointerCapture(e.pointerId);
    move.classList.add('on');
    low = { y: e.clientY, at: performance.now() };
    if (shooter) placeStick(e);
    else steer(e);
  });
  move.addEventListener('pointermove', (e) => { if (e.pointerId === moveId) {
    if (shooter) return stick(e);
    steer(e);
    swipe(e);
  } });
  const release = (e: PointerEvent): void => {
    if (e.pointerId !== moveId) return;
    moveId = null;
    if (swiped) held = 0;
    swiped = false;
    x = 0;
    aim = 0;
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

  shoot.addEventListener('pointerdown', (e) => { shoot.setPointerCapture(e.pointerId); trigger = 1; shots++; shoot.classList.add('on'); send(); });
  const stopFire = (): void => { trigger = 0; shoot.classList.remove('on'); send(); };
  shoot.addEventListener('pointerup', stopFire);
  shoot.addEventListener('pointercancel', stopFire);

  start.onclick = () => act({ t: paused ? 'resume' : 'start' });

  /** Immer Vollbild: Der Browser erlaubt es nur nach einem Tipp. Auf dem iPhone gibt es das für Webseiten nicht. */
  const goFull = (): void => {
    if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
  };
  // Wer das Vollbild verlässt oder die App wechselt, ist mit dem nächsten Tipp wieder drin.
  document.addEventListener('pointerup', () => { if (!document.body.classList.contains('naming')) goFull(); });
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart']) document.addEventListener(type, (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });

  let lock: WakeLockSentinel | null = null;
  const awake = async (): Promise<void> => {
    if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  };
  document.addEventListener('visibilitychange', () => {
    deck.release();
    rest();
    void awake();
  });
  document.addEventListener('pointerup', () => void awake());

  // Dauerndes Senden hält das WLAN des Handys wach; sonst kommt der erste Druck verspätet an.
  setInterval(send, 25);
  setInterval(() => {
    post({ t: 'ping', at: performance.now() });
    if (conn?.open && performance.now() - heard > 5000) { conn.close(); lost('Verbindung verloren'); }
  }, 500);
  useController(controller);
  document.body.classList.add('naming');
  join.show(person, skin);
  // Bekannte sind sofort wieder im Spiel, der Tipp holt nur noch das Vollbild.
  if (person) connect();
}
