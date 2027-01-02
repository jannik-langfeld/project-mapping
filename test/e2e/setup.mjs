/**
 * Gemeinsamer Aufbau für die Browsertests: gebaute Seite, eigener Vermittler, Bedienfenster, Beamerfenster und Handys.
 * Bilder landen in SHOTS, damit die Ausgabe kurz bleibt.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PeerServer } from 'peer';
import { preview } from 'vite';
import { probe } from './tempo.mjs';

// Playwright gehört nicht zu den Abhängigkeiten, es muss auf dem Rechner vorhanden sein.
const { chromium } = createRequire(import.meta.url)('playwright');

export const SHOTS = process.env.SHOTS ?? '/tmp/project-mapping-shots';
mkdirSync(SHOTS, { recursive: true });

export const surface = (effect, x, y, w, h, kind = 'quad') => ({
  name: effect, kind, visible: true, seed: 5, effect, color1: '#58e04a', color2: '#ff5fa8', speed: 1, scale: 1, intensity: 1,
  points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
});
const ROOM = {
  version: 1, name: 'Test',
  surfaces: [surface('vines', 0.05, 0.55, 0.22, 0.35), surface('bricks', 0.35, 0.75, 0.25, 0.1), surface('aquarium', 0.68, 0.45, 0.25, 0.2)],
};
export const PORTRAIT = { width: 390, height: 760 };
export const LANDSCAPE = { width: 844, height: 390 };

/** Wartet, bis `read` etwas Wahres liefert, statt fest zu schlafen. */
export async function until(read, what, ms = 12000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Zeit abgelaufen: ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

export async function servers() {
  const site = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  const broker = await new Promise((ready) => { PeerServer({ host: '127.0.0.1', port: 0, path: '/' }, ready); });
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns'],
  });
  const url = `http://127.0.0.1:${site.httpServer.address().port}/?broker=127.0.0.1:${broker.address().port}`;
  return { browser, url, close: async () => { await browser.close(); broker.close(); await site.close(); } };
}

/** Bedienfenster und Beamerfenster im Spielemodus, dazu `phone()` für beliebig viele Handys. */
export async function room({ browser, url }, game, rules = {}) {
  const errors = [];
  const watch = (page, name) => {
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  };
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  context.setDefaultTimeout(8000);
  await context.addInitScript(probe);
  const editor = await context.newPage();
  watch(editor, 'Bedienfenster');
  await editor.addInitScript((saved) => { localStorage['project-mapping'] ??= saved; }, JSON.stringify({ current: 0, maps: [{ ...ROOM, rules }] }));
  await editor.goto(url);
  await editor.click('.modes button:has-text("Spiel")');
  const [beamer] = await Promise.all([context.waitForEvent('page'), editor.click('header button.primary')]);
  watch(beamer, 'Beamer');
  await editor.waitForSelector('.qr:not([hidden])');
  await editor.click(`.games button:has-text("${game}")`);
  const code = await beamer.evaluate(() => sessionStorage['project-mapping-code']);
  const contexts = [context];

  const phone = async (viewport, name = `Gast ${contexts.length}`, skin = '') => {
    const own = await browser.newContext({ viewport, hasTouch: true, permissions: ['accelerometer', 'gyroscope'] });
    own.setDefaultTimeout(8000);
    contexts.push(own);
    const page = await own.newPage();
    watch(page, 'Handy');
    // Merkt sich die zuletzt gesendete Eingabe.
    await page.addInitScript(() => {
      const send = RTCDataChannel.prototype.send;
      RTCDataChannel.prototype.send = function (data) {
        try { const m = JSON.parse(data); if (m.t === 'in') window.last = m; } catch { /* nicht von uns */ }
        return send.call(this, data);
      };
    });
    await page.goto(`${url}#spiel=${code}`);
    await page.fill('.join input', name);
    if (skin) await page.click(`.join .tile:has-text("${skin}")`);
    await page.click('.join .go');
    await until(() => page.evaluate(() => window.last), 'Handy verbunden');
    const cdp = await own.newCDPSession(page);
    const turned = viewport.height > viewport.width;
    return {
      page,
      last: () => page.evaluate(() => window.last),
      bar: () => page.textContent('.bar'),
      middle: async (selector) => {
        const b = await page.locator(selector).boundingBox();
        return [b.x + b.width / 2, b.y + b.height / 2];
      },
      /** Verschiebung aus Sicht des quer gehaltenen Handys. */
      off: ([x, y], dx, dy) => (turned ? [x - dy, y + dx] : [x + dx, y + dy]),
      /** Mehrere Finger zugleich; `points` ist eine Liste von [x, y]. */
      touch: async (type, points = []) => {
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ id, x, y })) });
        await page.waitForTimeout(50);
      },
      tilt: async (beta) => {
        await page.evaluate((b) => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: -45 })), beta);
        await page.waitForTimeout(50);
      },
      shot: (name) => page.screenshot({ path: `${SHOTS}/${name}.png` }),
    };
  };
  return {
    editor, beamer, phone, errors,
    startRound: () => editor.click('button.primary:has-text("Runde starten")'),
    players: () => editor.locator('.players li').allTextContents(),
    shot: (name) => beamer.screenshot({ path: `${SHOTS}/${name}.png`, style: '.output-hint { visibility: hidden; }' }),
    close: async () => { for (const c of contexts) await c.close(); assert.deepEqual(errors, []); },
  };
}

/** Show-Modus mit einem eigenen Raum: Bedienfenster und Beamerfenster, ohne Handys. */
export async function stage({ browser, url }, map) {
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['microphone'] });
  context.setDefaultTimeout(8000);
  const watch = (page, name) => {
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 300)}`); });
  };
  const editor = await context.newPage();
  watch(editor, 'Bedienfenster');
  await editor.addInitScript((saved) => { localStorage['project-mapping'] ??= saved; }, JSON.stringify({ current: 0, maps: [map] }));
  await editor.goto(url);
  const [beamer] = await Promise.all([context.waitForEvent('page'), editor.click('header button.primary')]);
  watch(beamer, 'Beamer');
  await beamer.setViewportSize({ width: 1280, height: 720 });
  return {
    editor, beamer, errors,
    map: () => editor.evaluate(() => { const s = JSON.parse(localStorage['project-mapping']); return s.maps[s.current]; }),
    shot: (name) => beamer.screenshot({ path: `${SHOTS}/${name}.png` }),
    close: async () => { await context.close(); assert.deepEqual(errors, []); },
  };
}
