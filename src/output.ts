import { GameSession, type GameId } from './game/session';
import { drawCross, drawGuide } from './guide';
import { sameOrigin, targetOrigin, type Frame, type ToEditor, type ToOutput } from './link';
import { drawPanelFrames } from './game/hud';
import { glows, VIRTUAL_HEIGHT } from './model';
import { clock, Renderer } from './renderer';
import { ScanSession } from './scan/session';

export function startOutput(): void {
  document.title = 'Beamer · Project Mapping';
  document.body.className = 'output';
  const canvas = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  const hint = document.createElement('div');
  hint.className = 'output-hint';
  hint.innerHTML = '<strong>Fenster auf den Beamer ziehen und hier klicken</strong><span>startet das Vollbild, Esc beendet es</span>';
  document.body.append(canvas, overlay, hint);

  const renderer = new Renderer(canvas);
  const ctx = overlay.getContext('2d')!;
  const editor = window.opener as Window | null;
  let frame: Frame | null = null;
  let session: GameSession | null = null;
  let scan: ScanSession | null = null;
  let last = performance.now();
  let wakeLock: WakeLockSentinel | null = null;

  const hello = (): void => {
    const message: ToEditor = {
      type: 'hello',
      width: innerWidth,
      height: innerHeight,
      fullscreen: isFullscreen(),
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
    const k = Math.min(1, 1080 / (innerHeight * ratio));
    canvas.width = Math.round(innerWidth * ratio * k);
    canvas.height = Math.round(innerHeight * ratio * k);
    overlay.width = Math.round(innerWidth * ratio);
    overlay.height = Math.round(innerHeight * ratio);
    hint.hidden = isFullscreen();
    hello();
  };
  const keepAwake = async (): Promise<void> => {
    if (document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
    wakeLock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  };

  addEventListener('message', (e: MessageEvent<ToOutput>) => {
    if (e.source !== editor || !sameOrigin(e.origin) || !e.data) return;
    if (e.data.type === 'frame') frame = e.data.frame;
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

  const loop = (): void => {
    requestAnimationFrame(loop);
    const now = performance.now();
    const seconds = (now - last) / 1000;
    last = now;
    const aspect = canvas.width / canvas.height;
    const game = frame?.game ?? null;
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
    if (game) visible = visible.map((s) => ({ ...s, intensity: s.intensity * 0.4 }));
    renderer.draw(visible, aspect, clock());
    // Ein Fehler mitten im Zeichnen darf das nächste Bild nicht verschieben, deshalb jedes Mal ganz von vorn.
    ctx.reset();
    if (!frame) return;
    if (scan) return scan.draw(ctx, aspect);
    if (session && game && !frame.black) session.frame(ctx, frame.map, aspect, game.size, seconds, now / 1000);
    if (frame.panels && !frame.black) {
      ctx.save();
      ctx.scale(overlay.height / VIRTUAL_HEIGHT, overlay.height / VIRTUAL_HEIGHT);
      drawPanelFrames(ctx, frame.map.panels, VIRTUAL_HEIGHT * aspect, VIRTUAL_HEIGHT, frame.panels.active, game?.id === 'tanks');
      ctx.restore();
    }
    const ratio = devicePixelRatio * 1.5;
    const { guide, pointer } = frame;
    const active = guide && frame.map.surfaces.find((s) => s.id === guide.surface);
    if (active) drawGuide(ctx, active, { active: true, corner: guide.corner, ratio });
    if (pointer) drawCross(ctx, pointer, ratio);
  };
  loop();
}
