import { drawCross, drawGuide } from './guide';
import { sameOrigin, targetOrigin, type Frame, type ToEditor, type ToOutput } from './link';
import { clock, Renderer } from './renderer';

export function startOutput(): void {
  document.title = 'Beamer · Project Mapping';
  document.body.className = 'output';
  const canvas = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  const hint = document.createElement('div');
  hint.className = 'output-hint';
  hint.innerHTML = '<strong>Fenster auf den Beamer ziehen, dann hier klicken</strong><span>Klick startet das Vollbild, Esc beendet es.</span>';
  document.body.append(canvas, overlay, hint);

  const renderer = new Renderer(canvas);
  const ctx = overlay.getContext('2d')!;
  const editor = window.opener as Window | null;
  let frame: Frame | null = null;
  let wakeLock: WakeLockSentinel | null = null;

  const hello = (): void => {
    const message: ToEditor = {
      type: 'hello',
      width: innerWidth,
      height: innerHeight,
      fullscreen: isFullscreen(),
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
    if (e.source !== editor || !sameOrigin(e.origin) || e.data?.type !== 'frame') return;
    frame = e.data.frame;
  });
  addEventListener('resize', resize);
  document.addEventListener('fullscreenchange', resize);
  document.addEventListener('visibilitychange', () => void keepAwake());
  addEventListener('click', () => {
    if (!isFullscreen()) document.documentElement.requestFullscreen().catch(() => undefined);
    void keepAwake();
  });
  setInterval(hello, 1000);
  resize();
  void keepAwake();

  const loop = (): void => {
    requestAnimationFrame(loop);
    const visible = frame && !frame.black ? frame.map.surfaces : [];
    renderer.draw(visible, canvas.width / canvas.height, clock());
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (!frame) return;
    const ratio = devicePixelRatio * 1.5;
    const { guide, pointer } = frame;
    const active = guide && frame.map.surfaces.find((s) => s.id === guide.surface);
    if (active) drawGuide(ctx, active, { active: true, corner: guide.corner, ratio });
    if (pointer) drawCross(ctx, pointer, ratio);
  };
  loop();
}
