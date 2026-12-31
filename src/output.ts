import { GameSession, type GameId } from './game/session';
import { drawCross, drawGuide, drawMarks } from './guide';
import { sameOrigin, targetOrigin, type Frame, type ToEditor, type ToOutput } from './link';
import { drawPanelFrames } from './game/hud';
import { glows, VIRTUAL_HEIGHT } from './model';
import { Pace } from './pace';
import { clock, dim, Renderer } from './renderer';
import { ScanSession } from './scan/session';
import { MediaPool } from './show/media';
import { advance, picture, wall, type Play } from './show/program';
import type { Sound } from './show/sound';

export function startOutput(): void {
  document.title = 'Beamer · Project Mapping';
  document.body.className = 'output';
  const canvas = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  const hint = document.createElement('div');
  hint.className = 'output-hint';
  hint.innerHTML = '<strong>Fenster auf den Beamer ziehen und hier klicken</strong><span>startet das Vollbild, Esc beendet es</span>';
  document.body.append(canvas, overlay, hint);

  const editor = window.opener as Window | null;
  const media = new MediaPool((id) => editor?.postMessage({ type: 'need', id } satisfies ToEditor, targetOrigin));
  const renderer = new Renderer(canvas, media);
  const ctx = overlay.getContext('2d')!;
  let play: Play | null = null;
  /** Zuletzt vom Bedienfenster gemeldeter Stand des Programms. */
  let told = '';
  let sound: Sound | null = null;
  let heard = 0;
  let beats = 0;
  let frame: Frame | null = null;
  let session: GameSession | null = null;
  let scan: ScanSession | null = null;
  let last = performance.now();
  let pace = new Pace();
  let playing = false;
  let frames = 0;
  let rate = 0;
  let counted = { frames: 0, at: last };
  let wakeLock: WakeLockSentinel | null = null;

  const hello = (): void => {
    const message: ToEditor = {
      type: 'hello',
      width: innerWidth,
      height: innerHeight,
      fullscreen: isFullscreen(),
      rate,
      game: session?.status() ?? null,
      scan: scan?.status() ?? null,
    };
    editor?.postMessage(message, targetOrigin);
  };
  const isFullscreen = (): boolean =>
    document.fullscreenElement !== null || matchMedia('(display-mode: fullscreen)').matches;
  const resize = (): void => {
    const ratio = devicePixelRatio;
    // Mehr als 1080 Zeilen kosten viel Leistung und bringen auf der Wand kaum etwas.
    const k = Math.min(1, 1080 / (innerHeight * ratio)) * ratio;
    // Im Spiel sind die Animationen nur gedimmter Hintergrund, dort reicht die halbe Auflösung.
    for (const [c, scale] of [[canvas, playing ? k / 2 : k], [overlay, playing ? k * pace.scale : k]] as const) {
      const [w, h] = [Math.round(innerWidth * scale), Math.round(innerHeight * scale)];
      // Auch gleiche Werte zu setzen löscht das Bild.
      if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
    }
    hint.hidden = isFullscreen();
    hello();
  };
  const keepAwake = async (): Promise<void> => {
    if (document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
    wakeLock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  };

  const take = (next: Frame): void => {
    frame = next;
    const now = JSON.stringify(next.play);
    if (now !== told) play = next.play;
    told = now;
    const looks = [...next.map.surfaces, ...(next.map.program?.scenes.flatMap((s) => Object.values(s.parts)) ?? [])];
    renderer.prepare(new Set(looks.flatMap((l) => [l.effect, ...(l.layers ?? []).map((o) => o.effect)])));
  };

  addEventListener('message', (e: MessageEvent<ToOutput>) => {
    if (e.source !== editor || !sameOrigin(e.origin) || !e.data) return;
    if (e.data.type === 'frame') take(e.data.frame);
    else if (e.data.type === 'sound') { sound = e.data.sound; heard = performance.now(); }
    else if (e.data.type === 'media') media.add(e.data.file);
    else if (e.data.type === 'act') session?.act(e.data.act);
    else if (e.data.type === 'key') session?.key(e.data.key, e.data.down, false);
  });
  addEventListener('resize', resize);
  document.addEventListener('fullscreenchange', resize);
  document.addEventListener('visibilitychange', () => void keepAwake());
  addEventListener('click', () => {
    if (!isFullscreen()) document.documentElement.requestFullscreen().catch(() => undefined);
    void keepAwake();
  });
  setInterval(hello, 500);
  addEventListener('pagehide', () => { session?.close(); scan?.close(); });
  resize();
  void keepAwake();

  /** Spielwahl vom Handy: gilt hier sofort, das Bedienfenster zieht nach. */
  const choose = (id: GameId): void => {
    if (frame?.game) frame.game.id = id;
    editor?.postMessage({ type: 'choose', game: id } satisfies ToEditor, targetOrigin);
  };

  // `now` ist der Takt des Bildschirms. Eine eigene Zeitmessung schwankt mit der Last, und die Figuren zittern.
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const seconds = Math.max(0, now - last) / 1000;
    frames++;
    if (now - counted.at >= 2000) {
      rate = Math.round(((frames - counted.frames) * 1000) / (now - counted.at));
      counted = { frames, at: now };
    }
    last = now;
    // Aus dem Fenster statt aus der Zeichenfläche: Gerundete Pixel würden beim Umschalten das Level neu berechnen.
    const aspect = innerWidth / innerHeight;
    const game = frame?.game ?? null;
    // Der Handy-Scan braucht scharfe Streifen in voller Auflösung.
    const live = game !== null && !frame?.scan;
    if (playing !== live) {
      playing = live;
      pace = new Pace();
      resize();
    } else if (playing && pace.tick(seconds * 1000)) resize();
    if (game && session) session.play(game.id);
    if (game && frame && !session) session = new GameSession(frame.map, aspect, game.size, game.id, choose);
    if (!game && session) {
      session.close();
      session = null;
    }
    if (frame?.scan && !scan) {
      scan = new ScanSession((points) => editor?.postMessage({ type: 'scanned', points } satisfies ToEditor, targetOrigin));
    }
    if (!frame?.scan && scan) {
      scan.close();
      scan = null;
    }
    // Während der Messung darf nichts anderes im Bild sein, auch nicht der Hinweis zum Vollbild.
    document.body.classList.toggle('measuring', scan?.measuring === true);
    if (scan?.measuring) return scan.draw(ctx, aspect);
    let visible = frame && !frame.black ? frame.map.surfaces.filter(glows) : [];
    if (scan && !scan.scanned) visible = [];
    // Im Spiel treten die Animationen zurück, damit Figuren und Plattformen gut zu sehen sind.
    if (game) visible = dim(visible, 0.4);
    // Bleibt das Bedienfenster stehen, soll die Show nicht auf einem alten Ton hängen.
    if (now - heard > 600) sound = null;
    const { program } = frame?.map ?? {};
    const time = wall();
    if (play && program) play = advance(play, program, time, sound && sound.beats !== beats);
    beats = sound?.beats ?? beats;
    // Im Spiel genügt jedes zweite Bild für den Hintergrund, die Zeit dazwischen gehört den Figuren.
    if (playing && frames % 2 !== 0) { /* Bild davor bleibt stehen */ }
    else if (play && program && !game && visible.length) renderer.show(picture(visible, program, play, time), aspect, clock(), sound);
    else renderer.draw(visible, aspect, clock(), sound);
    // Ein Fehler mitten im Zeichnen darf das nächste Bild nicht verschieben, deshalb jedes Mal ganz von vorn.
    ctx.reset();
    if (!frame) return;
    if (scan) return scan.draw(ctx, aspect);
    if (session && game && !frame.black) session.frame(ctx, frame.map, aspect, game.size, seconds, now / 1000);
    if (frame.panels && !frame.black) {
      ctx.save();
      ctx.scale(overlay.height / VIRTUAL_HEIGHT, overlay.height / VIRTUAL_HEIGHT);
      drawPanelFrames(ctx, frame.map.panels, VIRTUAL_HEIGHT * aspect, VIRTUAL_HEIGHT, frame.panels.active, game?.id === 'tanks' || game?.id === 'wave' || game?.id === 'bash');
      ctx.restore();
    }
    const ratio = devicePixelRatio * 1.5;
    const { guide, pointer } = frame;
    if (frame.marks) return drawMarks(ctx, frame.marks, ratio);
    const active = guide && frame.map.surfaces.find((s) => s.id === guide.surface);
    if (active) drawGuide(ctx, active, { active: true, corner: guide.corner, fine: guide.fine, ratio });
    if (pointer) drawCross(ctx, pointer, ratio);
  };
  requestAnimationFrame(loop);
}
