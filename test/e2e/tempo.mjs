/**
 * Misst, wie viel Arbeit ein Bild macht. Die Grafikkarte wird im Test nur nachgebildet, deshalb zählen
 * Rechenzeit und Zeichenbefehle je Bild und nicht die Bildrate.
 */
export const probe = () => {
  const stats = (window.tempo = { frames: [], ops: 0, on: false });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (run) => raf((t) => {
    const [from, ops] = [performance.now(), stats.ops];
    run(t);
    if (stats.on) stats.frames.push({ at: t, late: from - t, ms: performance.now() - from, ops: stats.ops - ops });
  });
  for (const name of ['fill', 'stroke', 'fillRect', 'fillText', 'strokeText', 'createRadialGradient', 'createLinearGradient', 'drawImage']) {
    const old = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (...a) { stats.ops++; stats[name] = (stats[name] ?? 0) + 1; return old.apply(this, a); };
  }
};

const at = (list, k) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))] ?? 0;
/** Misst `ms` lang und fasst zusammen: Bilder, Rechenzeit (Mitte, 95 von 100, längste) und Zeichenbefehle je Bild. */
export async function measure(page, ms) {
  await page.evaluate(() => { window.tempo.frames = []; window.tempo.on = true; });
  await page.waitForTimeout(ms);
  const frames = await page.evaluate(() => { window.tempo.on = false; return window.tempo.frames; });
  const zeilen = await page.evaluate(() => [...document.querySelectorAll('body > canvas')].map((c) => c.height));
  const times = frames.map((f) => f.ms);
  const gaps = frames.slice(1).map((f, i) => f.at - frames[i].at);
  const r = (v) => Math.round(v * 10) / 10;
  return { bilder: frames.length, zeilen, mitte: r(at(times, 0.5)), p95: r(at(times, 0.95)), max: r(Math.max(0, ...times)), abstandMitte: r(at(gaps, 0.5)), abstandP95: r(at(gaps, 0.95)), befehle: at(frames.map((f) => f.ops), 0.5) };
}
