/** `npm run e2e` spielt alles durch, `npm run e2e -- controller` nur einen Ablauf. Vorher `npm run build`. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANDSCAPE, PORTRAIT, room, servers, SHOTS, stage, surface, until } from './setup.mjs';
import { measure } from './tempo.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} statt ${b}`);

const scenarios = {
  /** Alle drei Controller, quer und gedreht, mit mehreren Fingern zugleich. */
  async controller(env) {
    const r = await room(env, 'Möbelkrieg');
    for (const [name, view] of [['gedreht', PORTRAIT], ['quer', LANDSCAPE]]) {
      const p = await r.phone(view);
      const choose = async (n) => { await p.page.click('.open-menu'); await p.page.click('.sheet button:has-text("Steuerung")'); await p.page.click(`.cards button:nth-child(${n})`); };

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
      await until(() => p.page.evaluate(() => document.body.classList.contains('c3')), 'Auswahl gemerkt');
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
    await fifth.fill('.join input', 'Fünf');
    await fifth.click('.join .go');
    await until(async () => (await fifth.textContent('body'))?.includes('belegt'), 'fünftes Handy abgewiesen');
    await fifth.close();
    await phones[1].page.click('button:has-text("Runde starten")');
    await until(async () => (await phones[0].bar()).includes('Stern'), 'Runde läuft');
    await r.shot('klettern');
    await phones[3].page.context().close();
    await until(async () => (await r.players()).length === 3, 'Handy ausgetragen');
    await phones[0].page.reload();
    await until(async () => (await phones[0].bar()).includes('Gast 1'), 'gleicher Name nach Neuladen');
    await r.beamer.reload();
    await until(async () => (await r.players()).length === 3, 'Handys nach Neuladen des Beamers zurück', 20000);
    await r.close();
  },

  /** Name, Vollbild, Menü am Handy, zweiter Tab und Statistik über das Neuladen hinweg. */
  async menue(env) {
    const r = await room(env, 'Regalklettern');
    const one = await r.phone(PORTRAIT, 'Patrick');
    const two = await r.phone(LANDSCAPE, 'patrick');
    await until(async () => (await one.bar()).includes('Patrick'), 'Name am Handy');
    await until(async () => (await two.bar()).includes('patrick 2'), 'gleicher Name bekommt eine Nummer');
    assert.ok(await one.page.evaluate(() => document.fullscreenElement !== null), 'Vollbild nach dem Beitreten');
    await one.page.evaluate(() => document.exitFullscreen());
    await one.page.touchscreen.tap(...await one.middle('.pad.jump'));
    await until(() => one.page.evaluate(() => document.fullscreenElement !== null), 'Vollbild nach dem nächsten Tipp');

    const menu = async (p, ...names) => {
      if (await p.page.locator('.sheet').isHidden()) await p.page.click('.open-menu');
      for (const n of names) await p.page.click(`.sheet button:has-text("${n}")`);
    };
    await one.shot('menue-klettern');
    await menu(one);
    await one.page.waitForTimeout(800);
    await one.shot('menue-hochkant');
    await one.page.click('.sheet .close');
    await menu(two, 'Spiel wechseln', 'Möbelkrieg');
    await one.page.waitForSelector('.phone.shooter');
    assert.equal(await r.editor.textContent('.games button.on'), 'Möbelkrieg', 'Bedienfenster zieht nach');
    await r.beamer.waitForTimeout(1500);
    assert.ok(await one.page.evaluate(() => document.body.classList.contains('shooter')), 'Spielwahl bleibt');
    await r.shot('menue-namen');

    await menu(two);
    await two.page.waitForTimeout(800);
    await two.shot('menue-quer');
    await menu(two, 'Runde starten');
    await r.beamer.waitForTimeout(800);
    await r.shot('menue-countdown');
    await until(async () => (await one.bar()).includes('♥'), 'Runde läuft');
    const moving = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity).length;
    assert.equal(await one.page.evaluate(moving), 0, 'im Spiel läuft am Handy keine Daueranimation');
    await two.shot('menue-controller');
    await r.shot('menue-los');
    await menu(one, 'Pause');
    await until(async () => (await two.bar()).includes('Pause'), 'Pause bei allen');
    await one.page.waitForTimeout(800);
    await one.shot('menue-pause');
    await r.shot('menue-pause-wand');
    await two.page.click('.bar button:has-text("Weiter")');
    await until(async () => !(await one.bar()).includes('Pause') && one.page.locator('.sheet').isHidden(), 'weiter');
    await menu(one, 'Runde beenden', 'Wirklich beenden');
    await until(async () => (await two.bar()).includes('Aufwärmen'), 'Runde beendet');
    await menu(one, 'Bestenliste');
    await until(async () => (await one.page.textContent('.sheet')).includes('Noch keine Runde'), 'abgebrochene Runde zählt nicht');
    await one.page.click('.sheet .close');

    // Eine gespielte Vergangenheit unterschieben: Sie muss nach dem Neuladen zum Namen gehören.
    await r.beamer.evaluate(() => {
      const g = (score, rounds, wins, values) => ({ score, rounds, wins, values });
      localStorage['project-mapping-stats'] = JSON.stringify([
        { name: 'PATRICK', seen: 1, style: 0, games: { climb: g(14, 4, 3, { stars: 17, pace: 2.4 }), brawl: g(10, 6, 2, { kills: 11, best: 4 }), tanks: g(1, 1, 0, { kills: 1 }) } },
        { name: 'Lena', seen: 1, style: 2, games: { climb: g(7, 5, 1, { stars: 12, pace: 3.1 }), brawl: g(15, 3, 3, { kills: 8, best: 5 }), tanks: g(8, 2, 2, { kills: 3, direct: 2 }) } },
        { name: 'Jonas', seen: 1, style: 3, games: { climb: g(9, 5, 2, { stars: 14, pace: 2.9 }), brawl: g(6, 4, 1, { kills: 6, best: 2 }), tanks: g(0, 0, 0, {}) } },
        { name: 'Mia', seen: 1, style: 1, games: { climb: g(3, 3, 0, { stars: 6 }), brawl: g(4, 2, 1, { kills: 3, best: 3 }), tanks: g(3, 1, 1, { kills: 1, direct: 1 }) } },
      ]);
    });
    await r.beamer.reload();
    await until(async () => (await r.players()).length === 2, 'Handys wieder da', 20000);
    await menu(one, 'Bestenliste');
    await until(async () => (await one.page.locator('.sheet .me').count()) === 1, 'eigene Statistik');
    assert.equal(await one.page.textContent('.sheet .me'), '2PATRICK25511', 'Rang, Punkte, Siege, Runden');
    assert.equal(await one.page.textContent('.place.p1 strong'), 'Lena');
    await one.page.waitForTimeout(1300);
    await one.shot('menue-bestenliste');
    await one.page.click('.tabs button:has-text("Regalklettern")');
    assert.equal(await one.page.textContent('.place.p1 strong'), 'PATRICK', 'eigene Rangliste je Spiel');
    await one.page.waitForTimeout(1300);
    await one.shot('menue-bestenliste-spiel');
    await one.page.click('.tabs button:has-text("Gesamt")');
    await one.page.locator('.records').scrollIntoViewIfNeeded();
    await one.page.waitForTimeout(400);
    await one.shot('menue-rekorde');
    await one.page.click('.sheet .wall');
    await r.beamer.waitForTimeout(900);
    await r.shot('menue-bestenliste-wand');

    await until(async () => { await menu(two, 'Spiel wechseln', 'Regalklettern'); return !(await one.page.evaluate(() => document.body.classList.contains('shooter'))); }, 'hochkant');
    await menu(one, 'Bestenliste');
    await one.page.waitForSelector('.podium');
    await one.page.waitForTimeout(1300);
    await one.shot('menue-bestenliste-hochkant');
    await one.page.click('.sheet .close');

    const again = await one.page.context().newPage();
    await again.goto(one.page.url());
    await again.waitForSelector('.join h1:has-text("Hallo Patrick")');
    await again.waitForTimeout(500);
    await again.screenshot({ path: `${SHOTS}/menue-beitreten.png` });
    await until(async () => (await one.bar()).includes('anderen Tab'), 'alter Tab gibt ab');
    await again.waitForTimeout(3000);
    assert.equal((await r.players()).length, 2, 'kein dritter Platz');
    assert.ok((await again.textContent('.bar')).includes('Patrick'), 'neuer Tab bleibt verbunden');
    await r.close();
  },

  /** Figur beim Beitreten wählen, im Menü wechseln, am Namen wiedererkennen. */
  async figuren(env) {
    const r = await room(env, 'Regalklettern');
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    const worn = (p) => p.page.evaluate(() => localStorage.skin);
    const one = await r.phone(PORTRAIT, 'Patrick', 'Cyberwolf');
    const two = await r.phone(LANDSCAPE, 'Lena', 'Alien');
    const more = [await r.phone(LANDSCAPE, 'Jonas', 'Kosmonaut'), await r.phone(LANDSCAPE, 'Mia', 'Phantom')];
    await until(async () => (await worn(one)) === 'wolf' && (await worn(two)) === 'alien' && (await worn(more[1])) === 'phantom', 'gewählte Figuren');
    await r.beamer.waitForTimeout(1500);
    await r.shot('figuren-klettern');
    await one.page.click('.open-menu');
    await one.page.waitForTimeout(700);
    await one.shot('figuren-menue-hochkant');
    await one.page.click('.sheet button:has-text("Figur wechseln")');
    await one.page.waitForTimeout(700);
    await one.shot('figuren-wahl-hochkant');
    await one.page.click('.sheet .close');
    await two.page.click('.open-menu');
    await two.page.click('.sheet button:has-text("Spiel wechseln")');
    await two.page.click('.sheet button:has-text("Möbelkrieg")');
    await two.page.waitForSelector('.phone.shooter');
    await two.page.click('.open-menu');
    await two.page.waitForTimeout(700);
    await two.shot('figuren-menue-quer');
    await two.page.click('.sheet button:has-text("Figur wechseln")');
    await two.page.waitForTimeout(700);
    await two.shot('figuren-wahl-quer');
    await two.page.click('.sheet .tile:has-text("Androide")');
    await until(async () => (await worn(two)) === 'android', 'Wechsel im Menü');
    await r.beamer.waitForTimeout(600);
    await r.shot('figuren-krieg');
    // Neues Handy ohne eigene Wahl: Der Laptop kennt Lenas Figur noch.
    await two.page.close();
    await until(async () => (await r.players()).length === 3, 'Platz wird frei', 15000);
    const fresh = await r.phone(LANDSCAPE, 'lena');
    await until(async () => (await worn(fresh)) === 'android', 'Figur gehört zum Namen');
    await fresh.page.reload();
    await fresh.page.waitForSelector('.join .tile.on:has-text("Androide")');
    await fresh.page.waitForTimeout(500);
    await fresh.shot('figuren-beitreten-quer');
    await one.page.reload();
    await one.page.waitForSelector('.join .tile.on:has-text("Cyberwolf")');
    await one.page.waitForTimeout(500);
    await one.shot('figuren-beitreten-hochkant');
    await fresh.page.click('.join .go');
    await fresh.page.click('.open-menu');
    await fresh.page.click('.sheet button:has-text("Spiel wechseln")');
    await fresh.page.click('.sheet button:has-text("Panzerschlacht")');
    await r.beamer.waitForTimeout(1500);
    await r.shot('figuren-panzer');
    await r.close();
  },

  /** Eine Runde bis zum Sieg des Computers: Sie steht danach unter dem Namen in der Statistik. */
  async statistik(env) {
    const r = await room(env, 'Möbelkrieg', { lives: 1, damage: 3, health: 20, bot: 3 });
    const p = await r.phone(LANDSCAPE, 'Patrick');
    await p.page.click('.bar button:has-text("Runde starten")');
    await until(async () => (await p.bar()).includes('gewinnt'), 'Computer gewinnt', 60000);
    await r.beamer.waitForTimeout(1200);
    await r.shot('statistik-sieger');
    await p.page.click('.open-menu');
    await p.page.click('.sheet button:has-text("Bestenliste")');
    await until(async () => (await p.page.locator('.sheet .me').count()) === 1, 'eigene Statistik');
    assert.equal(await p.page.textContent('.sheet .me'), '1Patrick001', 'eine Runde, kein Sieg, kein Punkt gegen den Computer');
    await r.close();
  },

  /** Allein mit der Laptop-Tastatur gegen den Computer. */
  async welle(env) {
    const r = await room(env, 'Welle', { waves: 3, build: 90 });
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    const [one, two] = [await r.phone(LANDSCAPE, 'Patrick'), await r.phone(PORTRAIT, 'Lena')];
    await until(async () => (await r.players()).length === 2, 'zwei Mitspieler');
    await r.beamer.waitForTimeout(2500);
    await r.shot('welle-lobby');
    await one.page.click('.bar button:has-text("Runde starten")');
    for (const p of [one, two]) await p.page.waitForSelector('.shop:not([hidden]):not(.fresh)', { timeout: 15000 });
    await one.page.waitForTimeout(500);
    await one.shot('welle-laden');
    await two.shot('welle-laden-hochkant');
    await r.shot('welle-bauzeit');
    assert.ok(await one.page.locator('.good:has-text("Blitzwerfer")').isDisabled(), 'zu teuer');
    await one.page.click('.good:has-text("Stromfeld")');
    await until(() => one.page.locator('.shop').isHidden(), 'Laden macht Platz zum Aufstellen');
    await until(async () => (await one.page.textContent('.pad.shoot')).includes('Aufstellen'), 'Knopf heißt Aufstellen');
    await one.touch('touchStart', [await one.middle('.pad.shoot')]);
    await one.touch('touchEnd');
    await until(async () => (await one.page.textContent('.pad.shoot')).includes('Schießen'), 'Falle steht');
    await one.page.click('.open-shop');
    assert.equal(await one.page.textContent('.shop .money'), '50 Schrott');
    for (const p of [one, two]) {
      if (await p.page.locator('.shop').isHidden()) await p.page.click('.open-shop');
      await p.page.click('.shop .ready');
    }
    await until(() => two.page.locator('.shop').isHidden(), 'Welle beginnt');
    await r.beamer.waitForTimeout(700);
    await r.shot('welle-ansage');
    const [stick, fire] = [await one.middle('.pad.move'), await one.middle('.pad.shoot')];
    await one.touch('touchStart', [stick, fire]);
    await one.touch('touchMove', [one.off(stick, 40, -10), fire]);
    await r.beamer.waitForTimeout(6000);
    await r.shot('welle-kampf');
    await one.touch('touchEnd');
    await r.close();
  },
  async tastatur(env) {
    const r = await room(env, 'Welle', { build: 90 });
    await r.beamer.bringToFront();
    await r.beamer.keyboard.press('ArrowRight');
    await until(async () => (await r.players()).some((t) => t.includes('Tastatur')), 'Tastatur spielt mit');
    await r.editor.bringToFront();
    await r.startRound();
    await r.beamer.bringToFront();
    await r.beamer.waitForTimeout(4500);
    await r.beamer.keyboard.press('6');
    await r.beamer.waitForTimeout(300);
    await r.shot('welle-tastatur');
    await r.beamer.keyboard.press('x');
    await r.beamer.keyboard.press('r');
    await r.beamer.waitForTimeout(1500);
    await r.shot('welle-tastatur-kampf');
    await r.close();
  },
  async schwarm(env) {
    // Rund dreißig Gegner auf einmal, niemand schießt sie ab: allein laufen lassen und mit `tempo` vergleichen.
    const r = await room(env, 'Welle', { waves: 20, build: 90, reactor: 2000, threat: 3, damage: 0.2 });
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    const phones = [];
    for (let i = 0; i < 4; i++) phones.push(await r.phone(LANDSCAPE));
    await r.beamer.waitForTimeout(4000);
    await r.startRound();
    await phones[0].page.waitForSelector('.shop:not([hidden]):not(.fresh)', { timeout: 15000 });
    for (const p of phones) await p.page.click('.shop:not(.fresh) .ready');
    await r.beamer.waitForTimeout(8500);
    const wall = await measure(r.beamer, 4000);
    console.log(`  Schwarm Beamer ${JSON.stringify(wall)}`);
    await r.shot('schwarm');
    await r.close();
  },
  /** Abrissparty mit zwei Handys: Schlagen, Haken halten, Schaden am Handy; danach allein gegen den Computer. */
  async abriss(env) {
    const r = await room(env, 'Abrissparty', { surge: 15 });
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    const [one, two] = [await r.phone(LANDSCAPE, 'Patrick'), await r.phone(PORTRAIT, 'Lena')];
    await until(async () => (await r.players()).length === 2, 'zwei Mitspieler');
    assert.ok((await one.page.textContent('.pad.shoot')).includes('Schlag'), 'Knopf heißt Schlag');
    await r.beamer.waitForTimeout(2500);
    await r.shot('abriss-lobby');
    await one.page.click('.bar button:has-text("Runde starten")');
    await until(async () => (await one.bar()).includes('♥♥♥ 0 %'), 'Runde läuft');
    await r.beamer.waitForTimeout(3500);
    const [stick, hit] = [await one.middle('.pad.move'), await one.middle('.pad.shoot')];
    for (const dx of [50, 0]) {
      await one.touch('touchStart', [stick]);
      if (dx) await one.touch('touchMove', [one.off(stick, dx, 0)]);
      await one.page.waitForTimeout(dx ? 500 : 50);
      await one.touch('touchStart', [one.off(stick, dx, 0), hit]);
      await one.page.waitForTimeout(400);
      await r.shot(`abriss-${dx ? 'haken' : 'schlag'}`);
      await one.touch('touchEnd');
    }
    await one.shot('abriss-handy');
    await two.shot('abriss-handy-hochkant');
    await r.beamer.waitForTimeout(14000);
    await r.shot('abriss-abgrund');
    await r.close();

    const solo = await room(env, 'Abrissparty', { bashLives: 1, bot: 3 });
    await solo.beamer.setViewportSize({ width: 1920, height: 1080 });
    const me = await solo.phone(LANDSCAPE, 'Patrick');
    await solo.startRound();
    await until(async () => (await solo.players()).some((t) => t.includes('Computer')), 'Computergegner');
    await until(async () => (await me.bar()).includes('gewinnt'), 'der Computer wirft jeden raus, der nur dasteht', 60000);
    await solo.beamer.waitForTimeout(4200);
    await solo.shot('abriss-ergebnis');
    await solo.close();
  },
  /** Rechenzeit und Zeichenbefehle je Bild in einem Kampf zu viert, zum Vergleich mit `tempo`. */
  async getuemmel(env) {
    const r = await room(env, 'Abrissparty', { surge: 15, drops: 3 });
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    const phones = [];
    for (let i = 0; i < 4; i++) phones.push(await r.phone(LANDSCAPE));
    await r.beamer.waitForTimeout(3000);
    await r.startRound();
    await until(async () => (await phones[0].bar()).includes('♥'), 'Runde läuft');
    for (const [i, p] of phones.entries()) {
      const [stick, hit] = [await p.middle('.pad.move'), await p.middle('.pad.shoot')];
      await p.touch('touchStart', [stick, hit]);
      await p.touch('touchMove', [p.off(stick, i % 2 ? -30 : 30, 0), hit]);
    }
    console.log(`  Getümmel Beamer ${JSON.stringify(await measure(r.beamer, 4000))}`);
    await r.shot('getuemmel');
    await r.close();
  },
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

  /** Level-Editor: Spielfeld, Linien, Gruppen, Elemente ziehen, Level-Knopf, Anzeigen und Runde darin. */
  async editor(env) {
    const r = await room(env, 'Möbelkrieg');
    const { editor } = r;
    const map = () => editor.evaluate(() => { const s = JSON.parse(localStorage['project-mapping']); return s.maps[s.current]; });
    const stage = await editor.locator('.overlay').boundingBox();
    const at = (x, y) => [stage.x + x * stage.width, stage.y + y * stage.height];
    const drag = async (from, to) => {
      await editor.mouse.move(...from);
      await editor.mouse.down();
      await editor.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
      await editor.mouse.move(...to, { steps: 4 });
      await editor.mouse.up();
    };
    const tool = (name) => editor.click(`.tools button:has-text("${name}")`);
    const shot = (name) => editor.screenshot({ path: `${SHOTS}/editor-${name}.png` });

    // Boden als Kante hochziehen, dann eine Ecke in der Mitte absetzen.
    await tool('Spielfeld');
    await drag(at(0.3, 1066 / 1080), at(0.3, 0.95));
    assert.ok(Math.abs((await map()).field[2].y - 0.95) < 0.02, 'Boden verschoben');
    await drag(at(0.5, (await map()).field[2].y), at(0.5, 0.97));
    assert.equal((await map()).field.length, 5, 'neue Ecke im Boden');
    await shot('spielfeld');
    await editor.keyboard.press('Delete');
    assert.equal((await map()).field.length, 4, 'Ecke wieder entfernt');

    await tool('Linie');
    await drag(at(0.35, 0.4), at(0.6, 0.4));
    let last = (await map()).surfaces.at(-1);
    assert.deepEqual([last.kind, last.role], ['line', 'ceiling']);
    await tool('Hilfslinie');
    await drag(at(0.4, 0.6), at(0.5, 0.6));
    last = (await map()).surfaces.at(-1);
    assert.deepEqual([last.kind, last.role], ['line', 'step']);
    // Mit demselben Werkzeug angefasst, verschiebt sich die vorhandene Hilfslinie.
    await drag(at(0.45, 0.602), at(0.45, 0.66));
    const moved = (await map()).surfaces;
    assert.equal(moved.at(-1).id, last.id, 'keine zweite Hilfslinie');
    assert.ok(Math.abs(moved.at(-1).points[0].y - 0.66) < 0.02, 'Hilfslinie verschoben');
    await tool('Auswählen');

    // Zwei Möbel gruppieren und zusammen verschieben.
    await editor.mouse.click(...at(0.15, 0.7));
    await editor.keyboard.down('Control');
    await editor.mouse.click(...at(0.45, 0.8));
    await editor.keyboard.up('Control');
    await editor.click('button:has-text("Gruppieren")');
    const before = (await map()).surfaces;
    assert.ok(before[0].group && before[0].group === before[1].group, 'gruppiert');
    await drag(at(0.15, 0.7), at(0.15, 0.68));
    const after = (await map()).surfaces;
    for (const i of [0, 1]) assert.ok(after[i].points[0].y < before[i].points[0].y - 0.01, 'Gruppe bewegt sich zusammen');

    // Element aus der Auswahl auf ein Möbel ziehen.
    const turret = editor.locator('.items button:has-text("Geschützturm")');
    await turret.scrollIntoViewIfNeeded();
    const b = await turret.boundingBox();
    await drag([b.x + b.width / 2, b.y + b.height / 2], at(0.8, 0.44));
    const [gun] = (await map()).elements;
    assert.equal(gun.type, 'turret');
    assert.equal(gun.host.surface, after[2].id, 'hängt am Möbel');
    await editor.mouse.click(...at(gun.x, gun.y - 0.01), { button: 'right' });
    const dial = editor.locator('.popup label:has-text("Leben") input');
    await dial.fill('200');
    await editor.locator('.popup label:has-text("Farbe") input').fill('#33ddff');
    await shot('element');
    assert.deepEqual([(await map()).elements[0].set, (await map()).elements[0].color], [{ hp: 200 }, '#33ddff']);
    await editor.keyboard.press('Escape');
    assert.ok(await editor.locator('.popup').isHidden(), 'Menü zu');
    await editor.locator('.dial:has-text("Energie je Leben") input').fill('200');
    assert.equal((await map()).rules.health, 200);

    // Unerreichbares wird gemeldet, sobald nichts mehr von selbst ergänzt wird.
    await tool('Linie');
    await drag(at(0.4, 0.1), at(0.6, 0.1));
    await tool('Auswählen');
    await editor.uncheck('label:has-text("Stufen automatisch") input');
    await editor.waitForSelector('.lost:not([hidden])');
    await shot('unerreichbar');
    await editor.click('button:has-text("Stufen ergänzen")');
    await editor.waitForSelector('.lost', { state: 'hidden' });

    for (const name of ['Ruhig', 'Wild']) {
      await editor.selectOption('select[aria-label^="Wie viel"]', { label: name });
      await editor.click('button.make');
    }
    assert.ok((await map()).elements.length >= 8, 'Level gefüllt');
    await editor.waitForTimeout(300);
    await shot('level');

    const badge = editor.locator('.items [data-panel="score"]');
    await badge.scrollIntoViewIfNeeded();
    const c = await badge.boundingBox();
    await drag([c.x + c.width / 2, c.y + c.height / 2], at(0.7, 0.9));
    await drag(at(0.7, 0.9), at(0.8, 0.9));
    const { score } = (await map()).panels;
    assert.ok(Math.abs(score.x - 0.8) < 0.03 && Math.abs(score.y - 0.9) < 0.03, 'Lebensanzeige verschoben');
    await r.beamer.waitForTimeout(300);
    await r.shot('editor-anzeigen');
    await tool('Auswählen');

    const p = await r.phone(LANDSCAPE);
    await r.startRound();
    await until(async () => (await p.bar()).includes('♥'), 'Runde läuft');
    await r.beamer.waitForTimeout(3500);
    await r.shot('editor-runde');
    await editor.click('.modes button:has-text("Show")');
    await editor.waitForTimeout(300);
    await shot('show');
    await editor.reload();
    assert.ok((await map()).elements.length >= 8, 'nach dem Neuladen noch da');
    const furniture = (await map()).surfaces.filter((s) => s.role !== 'step').length;
    await editor.click('.modes button:has-text("Spiel")');
    await editor.click('button:has-text("Alles leeren")');
    const empty = await map();
    assert.deepEqual([empty.elements.length, empty.autoSteps, empty.surfaces.length], [0, false, furniture], 'nur Flächen übrig');
    await r.close();
  },

  /** Alle Elemente auf einem Bild, zum Beurteilen des Aussehens. */
  async elemente(env) {
    const r = await room(env, 'Möbelkrieg');
    const types = await r.editor.evaluate(() => [...document.querySelectorAll('.items [data-type]')].map((b) => b.dataset.type));
    await r.editor.evaluate((list) => {
      const saved = JSON.parse(localStorage['project-mapping']);
      const map = saved.maps[saved.current];
      const shelf = (y) => ({ ...map.surfaces[0], id: undefined, role: 'platform', name: 'Regal', points: [[0.03, y], [0.97, y], [0.97, y + 0.012], [0.03, y + 0.012]].map(([x, z]) => ({ x, y: z })) });
      Object.assign(map, { surfaces: [0.28, 0.52, 0.76].map(shelf), autoSteps: false, elements: list.map((type, i) => ({ id: type, type, x: 0.08 + (i % 7) * 0.14, y: [0.28, 0.52, 0.76, 0.985][Math.floor(i / 7)] - (['heli', 'drone', 'gravity', 'hole', 'spider', 'bumper'].includes(type) ? 0.1 : 0) })) });
      localStorage['project-mapping'] = JSON.stringify(saved);
    }, types);
    await r.editor.reload();
    await r.editor.click('.modes button:has-text("Spiel")');
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    await r.phone(PORTRAIT);
    await r.beamer.waitForTimeout(1500);
    await r.shot('elemente');
    await r.close();
  },

  /** Handy-Scan mit nachgebauter Kamera: Sie filmt das echte Beamerfenster an einer Wand mit einem Bild. */
  async scan(env) {
    const r = await room(env, 'Regalklettern');
    await r.beamer.setViewportSize({ width: 960, height: 540 });
    await r.editor.click('button:has-text("Mit dem Handy scannen")');
    const code = await until(() => r.beamer.evaluate(() => sessionStorage['project-mapping-scan']), 'Scan bereit');
    await r.editor.waitForSelector('.scan-box canvas:not([hidden])');
    await r.shot('scan-start');
    const context = await env.browser.newContext({ viewport: PORTRAIT, hasTouch: true });
    const phone = await context.newPage();
    phone.on('pageerror', (e) => r.errors.push(`Scan: ${e.message}`));
    // Bild an der Wand in Anteilen des Beamerbilds; die Kamera sieht alles verkleinert und leicht verdreht.
    const PICTURE = [0.55, 0.3, 0.2, 0.3];
    await phone.addInitScript(([x, y, w, h]) => {
      const camera = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      const ctx = camera.getContext('2d');
      ctx.fillRect(0, 0, 1280, 720);
      window.VIEW = [0.95, 0.06, -0.05, 0.93, 170, 60];
      window.film = async (data) => {
        const image = new Image();
        image.src = data;
        await image.decode();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 1280, 720);
        ctx.setTransform(...window.VIEW);
        ctx.drawImage(image, 0, 0, 960, 540);
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = '#c8c4bc';
        ctx.fillRect(0, 0, 960, 540);
        ctx.fillStyle = '#7a5a48';
        ctx.fillRect(x * 960, y * 540, w * 960, h * 540);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#141414';
        ctx.fillRect(-300, -300, 1600, 1200);
        ctx.globalCompositeOperation = 'source-over';
      };
      // Ohne Teilen-Menü landet der gesicherte Scan als Download.
      Object.defineProperty(navigator, 'canShare', { value: undefined });
      navigator.mediaDevices.getUserMedia = async () => camera.captureStream(30);
    }, PICTURE);
    await phone.goto(`${env.url}#scan=${code}`);
    let filming = true;
    const film = (async () => {
      while (filming) {
        const shot = await r.beamer.screenshot({ type: 'jpeg', quality: 90 });
        await phone.evaluate((d) => window.film(d), `data:image/jpeg;base64,${shot.toString('base64')}`);
      }
    })();
    const words = () => phone.textContent('.words');
    try {
      await phone.click('button:has-text("Kamera starten")');
      await phone.click('button:has-text("Scan starten")');
      await phone.waitForTimeout(1500);
      await phone.screenshot({ path: `${SHOTS}/scan-kamera.png` });
      await until(async () => { const t = await words(); assert.ok(!t.includes('nicht geklappt'), t); return t.includes('Tippe auf ein Möbel'); }, 'Scan fertig', 90000);
    } finally {
      filming = false;
      await film;
    }
    const [x, y, w, h] = PICTURE;
    const at = await phone.evaluate(([px, py]) => {
      const [a, b, c, d, e, f] = window.VIEW;
      const box = document.querySelector('.view canvas').getBoundingClientRect();
      const k = Math.min(box.width / 1280, box.height / 720);
      return [box.x + (box.width - 1280 * k) / 2 + (a * px + c * py + e) * k, box.y + (box.height - 720 * k) / 2 + (b * px + d * py + f) * k];
    }, [(x + w / 2) * 960, (y + h / 2) * 540]);
    await phone.touchscreen.tap(...at);
    await until(async () => (await words()).includes('Passt der Umriss'), 'Umriss gefunden');
    await phone.screenshot({ path: `${SHOTS}/scan-foto.png` });
    await r.beamer.waitForTimeout(200);
    await r.shot('scan-umriss');
    await phone.click('button:has-text("Übernehmen")');
    await until(async () => (await words()).includes('übernommen'), 'Bestätigung vom Beamer');
    const added = await r.editor.evaluate(() => { const s = JSON.parse(localStorage['project-mapping']); return s.maps[s.current].surfaces.at(-1); });
    assert.equal(added.kind, 'quad');
    [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].forEach(([px, py], i) => {
      const p = added.points[i];
      assert.ok(Math.abs(p.x - px) < 0.008 && Math.abs(p.y - py) < 0.008, `Ecke ${i}: ${JSON.stringify(p)} statt ${px}/${py}`);
    });
    // Statt zu tippen ein Viereck grob über das Bild ziehen.
    await phone.mouse.move(at[0] - 34, at[1] - 28);
    await phone.mouse.down();
    await phone.mouse.move(at[0] + 32, at[1] + 27, { steps: 4 });
    await phone.mouse.up();
    await until(async () => (await words()).includes('Passt der Umriss'), 'aufgezogenes Viereck');
    await phone.screenshot({ path: `${SHOTS}/scan-gezogen.png` });
    await phone.click('button:has-text("Verwerfen")');
    const [saved] = await Promise.all([phone.waitForEvent('download'), phone.click('button:has-text("Scan sichern")')]);
    assert.match(saved.suggestedFilename(), /^handy-scan-1\.7778\.png$/);
    await r.editor.screenshot({ path: `${SHOTS}/scan-editor.png` });
    await r.editor.click('.scan-box button:has-text("Fertig")');
    await until(async () => (await r.players()).length === 0 && r.editor.locator('.scan-box').isHidden(), 'Scan zu');
    await context.close();
    await r.close();
  },

  /** Volles Level in Full HD mit zwei Handys: Rechenzeit und Zeichenbefehle je Bild, in Beamer- und Bedienfenster. */
  async tempo(env) {
    const r = await room(env, 'Möbelkrieg');
    await r.beamer.setViewportSize({ width: 1920, height: 1080 });
    // Immer dasselbe zufällige Level, damit sich Messungen vergleichen lassen.
    await r.editor.evaluate(() => { let n = 7; Math.random = () => (n = (n * 16807) % 2147483647) / 2147483647; });
    await r.editor.selectOption('select[aria-label^="Wie viel"]', { label: 'Wild' });
    await r.editor.click('button.make');
    const phones = [await r.phone(LANDSCAPE), await r.phone(LANDSCAPE)];
    await until(async () => (await r.players()).length === 2, 'zwei Mitspieler');
    const show = async (name) => {
      const [wall, desk] = await Promise.all([measure(r.beamer, 5000), measure(r.editor, 5000)]);
      console.log(`  ${name} Beamer ${JSON.stringify(wall)}\n  ${name} Bedienfenster ${JSON.stringify(desk)}`);
    };
    await show('Lobby');
    await r.startRound();
    await until(async () => (await phones[0].bar()).includes('♥'), 'Runde läuft');
    for (const [i, p] of phones.entries()) {
      const [stick, fire] = [await p.middle('.pad.move'), await p.middle('.pad.shoot')];
      await p.touch('touchStart', [stick, fire]);
      await p.touch('touchMove', [p.off(stick, i ? -50 : 50, -20), fire]);
    }
    await show('Runde');
    await r.shot('tempo');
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

const shows = {
  /** Bilder vom Bedienfenster: leer, Show und Spiel. Im Spiel darf sich dort nichts dauerhaft bewegen, das kostet Bilder an der Wand. */
  async bedienung(env) {
    const pic = (page, name) => page.screenshot({ path: `${SHOTS}/bedienung-${name}.png` });
    const moving = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect.getTiming().iterations === Infinity && a.effect.target.checkVisibility()).length);
    const fits = (page) => page.evaluate(() => ['header', '.left', '.right'].every((q) => { const e = document.querySelector(q); return e.scrollWidth <= e.clientWidth; }));
    const empty = await stage(env, { version: 1, name: 'Neu', surfaces: [] });
    await empty.editor.waitForTimeout(400);
    await pic(empty.editor, 'leer');
    await empty.close();
    const show = await stage(env, {
      version: 1, name: 'Wohnzimmer',
      surfaces: [surface('neon', 0.06, 0.12, 0.25, 0.7), surface('aquarium', 0.38, 0.3, 0.24, 0.25), surface('kaleido', 0.7, 0.2, 0.2, 0.36, 'ellipse')],
    });
    await show.editor.click('.plus');
    await show.editor.waitForTimeout(2500);
    assert.ok(await fits(show.editor), 'Show passt in die Breite');
    await pic(show.editor, 'show');
    await show.close();
    const r = await room(env, 'Möbelkrieg');
    await r.editor.click('button.make');
    await r.editor.mouse.move(600, 60);
    await until(async () => (await moving(r.editor)) === 0, 'keine Daueranimation im Spiel');
    await r.editor.waitForTimeout(400);
    assert.ok(await fits(r.editor), 'Spiel passt in die Breite');
    await pic(r.editor, 'spiel');
    await r.editor.locator('.items button').first().scrollIntoViewIfNeeded();
    await r.editor.locator('aside.right').evaluate((a) => a.scrollBy(0, 300));
    const box = await r.editor.locator('.overlay').boundingBox();
    await r.editor.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.8, { button: 'right' });
    await r.editor.waitForTimeout(400);
    await pic(r.editor, 'elemente');
    await r.close();
  },

  /** Jede Animation auf einem Bild, je zwölf zusammen; ein kaputter Shader meldet sich als Fehler. */
  async animationen(env) {
    const r = await stage(env, { version: 1, name: 'Alle', surfaces: [surface('neon', 0, 0, 0.1, 0.1)] });
    const all = await r.editor.evaluate(() => [...document.querySelectorAll('.effects [data-effect]')].map((b) => b.dataset.effect));
    assert.ok(all.length >= 40, `${all.length} Animationen`);
    await r.close();
    for (let page = 0; page * 12 < all.length; page++) {
      const surfaces = all.slice(page * 12, page * 12 + 12).map((effect, i) => {
        const { color1, color2, ...rest } = surface(effect, (i % 4) * 0.25 + 0.005, Math.floor(i / 4) / 3 + 0.005, 0.24, 0.32);
        return rest;
      });
      const one = await stage(env, { version: 1, name: 'Seite', surfaces });
      await one.editor.uncheck('label:has-text("Griffe") input');
      await one.beamer.waitForTimeout(2500);
      await one.shot(`animationen-${page + 1}`);
      await one.close();
    }
  },

  /** Ebenen, Bild, Musik, Programm mit Übergang und Neuanpassen, alles über die Oberfläche. */
  async show(env) {
    const r = await stage(env, {
      version: 1, name: 'Wohnzimmer',
      surfaces: [surface('vines', 0.06, 0.12, 0.25, 0.7), surface('hex', 0.38, 0.3, 0.24, 0.25), surface('kaleido', 0.7, 0.2, 0.2, 0.36, 'ellipse')],
    });
    const { editor, beamer } = r;
    const box = await editor.locator('.overlay').boundingBox();
    const at = (x, y) => [box.x + x * box.width, box.y + y * box.height];
    const shot = (name) => editor.screenshot({ path: `${SHOTS}/show-${name}.png` });
    const light = () => beamer.evaluate(() => new Promise((done) => requestAnimationFrame(() => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 36;
      const g = c.getContext('2d');
      g.drawImage(document.querySelector('canvas'), 0, 0, 64, 36);
      done([...g.getImageData(0, 0, 64, 36).data].reduce((a, b) => a + b, 0));
    })));

    // Schrift als Schablone über den Waben, dann ein eigenes Bild auf die Ranken.
    await editor.mouse.click(...at(0.5, 0.42));
    await editor.click('button:has-text("+ Ebene")');
    await editor.click('.chips [data-group="own"]');
    await editor.click('.effects [data-effect="text"]');
    await editor.fill('.controls textarea', 'PARTY {neujahr}');
    await editor.selectOption('label:has-text("Wie die Ebene wirkt") select', 'mask');
    const hex = (await r.map()).surfaces[1];
    assert.deepEqual([hex.effect, hex.layers[0].effect, hex.layers[0].blend, hex.layers[0].text], ['hex', 'text', 'mask', 'PARTY {neujahr}']);
    await editor.mouse.click(...at(0.15, 0.5));
    const png = await editor.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 400; c.height = 300;
      const g = c.getContext('2d');
      g.fillStyle = '#e33'; g.fillRect(0, 0, 400, 300);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(200, 150, 90, 0, 7); g.fill();
      return c.toDataURL().split(',')[1];
    });
    await editor.setInputFiles('.shelf input[type=file]', { name: 'Foto.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await until(async () => (await r.map()).surfaces[0].effect === 'media', 'Bild liegt auf der Fläche');
    // Ein kurzes Video entsteht im Browser selbst.
    await editor.mouse.click(...at(0.8, 0.38));
    const film = await editor.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      const g = c.getContext('2d');
      const rec = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm' });
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.start();
      for (let i = 0; i < 20; i++) { g.fillStyle = `hsl(${i * 18} 90% 55%)`; g.fillRect(0, 0, 160, 160); await new Promise((f) => setTimeout(f, 50)); }
      await new Promise((f) => { rec.onstop = f; rec.stop(); });
      return btoa(String.fromCharCode(...new Uint8Array(await new Blob(parts).arrayBuffer())));
    });
    await editor.setInputFiles('.shelf input[type=file]', { name: 'Film.webm', mimeType: 'video/webm', buffer: Buffer.from(film, 'base64') });
    await until(async () => (await r.map()).surfaces[2].effect === 'media', 'Video liegt auf der Fläche');
    const hues = new Set();
    await until(async () => { hues.add(await light()); return hues.size > 3; }, 'Video läuft auf dem Beamer');
    await r.shot('show-ebenen');
    await editor.click('.chips [data-group="all"]');
    await editor.click('.effects [data-effect="kaleido"]');

    // Zwei Szenen, dann abspielen.
    await editor.click('.plus');
    await editor.click('.plus');
    await editor.click('.moods button:has-text("Winternacht")');
    await editor.locator('.scene-detail label:has-text("Dauer") input').fill('6');
    await editor.locator('.scene-detail label:has-text("Dauer") input').blur();
    await editor.selectOption('.scene-detail label:has-text("Flächen wechseln") select', 'right');
    await editor.selectOption('.scene-detail label:has-text("Übergang") select', 'circle');
    await editor.locator('.scene-detail label:has-text("Übergang (s)") input').fill('4');
    await editor.locator('.scene-detail label:has-text("Übergang (s)") input').blur();
    let { program, surfaces } = await r.map();
    assert.equal(program.scenes.length, 2);
    assert.equal(program.scenes[0].parts[surfaces[1].id].effect, 'hex', 'erste Szene unverändert');
    assert.equal(program.scenes[1].parts[surfaces[1].id].effect, surfaces[1].effect, 'offene Szene folgt den Flächen');
    assert.deepEqual([program.scenes[1].seconds, program.scenes[1].fade, program.scenes[1].transition], [6, 4, 'circle']);
    // Balken kürzen: Die dritte Fläche kommt erst später dazu.
    const grip = await editor.locator('.track').nth(2).locator('.grip').first().boundingBox();
    await editor.mouse.move(grip.x + 3, grip.y + 8);
    await editor.mouse.down();
    await editor.mouse.move(grip.x + 200, grip.y + 8, { steps: 4 });
    await editor.mouse.up();
    ({ program, surfaces } = await r.map());
    assert.ok(program.scenes[1].parts[surfaces[2].id].from > 0.2, 'Einsatz verschoben');
    await shot('programm');
    await editor.click('.scene >> nth=0');
    assert.equal((await r.map()).surfaces[1].effect, 'hex', 'Szene 1 wieder offen');
    await editor.click('button:has-text("Abspielen")');
    await beamer.waitForTimeout(700);
    await editor.click('.scene >> nth=1');
    await beamer.waitForTimeout(1900);
    await r.shot('show-uebergang');
    await until(() => editor.locator('.scene.live >> nth=0').textContent().then((t) => t.includes('Szene 1')), 'von selbst zurück zu Szene 1', 15000);
    await editor.click('button[title="Programm beenden"]');

    await editor.click('.sound button:has-text("Mikrofon")');
    await editor.waitForSelector('.meter:not([hidden])');
    await until(() => editor.evaluate(() => [...document.querySelectorAll('.meter i')].some((i) => parseFloat(i.style.height) > 40)), 'hört das Testsignal');
    await editor.click('.sound button:has-text("Mikrofon")');

    // Beamer verrückt: zwei Marken ziehen, alles wandert mit.
    const before = (await r.map()).surfaces;
    await editor.click('button:has-text("Raum neu anpassen")');
    const now = await editor.locator('.overlay').boundingBox();
    const spot = (p) => [now.x + p.x * now.width, now.y + p.y * now.height];
    const drag = async (p, dx, dy) => {
      const [x, y] = spot(p);
      await editor.mouse.move(x, y);
      await editor.mouse.down();
      await editor.mouse.move(x + dx * now.width, y + dy * now.height, { steps: 5 });
      await editor.mouse.up();
    };
    await drag(before[0].points[0], 0.04, 0.03);
    await beamer.waitForTimeout(400);
    await shot('anpassen');
    await r.shot('show-anpassen');
    await editor.click('button:has-text("Passt")');
    const after = (await r.map()).surfaces;
    after.forEach((s, i) => s.points.forEach((p, n) => {
      assert.ok(Math.abs(p.x - before[i].points[n].x - 0.04) < 0.01 && Math.abs(p.y - before[i].points[n].y - 0.03) < 0.01, 'alles ist mitgewandert');
    }));
    await editor.keyboard.press('Control+z');
    assert.deepEqual((await r.map()).surfaces[0].points, before[0].points, 'Rückgängig');

    // Nach dem Neuladen ist auch das Bild wieder da, in beiden Fenstern.
    await editor.reload();
    await beamer.reload();
    await until(async () => (await light()) > 64 * 36 * 255, 'Beamer zeigt nach dem Neuladen wieder etwas');
    await editor.waitForSelector('.shelf .item >> nth=1');
    assert.equal(await editor.locator('.shelf .item').count(), 2, 'Bild und Video in der Sammlung');
    const [load] = await Promise.all([editor.waitForEvent('download'), editor.click('button:has-text("Sichern")')]);
    const file = JSON.parse(await readFile(await load.path(), 'utf8'));
    assert.ok(file.media[0].data.startsWith('data:image/webp'), 'Bild steckt in der Raumdatei');
    await r.close();
  },
};
Object.assign(scenarios, shows);

