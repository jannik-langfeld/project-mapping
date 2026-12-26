/** `npm run e2e` spielt alles durch, `npm run e2e -- controller` nur einen Ablauf. Vorher `npm run build`. */
import assert from 'node:assert/strict';
import { LANDSCAPE, PORTRAIT, room, servers, SHOTS, until } from './setup.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} statt ${b}`);

const scenarios = {
  /** Alle drei Controller, quer und gedreht, mit mehreren Fingern zugleich. */
  async controller(env) {
    const r = await room(env, 'Möbelkrieg');
    for (const [name, view] of [['gedreht', PORTRAIT], ['quer', LANDSCAPE]]) {
      const p = await r.phone(view);
      const choose = async (n) => { await p.page.click('.change'); await p.page.click(`.menu button:nth-child(${n})`); };

      await p.page.waitForSelector('.pad.shoot');
      const one = await p.middle('.pad.move');
      await p.touch('touchStart', [one]);
      await p.touch('touchMove', [p.off(one, 50, 0)]);
      assert.ok((await p.last()).x > 0.5, 'Controller 1 läuft');
      await p.touch('touchMove', [p.off(one, 58, -84)]);
      const up = await p.last();
      assert.deepEqual([up.x, up.a], [1, -1], 'voll laufen und zugleich ganz hoch zielen');
      const angles = new Set();
      for (let y = -84; y <= 0; y += 3) { await p.touch('touchMove', [p.off(one, 58, y)]); angles.add((await p.last()).a); }
      assert.ok(angles.size >= 24, `Zielen in feinen Schritten, nicht nur ${angles.size}`);
      await p.touch('touchEnd');

      await choose(2);
      const [run, aim] = [await p.middle('.zone.run'), await p.middle('.zone.aim')];
      await p.touch('touchStart', [run]);
      await p.touch('touchMove', [p.off(run, 50, -20)]);
      await p.touch('touchMove', [p.off(run, 50, -40)]);
      const legs = p.off(run, 50, -40);
      await p.touch('touchStart', [legs, aim]);
      await p.touch('touchMove', [legs, p.off(aim, -40, -40)]);
      const two = await p.last();
      assert.deepEqual([two.x, two.j, two.c, two.f, two.s], [1, 1, 1, 1, 1], 'laufen, springen und schießen zugleich');
      near(two.d[0], -0.707);
      await p.shot(`controller-2-${name}`);
      await p.touch('touchEnd');
      const idle = await p.last();
      assert.deepEqual([idle.x, idle.j, idle.f, idle.d], [0, 0, 0, 0]);

      await choose(3);
      // Der Sensor wird erst nach dem Tipp angemeldet, echte Handys melden laufend.
      await until(async () => { await p.tilt(14); return (await p.last()).x > 0; }, 'Kippen läuft');
      const [leap, right] = [await p.middle('.zone.leap'), await p.middle('.zone.aim')];
      const across = name === 'quer' ? right[0] - leap[0] : right[1] - leap[1];
      assert.ok(across > 250, 'Zielen liegt rechts vom Springen');
      await p.touch('touchStart', [leap, right]);
      await p.touch('touchMove', [leap, p.off(right, 45, -30)]);
      const three = await p.last();
      near(three.x, 0.769);
      assert.deepEqual([three.j, three.f], [1, 1]);
      await p.shot(`controller-3-${name}`);
      await p.touch('touchEnd');
      await p.tilt(1);
      assert.equal((await p.last()).x, 0);

      await p.page.reload();
      await until(async () => (await p.page.textContent('.change'))?.includes('3'), 'Auswahl gemerkt');
    }
    await r.close();
  },

  /** Beitritt, fünftes Handy, Runde, Verlassen, Wiederkommen und Neuladen des Beamerfensters. */
  async klettern(env) {
    const r = await room(env, 'Regalklettern');
    const phones = [];
    for (let i = 0; i < 4; i++) phones.push(await r.phone(PORTRAIT));
    await until(async () => (await r.players()).length === 4, 'vier Mitspieler');
    const fifth = await env.browser.newPage();
    await fifth.goto(phones[0].page.url());
    await until(async () => (await fifth.textContent('body'))?.includes('belegt'), 'fünftes Handy abgewiesen');
    await fifth.close();
    await phones[1].page.click('button:has-text("Runde starten")');
    await until(async () => (await phones[0].bar()).includes('Stern'), 'Runde läuft');
    await r.shot('klettern');
    await phones[3].page.context().close();
    await until(async () => (await r.players()).length === 3, 'Handy ausgetragen');
    await phones[0].page.reload();
    await until(async () => (await phones[0].bar()).includes('Gelb'), 'gleiche Farbe nach Neuladen');
    await r.beamer.reload();
    await until(async () => (await r.players()).length === 3, 'Handys nach Neuladen des Beamers zurück', 20000);
    await r.close();
  },

  /** Allein mit der Laptop-Tastatur gegen den Computer. */
  async krieg(env) {
    const r = await room(env, 'Möbelkrieg');
    await r.beamer.bringToFront();
    await r.beamer.keyboard.press('ArrowRight');
    await until(async () => (await r.players()).some((t) => t.includes('Tastatur')), 'Tastatur spielt mit');
    await r.editor.bringToFront();
    await r.startRound();
    await until(async () => (await r.players()).some((t) => t.includes('Computer')), 'Computergegner');
    await r.beamer.waitForTimeout(5000);
    await r.shot('krieg');
    await r.close();
  },

  /** Reihum: Schuss mit Controller 1, danach ist das andere Handy dran. */
  async panzer(env) {
    const r = await room(env, 'Panzerschlacht');
    const phones = [await r.phone(PORTRAIT), await r.phone(LANDSCAPE)];
    await until(async () => (await r.players()).length === 2, 'zwei Mitspieler');
    await r.startRound();
    const turn = async () => {
      for (const p of phones) if ((await p.bar()).includes('Du bist dran')) return p;
      return null;
    };
    const first = await until(turn, 'erster Zug');
    const shoot = await first.middle('.pad.shoot');
    await first.touch('touchStart', [shoot]);
    await first.page.waitForTimeout(700);
    await first.touch('touchEnd');
    await r.shot('panzer');
    await until(async () => { const p = await turn(); return p && p !== first; }, 'Zugwechsel', 20000);
    await r.close();
  },
};

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(scenarios);
const unknown = names.filter((n) => !scenarios[n]);
if (unknown.length) throw new Error(`Unbekannt: ${unknown.join(', ')}. Es gibt: ${Object.keys(scenarios).join(', ')}`);
const env = await servers();
let failed = 0;
// Nacheinander, weil der Software-Grafikchip sonst zu langsam für die Zeitgrenzen wird.
for (const name of names) {
  const start = Date.now();
  try {
    await scenarios[name](env);
    console.log(`ok     ${name} ${((Date.now() - start) / 1000).toFixed(1)}s`);
  } catch (e) {
    failed++;
    console.log(`FEHLER ${name}: ${String(e.message).split('\n').slice(0, 6).join('\n  ')}`);
  }
}
console.log(`Bilder: ${SHOTS}`);
await env.close();
process.exit(failed ? 1 : 0);
