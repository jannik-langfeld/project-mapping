import Peer, { type DataConnection } from 'peerjs';
import { el } from '../dom';
import { distance, type Vec2 } from '../geometry';
import { brokerOptions, PEER_PREFIX, type FromPhone, type ToPhone } from '../net/protocol';
import { bestPhoto, Finder, type Photo } from './outline';
import { Room } from './place';
import { packScan } from './save';
import { ALL_STEPS, BLACK, coverage, Decoder, FIRST, shift, STEPS, WHITE, type ScanMap } from './stripes';

/** Längste Seite, mit der gerechnet wird. Mehr kostet nur Zeit, die feinsten Streifen sind auch so zu sehen. */
const LONGEST = 1280;
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Seite auf dem Handy: Kamera zeigen, Streifen filmen, danach Möbel auf dem Foto antippen. */
export function startScanner(code: string): void {
  document.title = 'Handy-Scan · Project Mapping';
  document.body.className = 'scanner';
  const token = sessionStorage.getItem('player') ?? crypto.randomUUID();
  sessionStorage.setItem('player', token);

  const title = el('strong');
  const info = el('span');
  const progress = el('progress', { max: ALL_STEPS, value: 0, hidden: true });
  const video = el('video', { muted: true, playsInline: true, autoplay: true, hidden: true });
  const photo = el('canvas', { hidden: true });
  const buttons = el('div', { className: 'row' });
  document.body.append(el('div', { className: 'words' }, title, info, progress), el('div', { className: 'view' }, video, photo), buttons);

  const say = (head: string, text: string, ...choice: [string, () => void, boolean?][]): void => {
    title.textContent = head;
    info.textContent = text;
    buttons.replaceChildren(...choice.map(([textContent, onclick, main]) => el('button', { textContent, onclick, className: main ? 'primary' : '' })));
  };

  // ---------- Verbindung ----------
  let conn: DataConnection | null = null;
  let peer: Peer | null = null;
  let retry = 0;
  let aspect = 16 / 9;
  let shown: ((n: number) => void) | null = null;
  const post = (m: FromPhone): void => { if (conn?.open) conn.send(JSON.stringify(m)); };

  function connect(): void {
    clearTimeout(retry);
    peer?.destroy();
    conn = null;
    const mine = (peer = new Peer(brokerOptions()));
    const again = (): void => {
      if (peer !== mine) return;
      clearTimeout(retry);
      retry = window.setTimeout(connect, 1500);
      if (stage === 'start') say('Verbinde …', 'Klappt das länger nicht, lade am Laptop den Scan neu.');
    };
    retry = window.setTimeout(again, 12000);
    mine.on('open', () => {
      const c = mine.connect(PEER_PREFIX + code, { metadata: { token }, reliable: true, serialization: 'raw' });
      c.on('open', () => {
        if (peer !== mine) return;
        clearTimeout(retry);
        conn = c;
        if (stage === 'start') intro();
        else if (stage === 'photo') preview();
      });
      c.on('data', (raw) => {
        const m = JSON.parse(String(raw)) as ToPhone;
        if (m.t === 'shown') { aspect = m.aspect; shown?.(m.n); }
        else if (m.t === 'saved') saved();
      });
      c.on('close', () => { conn = null; again(); });
    });
    mine.on('error', () => { if (!conn?.open) again(); });
  }
  setInterval(() => post({ t: 'ping', at: performance.now() }), 1000);

  // ---------- Kamera ----------
  let stage: 'start' | 'camera' | 'measure' | 'photo' = 'start';
  let stream: MediaStream | null = null;
  let lock: WakeLockSentinel | null = null;

  function intro(): void {
    stage = 'start';
    say('Möbel scannen', 'Lehne das Handy fest an, am besten einen Meter neben dem Beamer. Mach das Licht im Zimmer möglichst aus.', ['Kamera starten', () => void openCamera(), true]);
  }

  async function openCamera(): Promise<void> {
    say('Kamera startet …', 'Erlaube den Zugriff, falls das Handy danach fragt.');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch {
      return say('Kein Zugriff auf die Kamera', 'Erlaube die Kamera für diese Seite in den Einstellungen des Browsers.', ['Noch einmal', () => void openCamera(), true]);
    }
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
    video.srcObject = stream;
    video.hidden = false;
    photo.hidden = true;
    await video.play().catch(() => undefined);
    aim();
  }

  function aim(): void {
    stage = 'camera';
    progress.hidden = true;
    say('Ist der weiße Rahmen ganz zu sehen?', 'Dann starte den Scan und fass das Handy rund 20 Sekunden nicht mehr an. Quer gehalten wird es genauer.', ['Scan starten', () => void run(), true]);
  }

  function closeCamera(): void {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    void lock?.release();
  }

  // ---------- Messen ----------
  const work = el('canvas');
  const paper = work.getContext('2d', { willReadFrequently: true })!;

  const nextFrame = (): Promise<void> => new Promise((done) => {
    const late = window.setTimeout(done, 250);
    const ready = (): void => { clearTimeout(late); done(); };
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(ready);
    else setTimeout(ready, 40);
  });

  /** Unterschied zweier aufeinanderfolgender Bilder, wenn sich nichts ändert; jede Kamera rauscht anders. */
  let calm = 2;
  const change = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
    let sum = 0;
    let n = 0;
    for (let i = 1; i < a.length; i += 148) { sum += Math.abs(a[i] - b[i]); n++; }
    return sum / n;
  };
  const look = async (): Promise<Uint8ClampedArray> => {
    await nextFrame();
    paper.drawImage(video, 0, 0, work.width, work.height);
    return paper.getImageData(0, 0, work.width, work.height).data;
  };
  /** Wartet, bis das Bild ruht: Handys mischen beim Filmen alte Bilder unter und regeln Schärfe und Helligkeit nach. */
  async function still(): Promise<void> {
    let before = await look();
    for (let k = 0; k < 8; k++) {
      const now = await look();
      if (change(before, now) < calm * 1.5 + 0.4) return;
      before = now;
    }
  }

  /** Verhindert, dass die Kamera zwischen den Streifen neu scharf stellt. Nicht jedes Handy lässt das zu. */
  async function holdFocus(): Promise<void> {
    const track = stream?.getVideoTracks()[0];
    const now = track?.getSettings() as { focusDistance?: number } | undefined;
    const can = track?.getCapabilities?.() as { focusMode?: string[] } | undefined;
    if (!now?.focusDistance || !can?.focusMode?.includes('manual')) return;
    await track!.applyConstraints({ advanced: [{ focusMode: 'manual', focusDistance: now.focusDistance } as MediaTrackConstraintSet] }).catch(() => undefined);
  }

  async function snapshot(): Promise<Photo> {
    const data = await look();
    return { width: work.width, height: work.height, data };
  }

  /** Mittelt mehrere Kamerabilder gegen das Rauschen. */
  async function grab(count: number): Promise<Float32Array> {
    const luma = new Float32Array(work.width * work.height);
    for (let k = 0; k < count; k++) {
      const data = await look();
      for (let i = 0; i < luma.length; i++) luma[i] += (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) / count;
    }
    return luma;
  }

  /** Bittet den Beamer um ein Muster und wartet, bis es dort im Bild ist. */
  const show = (n: number): Promise<void> => new Promise((done, fail) => {
    const late = window.setTimeout(() => fail(new Error('Der Beamer antwortet nicht. Ist das Beamerfenster noch offen und zu sehen?')), 4000);
    shown = (got) => { if (got === n) { clearTimeout(late); done(); } };
    post({ t: 'pattern', n });
  });

  const mean = (l: Float32Array): number => l.reduce((s, v) => s + v, 0) / l.length;

  /** Misst, wie lange ein neues Bild vom Beamer bis in die Kamera braucht. */
  async function delay(): Promise<number> {
    await show(BLACK);
    await pause(900);
    const dark = mean(await grab(2));
    await show(WHITE);
    const start = performance.now();
    const seen: [number, number][] = [];
    while (performance.now() - start < 1200) seen.push([performance.now() - start, mean(await grab(1)) - dark]);
    const most = Math.max(...seen.map(([, v]) => v));
    if (most < 4) throw new Error('Die Kamera sieht das Beamerbild nicht. Mach das Licht aus und richte das Handy auf den weißen Rahmen.');
    return seen.find(([, v]) => v > most * 0.8)![0];
  }

  async function run(): Promise<void> {
    stage = 'measure';
    progress.hidden = false;
    progress.value = 0;
    last = null;
    try {
      for (let s = 3; s > 0; s--) { say(`Los geht es in ${s}`, 'Handy jetzt loslassen.'); await pause(1000); }
      say('Scan läuft …', 'Nicht anfassen und nicht durchs Bild laufen.');
      const k = Math.min(1, LONGEST / Math.max(video.videoWidth, video.videoHeight));
      work.width = Math.round(video.videoWidth * k);
      work.height = Math.round(video.videoHeight * k);
      const settle = Math.min(1100, (await delay()) + 120);
      const [one, two, three] = [await look(), await look(), await look()];
      calm = Math.max(change(one, two), change(two, three));
      await holdFocus();
      await still();
      const before = await grab(2);
      const decoder = new Decoder(work.width, work.height);
      for (let n = FIRST; n < STEPS; n++) {
        await show(n);
        // Beim ersten Muster muss sich erst noch die Belichtung der Kamera einpendeln.
        await pause(n === FIRST ? settle + 900 : settle);
        await still();
        decoder.add(n, await grab(3));
        progress.value = n;
      }
      await show(WHITE);
      await pause(settle + 900);
      const after = await grab(2);
      const photos = [await snapshot()];
      for (let n = STEPS; n < ALL_STEPS; n++) {
        await show(n);
        await pause(settle + 500);
        photos.push(await snapshot());
        progress.value = n;
      }
      post({ t: 'pattern', n: -1 });
      if (shift(before, after, work.width) > 3) throw new Error('Das Handy hat sich bewegt. Lehne es fester an und fass es während des Scans nicht an.');
      say('Wird berechnet …', 'Dauert nur einen Moment.');
      await pause(50);
      const map = decoder.finish();
      const best = bestPhoto(photos, map);
      last = { photo: best, map };
      if (coverage(map) < 0.04) throw new Error('Zu wenig vom Beamerbild erkannt. Mach es dunkler oder stell das Handy näher heran.');
      room = new Room(map, aspect);
      finder = new Finder(best, room);
      paper.putImageData(new ImageData(new Uint8ClampedArray(best.data), work.width, work.height), 0, 0);
      frame = room.frame();
      done = [];
      quad = null;
      closeCamera();
      progress.hidden = true;
      stage = 'photo';
      photo.hidden = false;
      choose(PICK, room.advice() ?? 'Oder zieh mit dem Finger ein Viereck darüber. Der Umriss erscheint auch auf der Wand.');
    } catch (error) {
      post({ t: 'pattern', n: -1 });
      aim();
      if (last) buttons.prepend(el('button', { textContent: 'Scan sichern', onclick: () => void keep() }));
      title.textContent = 'Das hat nicht geklappt';
      info.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  // ---------- Foto ----------
  const PICK = 'Tippe auf ein Möbel oder Bild';
  let last: { photo: Photo; map: ScanMap } | null = null;
  let room: Room | null = null;
  let finder: Finder | null = null;
  let frame: Vec2[] | null = null;
  let quad: Vec2[] | null = null;
  let done: Vec2[][] = [];
  let held: { corner: number; dx: number; dy: number } | null = null;
  let sent = 0;
  /** Aufgezogenes Viereck, solange der Finger noch liegt. */
  let pull: { from: Vec2; to: Vec2 } | null = null;

  /** Gibt den Scan als Bild heraus, zum Beispiel um ihn zur Fehlersuche zu verschicken. */
  async function keep(): Promise<void> {
    if (!last) return;
    const all = packScan(last.photo, last.map);
    const sheet = el('canvas', { width: all.width, height: all.height });
    sheet.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(all.data), all.width, all.height), 0, 0);
    const blob = await new Promise<Blob | null>((r) => sheet.toBlob(r, 'image/png'));
    if (!blob) return;
    const file = new File([blob], `handy-scan-${aspect.toFixed(4)}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => undefined);
    const link = el('a', { href: URL.createObjectURL(blob), download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  function choose(head: string, text: string): void {
    const again: [string, () => void] = ['Neu scannen', () => { post({ t: 'outline', p: null }); void openCamera(); }];
    if (quad) say(head, text, ['Verwerfen', () => { quad = null; preview(); choose(PICK, 'Oder zieh mit dem Finger ein Viereck darüber.'); }], ['Übernehmen', take, true]);
    else say(head, text, again, ['Scan sichern', () => void keep()]);
    paint();
  }

  /** Zeigt den Umriss auf der Wand, damit man dort sieht, ob er sitzt. */
  function preview(): Vec2[] | null {
    const points = quad && room ? room.toBeamer(quad) : null;
    post({ t: 'outline', p: points });
    sent = performance.now();
    return points;
  }

  function take(): void {
    const points = quad && room?.toBeamer(quad);
    if (!points) return choose('Hier passt es nicht', 'An diese Stelle kommt zu wenig Beamerlicht. Verschiebe die Ecken.');
    if (!conn?.open) return choose('Keine Verbindung', 'Einen Moment, es wird neu verbunden. Tippe dann noch einmal auf Übernehmen.');
    post({ t: 'surface', p: points });
  }

  function saved(): void {
    if (!quad) return;
    done.push(quad);
    quad = null;
    navigator.vibrate?.(30);
    choose('Fläche übernommen', 'Tippe auf das nächste Möbel, oder klicke am Laptop auf Fertig.');
  }

  /** Lage des Fotos auf dem Bildschirm. */
  const fit = (): { k: number; x: number; y: number } => {
    const [w, h] = [photo.clientWidth, photo.clientHeight];
    const k = Math.min(w / work.width, h / work.height);
    return { k, x: (w - work.width * k) / 2, y: (h - work.height * k) / 2 };
  };
  const spot = (e: PointerEvent): Vec2 => {
    const r = photo.getBoundingClientRect();
    const f = fit();
    return { x: (e.clientX - r.left - f.x) / f.k, y: (e.clientY - r.top - f.y) / f.k };
  };

  function paint(): void {
    if (photo.hidden) return;
    const ratio = devicePixelRatio;
    photo.width = Math.round(photo.clientWidth * ratio);
    photo.height = Math.round(photo.clientHeight * ratio);
    const ctx = photo.getContext('2d')!;
    const f = fit();
    const scene = (): void => {
      ctx.drawImage(work, 0, 0);
      const trace = (q: Vec2[]): void => { q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
      if (frame) {
        // Außerhalb des Beamerbilds kann nichts leuchten, deshalb ist es abgedunkelt.
        ctx.beginPath();
        ctx.rect(0, 0, work.width, work.height);
        trace(frame);
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fill('evenodd');
      }
      ctx.lineJoin = 'round';
      for (const q of quad ? [...done, quad] : done) {
        ctx.beginPath();
        trace(q);
        ctx.fillStyle = q === quad ? 'rgba(34,224,255,.18)' : 'rgba(88,224,74,.25)';
        ctx.fill();
        ctx.strokeStyle = q === quad ? '#22e0ff' : '#58e04a';
        ctx.lineWidth = 2.5 / f.k;
        ctx.stroke();
      }
    };
    ctx.setTransform(ratio * f.k, 0, 0, ratio * f.k, ratio * f.x, ratio * f.y);
    scene();
    for (const p of quad ?? []) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11 / f.k, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(17,19,24,.55)';
      ctx.fill();
      ctx.stroke();
    }
    if (pull) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 / f.k;
      ctx.strokeRect(pull.from.x, pull.from.y, pull.to.x - pull.from.x, pull.to.y - pull.from.y);
    }
    if (!held || !quad) return;
    // Lupe in der gegenüberliegenden Ecke, weil der Finger die Stelle verdeckt.
    const p = quad[held.corner];
    const r = 64;
    const x = p.x * f.k + f.x < photo.clientWidth / 2 ? photo.clientWidth - r - 8 : r + 8;
    ctx.setTransform(ratio, 0, 0, ratio, ratio * x, ratio * (r + 8));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.fill();
    const zoom = f.k * 4;
    ctx.scale(zoom, zoom);
    ctx.translate(-p.x, -p.y);
    scene();
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  photo.addEventListener('pointerdown', (e) => {
    if (held || pull || !e.isPrimary || !finder) return;
    const p = spot(e);
    const near = (quad ?? []).map((c) => distance(c, p) * fit().k);
    const corner = near.indexOf(Math.min(...near));
    if (quad && near[corner] < 40) {
      photo.setPointerCapture(e.pointerId);
      held = { corner, dx: quad[corner].x - p.x, dy: quad[corner].y - p.y };
      return paint();
    }
    if (p.x < 0 || p.y < 0 || p.x > work.width || p.y > work.height) return;
    photo.setPointerCapture(e.pointerId);
    pull = { from: p, to: p };
  });
  /** Kurzer Tipp sucht das Möbel, ein aufgezogenes Viereck rutscht an die nächsten Kanten. */
  function pickAt(p: Vec2, to: Vec2): void {
    if (!finder) return;
    const drawn = Math.min(Math.abs(to.x - p.x), Math.abs(to.y - p.y)) * fit().k > 12;
    quad = drawn ? finder.around(p, to) : finder.tap(p);
    const found = quad !== null;
    const s = work.width * 0.1;
    quad ??= [{ x: p.x - s, y: p.y - s }, { x: p.x + s, y: p.y - s }, { x: p.x + s, y: p.y + s }, { x: p.x - s, y: p.y + s }];
    preview();
    if (found) choose('Passt der Umriss auf der Wand?', 'Zieh die Ecken zurecht, falls nötig.');
    else choose('Kein klarer Umriss', 'Zieh die vier Ecken auf die Ecken des Möbels. Oder verwirf es und zieh ein Viereck über das Möbel.');
  }
  photo.addEventListener('pointermove', (e) => {
    if (pull && e.isPrimary) { pull.to = spot(e); return paint(); }
    if (!held || !quad || !e.isPrimary) return;
    const p = spot(e);
    const { corner, dx, dy } = held;
    quad = quad.map((c, i) => (i === corner ? { x: p.x + dx, y: p.y + dy } : c));
    if (performance.now() - sent > 120) preview();
    paint();
  });
  const drop = (e: PointerEvent): void => {
    if (!e.isPrimary) return;
    if (pull) {
      const { from, to } = pull;
      pull = null;
      if (e.type === 'pointerup') pickAt(from, to);
      return paint();
    }
    if (!held) return;
    held = null;
    preview();
    paint();
  };
  photo.addEventListener('pointerup', drop);
  photo.addEventListener('pointercancel', drop);
  addEventListener('resize', paint);
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  say('Verbinde …', '');
  connect();
}