/** Zeichnen und Bearbeiten: Malen, Zoom, Formen, Rechtsklick, Löcher, Fächer. */
const mapping = {
  async mapping(env) {
    const r = await stage(env, { version: 1, name: 'Wand', surfaces: [surface('hex', 0.55, 0.1, 0.35, 0.5)] });
    const { editor, beamer } = r;
    const box = await editor.locator('.overlay').boundingBox();
    const at = (x, y) => [box.x + x * box.width, box.y + y * box.height];
    const shot = (name) => editor.screenshot({ path: `${SHOTS}/mapping-${name}.png` });
    const list = async () => (await r.map()).surfaces;
    const last = async () => (await list()).at(-1);
    const drag = async (from, to) => {
      await editor.mouse.move(...at(...from));
      await editor.mouse.down();
      await editor.mouse.move(...at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2), { steps: 3 });
      await editor.mouse.move(...at(...to), { steps: 3 });
      await editor.mouse.up();
    };
    const menu = async (x, y) => { await editor.mouse.click(...at(x, y), { button: 'right' }); await editor.waitForSelector('.popup:not([hidden])'); };
    const close = async (a, b, what) => assert.ok(Math.abs(a - b) < 0.004, `${what}: ${a} statt ${b}`);

    // Malen in zwei Zügen. Ist der Umriss zu, entsteht die Fläche, noch bevor die Taste losgelassen wird.
    await editor.click('.tools button:has-text("Malen")');
    const curve = (i) => at(0.25 + Math.cos(i / 8) * 0.13, 0.3 + Math.sin(i / 8) * (0.2 + 0.03 * Math.sin(i / 2)));
    await editor.mouse.move(...curve(0));
    await editor.mouse.down();
    for (let i = 1; i <= 25; i++) await editor.mouse.move(...curve(i), { steps: 2 });
    await editor.mouse.up();
    assert.equal((await list()).length, 1, 'offener Strich ist noch keine Fläche');
    await editor.mouse.move(...curve(26));
    await editor.mouse.down();
    for (let i = 27; i <= 49; i++) await editor.mouse.move(...curve(i), { steps: 2 });
    await shot('malen');
    await editor.mouse.move(...curve(51), { steps: 3 });
    await until(async () => (await list()).length === 2, 'Umriss schließt sich');
    await editor.mouse.up();
    const blob = await last();
    assert.equal(blob.kind, 'polygon');
    assert.ok(blob.points.length > 7 && blob.points.length <= 64, `${blob.points.length} Punkte`);

    // Zoom an die Mausposition: Der Punkt unter dem Zeiger bleibt stehen, die Wand ändert sich nicht.
    const corner = (await list())[0].points[0];
    const wall = () => beamer.evaluate(() => { const c = document.querySelector('canvas'); return [c.width, c.height].join(); });
    const before = await wall();
    await editor.mouse.click(...at(0.7, 0.35));
    await editor.mouse.move(...at(corner.x, corner.y));
    for (let i = 0; i < 8; i++) await editor.mouse.wheel(0, -120);
    await until(async () => parseInt(await editor.textContent('.zoom button:nth-child(2)')) > 500, 'vergrößert');
    await editor.waitForTimeout(100);
    await shot('zoom');
    await beamer.screenshot({ path: `${SHOTS}/mapping-wand.png` });
    const k = parseInt(await editor.textContent('.zoom button:nth-child(2)')) / 100;
    await drag([corner.x, corner.y], [corner.x + 0.1, corner.y + 0.1]);
    const now = (await list())[0].points[0];
    await close(now.x - corner.x, 0.1 / k, 'feiner Weg waagerecht');
    await close(now.y - corner.y, 0.1 / k, 'feiner Weg senkrecht');
    assert.equal(await wall(), before, 'Wand bleibt gleich');
    await editor.keyboard.press('Control+z');
    await editor.keyboard.press('0');
    await until(async () => (await editor.textContent('.zoom button:nth-child(2)')) === '100 %', 'ganzes Bild');

    // Fertige Form über das Werkzeug, Rechtsklick in der Liste, Regler für Zacken.
    await editor.click('.shapes button[title="Stern"]');
    await drag([0.62, 0.18], [0.76, 0.42]);
    assert.deepEqual([(await last()).kind, (await last()).form], ['shape', 'star']);
    await editor.click('.surfaces li:has-text("Stern")', { button: 'right' });
    await editor.locator('.popup label:has-text("Zacken") input').fill('0.7');
    assert.equal((await last()).amount, 0.7);
    await shot('menue');
    await editor.fill('.popup .rename', 'Bild');
    await editor.click('.popup button:has-text("Als Loch in")');
    await until(async () => (await list()).length === 2, 'ausgestanzt');
    assert.equal((await list()).find((s) => s.name === 'hex').holes.length, 1);
    await editor.keyboard.press('Escape');

    // Runde Kante ziehen: Griff in der Mitte der Oberkante.
    await drag([0.725, 0.1], [0.725, 0.04]);
    const big = async () => (await list()).find((s) => s.name === 'hex');
    assert.ok((await big()).bends[0] > 0.03, 'Kante ist rund');
    await shot('loch');
    await beamer.screenshot({ path: `${SHOTS}/mapping-loch.png` });

    // Regal in Fächer teilen, dann alles auf einmal zurück.
    await editor.click('.tools button:has-text("Viereck")');
    await drag([0.08, 0.62], [0.4, 0.95]);
    await menu(0.2, 0.8);
    await editor.click('.popup button:has-text("In Fächer teilen")');
    await editor.click('.popup button.primary');
    assert.equal((await list()).length, 11, 'neun Fächer');
    await shot('faecher');
    await editor.keyboard.press('Control+z');
    assert.equal((await list()).length, 3);

    // Einrasten: Eine neue Fläche knapp neben der Ecke beginnt genau auf ihr.
    await editor.click('.tools button:has-text("Viereck")');
    await drag([0.403, 0.623], [0.5, 0.8]);
    await close((await last()).points[0].x, 0.4, 'eingerastet');
    assert.ok(Math.abs((await last()).points[0].x - 0.4) < 0.0005, 'genau auf der Ecke');

    // Im Spiel vergrößert sich das Level mit, ein Klick trifft trotzdem die Fläche unter dem Zeiger.
    await editor.click('.modes button:has-text("Spiel")');
    await editor.waitForTimeout(250);
    // Ohne die Zeitleiste der Show liegt die Bühne an einer anderen Stelle.
    const play = await editor.locator('.overlay').boundingBox();
    const spot = [play.x + 0.3 * play.width, play.y + 0.8 * play.height];
    await editor.mouse.move(...spot);
    await editor.mouse.wheel(0, -300);
    await editor.waitForTimeout(250);
    await editor.mouse.click(...spot);
    await shot('spiel');
    assert.match(await editor.textContent('.surfaces li.on'), /Viereck/);
    await editor.click('.modes button:has-text("Show")');
    await editor.click('.zoom button:nth-child(2)');
    await editor.click('.surfaces li >> nth=0');

    // Kopieren in einen anderen Raum.
    await editor.keyboard.press('Control+c');
    await editor.click('header button:has-text("Neu")');
    await editor.keyboard.press('Control+v');
    assert.equal((await list()).length, 1);
    await menu(0.05, 0.05);
    assert.ok(await editor.isVisible('.popup button:has-text("Einfügen")'), 'Menü auf leerer Stelle');
    await r.close();
  },
};
Object.assign(scenarios, mapping);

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
