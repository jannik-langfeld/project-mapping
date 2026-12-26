import { el } from './dom';
import { EFFECTS, MOODS, type Mood } from './effects';
import { contains, distance, type Vec2 } from './geometry';
import { drawLevel } from './game/draw';
import { buildLevel, type Level } from './game/level';
import { GAME_KEYS, type GameId, type GameStatus } from './game/session';
import { drawGuide } from './guide';
import { sameOrigin, targetOrigin, type Frame, type ToEditor, type ToOutput } from './link';
import {
  createSurface, emptyMap, lookFor, MAX_POINTS, newId, parseMap, ROLES, shapeOf, VIRTUAL_HEIGHT,
  type Look, type Role, type Surface, type SurfaceKind,
} from './model';
import { drawQr } from './net/qr';
import { clock, Renderer } from './renderer';
import { Store } from './store';

type Tool = 'select' | SurfaceKind;
type Drag =
  | { kind: 'corner'; index: number; start: Vec2; origin: Vec2[]; moved: boolean }
  | { kind: 'move'; start: Vec2; origin: Vec2[]; moved: boolean }
  | { kind: 'draw'; start: Vec2; end: Vec2 };

const TOOLS: { id: Tool; label: string; icon: string; tip: string }[] = [
  { id: 'select', label: 'Auswählen', icon: '⬚', tip: 'Fläche anklicken, Ecken oder die ganze Fläche ziehen. Umschalt halten für feine Bewegung.' },
  { id: 'quad', label: 'Viereck', icon: '▱', tip: 'Viereck aufziehen. Danach schiebst du die vier Ecken einzeln an die richtige Stelle.' },
  { id: 'ellipse', label: 'Kreis', icon: '◯', tip: 'Kreis aufziehen, zum Beispiel für Uhren, Lampen oder Teller.' },
  { id: 'polygon', label: 'Freie Form', icon: '✎', tip: 'Punkt für Punkt klicken. Klick auf den ersten Punkt oder Enter schließt die Form, Esc bricht ab.' },
];

const GAMES: { id: GameId; name: string; text: string; keys: string }[] = [
  { id: 'climb', name: 'Regalklettern', text: 'Wer zuerst fünf Sterne holt, gewinnt. Spring anderen auf den Kopf, um sie kurz zu bremsen.', keys: 'Pfeiltasten und Leertaste gehen auch.' },
  { id: 'brawl', name: 'Möbelkrieg', text: 'Jeder hat drei Leben, der Letzte gewinnt. Kisten bringen neue Waffen. Allein spielst du gegen den Computer.', keys: 'Ohne Handy: Pfeiltasten, Leertaste springt, X schießt, W zielt hoch.' },
  { id: 'tanks', name: 'Panzerschlacht', text: 'Reihum fahren, zielen, schießen. Volltreffer kosten zwei Leben, nahe Einschläge eins. Achte auf den Wind. Allein spielst du gegen den Computer.', keys: 'Ohne Handy: links und rechts fahren, hoch und runter zielen, X halten und loslassen, Leertaste wechselt das Geschoss.' },
];

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function startEditor(): void {
  const store = new Store();
  let selected: string | null = store.map.surfaces[0]?.id ?? null;
  let corner: number | null = null;
  let tool: Tool = 'select';
  let draft: Vec2[] = [];
  let drag: Drag | null = null;
  let hover: Vec2 | null = null;
  let black = false;
  let showGuide = true;
  let mode: 'show' | 'game' = 'show';
  let figure = 1;
  let gameId: GameId = 'climb';
  let game: GameStatus | null = null;
  let output: Window | null = null;
  let outputSeen = 0;
  let outputFullscreen = false;
  let aspect = 16 / 9;
  let shownGame = '';
  let undo: string[] = [];
  let redo: string[] = [];
  let snapshot = JSON.stringify(store.map);

  const surfaces = (): Surface[] => store.map.surfaces;
  const active = (): Surface | undefined => surfaces().find((s) => s.id === selected);

  // ---------- Aufbau ----------
  const rooms = el('select', { title: 'Raum wechseln' });
  const roomName = el('input', { className: 'room-name', maxLength: 60, ariaLabel: 'Name des Raums' });
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const status = el('span', { className: 'status' });
  const beamer = el('button', { className: 'primary', textContent: 'Beamer starten' });
  const blackout = el('button', { textContent: 'Schwarz', title: 'Beamerbild schwarz schalten (B)' });
  const guideToggle = el('input', { type: 'checkbox', checked: true });
  const undoButton = el('button', { textContent: '↶', title: 'Rückgängig (Strg+Z)', ariaLabel: 'Rückgängig' });
  const redoButton = el('button', { textContent: '↷', title: 'Wiederholen (Strg+Y)', ariaLabel: 'Wiederholen' });
  const button = (textContent: string, title: string, onclick: () => void): HTMLButtonElement =>
    el('button', { textContent, title, onclick });

  const modes = el('div', { className: 'modes' }, button('Show', 'Animationen auf Flächen zeigen', () => setMode('show')), button('Spiel', 'Auf deinen Flächen spielen', () => setMode('game')));

  const header = el(
    'header', {},
    modes,
    rooms, roomName,
    button('Neu', 'Neuen, leeren Raum anlegen', () => { store.add(emptyMap(`Raum ${store.maps.length + 1}`)); switched(); }),
    button('Löschen', 'Diesen Raum löschen', removeRoom),
    button('Sichern', 'Raum als Datei herunterladen', exportRoom),
    button('Öffnen', 'Gesicherten Raum laden', () => file.click()),
    file,
    el('span', { className: 'gap' }),
    undoButton, redoButton,
    el('label', { title: 'Griffe und Mauszeiger auch auf der Wand zeigen' }, guideToggle, ' Griffe auf der Wand'),
    blackout, status, beamer,
  );

  const toolbar = el('div', { className: 'tools' });
  const toolButtons = TOOLS.map((t) => {
    const b = el('button', { title: t.tip, onclick: () => setTool(t.id) }, el('span', { className: 'icon', textContent: t.icon }), t.label);
    toolbar.append(b);
    return b;
  });
  const list = el('ul', { className: 'surfaces' });
  const moods = el('div', { className: 'moods' });
  MOODS.forEach((m) => moods.append(button(m.name, `Alle Flächen im Stil „${m.name}“ einrichten`, () => applyMood(m))));
  moods.append(button('Überrasch mich', 'Bunt gemischt', surprise));

  const canvas = el('canvas');
  const overlay = el('canvas', { className: 'overlay', tabIndex: 0 });
  const empty = el(
    'div', { className: 'empty' },
    el('strong', { textContent: 'Zieh deine erste Fläche auf' }),
    'Wähle links Viereck, Kreis oder freie Form und zeichne hier, wo an der Wand etwas leuchten soll.',
  );
  const stage = el('div', { className: 'stage' }, canvas, overlay, empty);
  const tip = el('p', { className: 'tip' });
  const main = el('main', {}, stage, tip);

  const effects = el('div', { className: 'effects' });
  const controls = el('div', { className: 'controls' });
  const qr = el('canvas', { width: 480, height: 480, className: 'qr' });
  const gameChoice = el('div', { className: 'games' }, ...GAMES.map((g) => button(g.name, g.text, () => { gameId = g.id; shownGame = ''; refreshGame(); })));
  const gameText = el('p', { className: 'none' });
  const gameHint = el('p', { className: 'none' });
  const players = el('ul', { className: 'players' });
  const startRound = el('button', { className: 'primary', textContent: 'Runde starten', onclick: () => tell({ type: 'start' }) });
  const figureSize = el('input', { type: 'range', min: '0.5', max: '2', step: '0.05' });
  figureSize.value = '1';
  figureSize.oninput = () => { figure = Number(figureSize.value); };
  const roles = el('div', { className: 'controls' });
  const gamePanel = el(
    'div', { className: 'game-panel controls' },
    gameChoice, gameText,
    qr, gameHint, players, startRound,
    el('label', { title: 'Kleiner für enge Regale, größer für eine leere Wand' }, 'Größe der Figuren', figureSize),
    roles,
  );
  document.body.className = 'editor';
  document.body.append(
    header,
    el('aside', { className: 'left' }, el('h2', { textContent: 'Fläche zeichnen' }), toolbar, el('h2', { textContent: 'Flächen' }), list, el('h2', { textContent: 'Stimmung für alle' }), moods),
    main,
    el('aside', { className: 'right' }, el('div', { className: 'show-panel' }, controls, el('h2', { textContent: 'Animationen' }), effects), gamePanel),
  );

  const renderer = new Renderer(canvas);
  const ctx = overlay.getContext('2d')!;

  // ---------- Spielemodus ----------
  function tell(message: ToOutput): void {
    if (output && !output.closed) output.postMessage(message, targetOrigin);
  }

  function setMode(next: 'show' | 'game'): void {
    mode = next;
    game = null;
    document.body.classList.toggle('playing', mode === 'game');
    [...modes.children].forEach((b, i) => b.classList.toggle('on', (i === 0) === (mode === 'show')));
    refresh();
    refreshGame();
  }

  function refreshRoles(): void {
    const s = active();
    if (!s) {
      roles.replaceChildren(el('h2', { textContent: 'Bedeutung im Spiel' }), el('p', { className: 'none', textContent: 'Wähle eine Fläche aus. Blaue Stufen ergänzt das Spiel selbst, damit alles erreichbar ist.' }));
      return;
    }
    const choice = el('select', {}, ...ROLES.map((r) => el('option', { value: r.id, textContent: r.name })));
    choice.value = s.role;
    choice.onchange = () => { s.role = choice.value as Role; changed(); refreshRoles(); };
    const lonely = s.role === 'portal' && surfaces().filter((o) => o.role === 'portal' && o.visible).length < 2;
    roles.replaceChildren(
      el('h2', { textContent: 'Bedeutung im Spiel' }),
      el('label', {}, s.name, choice),
      ...(lonely ? [el('p', { className: 'none', textContent: 'Portale brauchen ein zweites Portal.' })] : []),
    );
  }

  function refreshGame(): void {
    const open = output !== null && !output.closed;
    const key = JSON.stringify([open, game]);
    if (key === shownGame) return;
    shownGame = key;
    const chosen = GAMES.find((g) => g.id === gameId)!;
    [...gameChoice.children].forEach((b, i) => b.classList.toggle('on', GAMES[i] === chosen));
    gameText.textContent = chosen.text;
    qr.hidden = !game?.ready;
    if (game?.ready) drawQr(qr.getContext('2d')!, game.url, 0, 0, qr.width);
    gameHint.textContent = !open ? 'Klicke auf „Beamer starten“, dann erscheint hier der QR-Code.'
      : !game?.ready ? game?.error || 'Verbindung wird aufgebaut …'
      : `Mit dem Handy scannen. Alle müssen im selben WLAN sein. ${chosen.keys}`;
    players.replaceChildren(...(game?.players ?? []).map((p) => {
      const dot = el('span', { className: 'dot' });
      dot.style.background = p.color;
      return el('li', {}, dot, el('span', { className: 'name', textContent: p.name }), p.local ? p.local : p.rtt ? `${Math.round(p.rtt / 2)} ms` : '…');
    }));
    startRound.disabled = !game?.players.length || game.phase !== 'lobby';
  }

  // ---------- Zustand ----------
  function changed(): void {
    const now = JSON.stringify(store.map);
    if (now === snapshot) return;
    undo.push(snapshot);
    if (undo.length > 200) undo.shift();
    redo = [];
    snapshot = now;
    persist();
  }

  function persist(): void {
    if (!store.save()) say('Speichern im Browser hat nicht geklappt. Sichere den Raum als Datei.');
    refreshButtons();
  }

  function travel(from: string[], to: string[]): void {
    const state = from.pop();
    if (!state) return;
    to.push(snapshot);
    snapshot = state;
    store.map = JSON.parse(state);
    if (!active()) selected = null;
    corner = null;
    persist();
    refresh();
  }

  function switched(): void {
    undo = [];
    redo = [];
    snapshot = JSON.stringify(store.map);
    selected = surfaces()[0]?.id ?? null;
    corner = null;
    draft = [];
    persist();
    refresh();
  }

  function removeRoom(): void {
    if (surfaces().length && !confirm(`„${store.map.name}“ mit ${surfaces().length} Flächen endgültig löschen?`)) return;
    store.remove();
    switched();
  }

  function exportRoom(): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(store.map, null, 2)], { type: 'application/json' }));
    el('a', { href: url, download: `${store.map.name.replace(/[\\/:*?"<>|]/g, '-') || 'Raum'}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function select(id: string | null): void {
    selected = id;
    corner = null;
    refresh();
  }

  function setTool(next: Tool): void {
    tool = next;
    draft = [];
    refreshTools();
  }

  function addSurface(kind: SurfaceKind, points: Vec2[]): void {
    const s = createSurface(kind, points, surfaces());
    surfaces().push(s);
    selected = s.id;
    corner = null;
    setTool('select');
    changed();
    refresh();
  }

  function removeSurface(id: string): void {
    store.map.surfaces = surfaces().filter((s) => s.id !== id);
    if (selected === id) selected = null;
    corner = null;
    changed();
    refresh();
  }

  function duplicate(): void {
    const s = active();
    if (!s) return;
    const copy: Surface = {
      ...structuredClone(s),
      id: newId(),
      name: `${s.name} Kopie`.slice(0, 60),
      seed: Math.random() * 100,
      points: s.points.map((p) => ({ x: p.x + 0.03, y: p.y + 0.04 })),
    };
    surfaces().push(copy);
    select(copy.id);
    changed();
  }

  function applyMood(mood: Mood): void {
    const shift = Math.floor(Math.random() * mood.effects.length);
    surfaces().forEach((s, i) => {
      const [color1, color2] = mood.palettes[(i + shift) % mood.palettes.length];
      Object.assign(s, lookFor(mood.effects[(i + shift) % mood.effects.length]), { color1, color2 });
    });
    changed();
    refresh();
  }

  function surprise(): void {
    const animations = EFFECTS.filter((e) => !e.tool);
    const palettes = MOODS.flatMap((m) => m.palettes);
    surfaces().forEach((s) => {
      const [color1, color2] = pick(palettes);
      Object.assign(s, lookFor(pick(animations).id), { color1, color2, scale: 0.7 + Math.random(), speed: 0.6 + Math.random() });
    });
    changed();
    refresh();
  }

  // ---------- Anzeige ----------
  let sayTimer = 0;
  function say(text: string): void {
    tip.textContent = text;
    tip.classList.add('alert');
    clearTimeout(sayTimer);
    sayTimer = window.setTimeout(refreshTools, 8000);
  }

  function refreshTools(): void {
    clearTimeout(sayTimer);
    toolButtons.forEach((b, i) => b.classList.toggle('on', TOOLS[i].id === tool));
    tip.textContent = TOOLS.find((t) => t.id === tool)!.tip;
    tip.classList.remove('alert');
    overlay.style.cursor = tool === 'select' ? 'default' : 'crosshair';
  }

  function refreshButtons(): void {
    undoButton.disabled = !undo.length;
    redoButton.disabled = !redo.length;
  }

  function refresh(): void {
    rooms.replaceChildren(...store.maps.map((m, i) => el('option', { value: String(i), textContent: m.name || 'Ohne Namen', selected: i === store.current })));
    if (document.activeElement !== roomName) roomName.value = store.map.name;
    empty.hidden = surfaces().length > 0;
    moods.querySelectorAll('button').forEach((b) => (b.disabled = !surfaces().length));
    list.replaceChildren(...[...surfaces()].reverse().map(surfaceRow));
    if (!surfaces().length) list.append(el('li', { className: 'none', textContent: 'Noch keine' }));
    refreshControls();
    refreshRoles();
    refreshButtons();
    refreshTools();
  }

  function surfaceRow(s: Surface): HTMLLIElement {
    const at = surfaces().indexOf(s);
    const act = (textContent: string, label: string, run: () => void): HTMLButtonElement =>
      el('button', { textContent, title: label, ariaLabel: `${s.name}: ${label}`, onclick: (e) => { e.stopPropagation(); run(); } });
    const up = act('↑', 'nach vorne', () => {
      surfaces().splice(at, 1);
      surfaces().splice(at + 1, 0, s);
      changed();
      refresh();
    });
    up.disabled = at === surfaces().length - 1;
    return el(
      'li',
      { className: s.id === selected ? 'on' : '', onclick: () => select(s.id) },
      act(s.visible ? '●' : '○', s.visible ? 'ausblenden' : 'einblenden', () => { s.visible = !s.visible; changed(); refresh(); }),
      el('span', { className: 'name', textContent: s.name }),
      up,
      act('✕', 'löschen', () => removeSurface(s.id)),
    );
  }

  function refreshControls(): void {
    const s = active();
    effects.querySelectorAll<HTMLElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.effect === s?.effect));
    effects.classList.toggle('disabled', !s);
    if (!s) {
      controls.replaceChildren(el('h2', { textContent: 'Einstellungen' }), el('p', { className: 'none', textContent: 'Wähle eine Fläche aus.' }));
      return;
    }
    const name = el('input', { value: s.name, maxLength: 60, ariaLabel: 'Name der Fläche' });
    name.onchange = () => { s.name = name.value.trim() || s.name; changed(); refresh(); };
    const slider = (label: string, key: 'speed' | 'scale' | 'intensity', min: number, max: number): HTMLLabelElement => {
      const input = el('input', { type: 'range', min: String(min), max: String(max), step: '0.05' });
      input.value = String(s[key]);
      input.oninput = () => { s[key] = Number(input.value); };
      input.onchange = changed;
      return el('label', {}, label, input);
    };
    const swatch = (label: string, key: 'color1' | 'color2'): HTMLLabelElement => {
      const input = el('input', { type: 'color', value: s[key] });
      input.oninput = () => { s[key] = input.value; };
      input.onchange = changed;
      return el('label', {}, label, input);
    };
    controls.replaceChildren(
      el('h2', { textContent: 'Einstellungen' }),
      name,
      el('div', { className: 'swatches' }, swatch('Farbe 1', 'color1'), swatch('Farbe 2', 'color2')),
      slider('Tempo', 'speed', 0, 3),
      slider('Größe', 'scale', 0.3, 3),
      slider('Helligkeit', 'intensity', 0, 1.5),
      el('div', { className: 'row' },
        button('Duplizieren', 'Fläche kopieren (Strg+D)', duplicate),
        button('Look auf alle', 'Animation, Farben und Regler auf alle Flächen übertragen', () => {
          const { effect, color1, color2, speed, scale, intensity } = s;
          const look: Look = { effect, color1, color2, speed, scale, intensity };
          surfaces().forEach((other) => Object.assign(other, look));
          changed();
          refresh();
        }),
      ),
    );
  }

  // ---------- Animationsgalerie ----------
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 176;
  thumbCanvas.height = 99;
  const thumbRenderer = new Renderer(thumbCanvas);
  const thumbs = EFFECTS.map((e) => {
    const preview = el('canvas', { width: 176, height: 99 });
    const surface: Surface = {
      ...lookFor(e.id), id: e.id, name: '', kind: 'quad', role: 'deco', visible: true, seed: 7,
      points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
      scale: 2.2,
    };
    const b = el('button', {
      onclick: () => {
        const s = active();
        if (!s) return say('Zeichne oder wähle zuerst eine Fläche.');
        const { speed, scale, intensity } = s;
        Object.assign(s, lookFor(e.id), { speed, scale, intensity });
        changed();
        refreshControls();
      },
    }, preview, e.name);
    b.dataset.effect = e.id;
    effects.append(b);
    return { surface, ctx: preview.getContext('2d')! };
  });
  let nextThumb = 0;
  function drawThumb(): void {
    const t = thumbs[nextThumb++ % thumbs.length];
    thumbRenderer.draw([t.surface], 16 / 9, clock());
    t.ctx.drawImage(thumbCanvas, 0, 0);
  }

  // ---------- Maus ----------
  const place = (e: PointerEvent): Vec2 => {
    const r = overlay.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const px = (p: Vec2): Vec2 => ({ x: p.x * overlay.clientWidth, y: p.y * overlay.clientHeight });
  const cornerAt = (points: Vec2[], p: Vec2): number => {
    const near = points.map((c, i) => ({ i, d: distance(px(c), px(p)) })).filter((c) => c.d < 14).sort((a, b) => a.d - b.d);
    return near[0]?.i ?? -1;
  };
  const surfaceAt = (p: Vec2): Surface | undefined => {
    const v = { x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT };
    return [...surfaces()].reverse().find((s) => {
      const shape = s.visible && shapeOf(s, aspect);
      return shape && contains(shape.outline, v);
    });
  };
  const rectangle = (a: Vec2, b: Vec2): Vec2[] => {
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  };
  const closeDraft = (): void => {
    if (draft.length >= 3) addSurface('polygon', draft);
  };

  overlay.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    overlay.focus();
    const p = place(e);
    hover = p;
    if (tool === 'polygon') {
      if (draft.length >= 3 && cornerAt([draft[0]], p) === 0) return closeDraft();
      if (cornerAt(draft, p) < 0) draft.push(p);
      if (draft.length === MAX_POINTS) closeDraft();
      return;
    }
    overlay.setPointerCapture(e.pointerId);
    if (tool !== 'select') {
      drag = { kind: 'draw', start: p, end: p };
      return;
    }
    const current = active();
    const index = current ? cornerAt(current.points, p) : -1;
    if (current && index >= 0) {
      corner = index;
      drag = { kind: 'corner', index, start: p, origin: structuredClone(current.points), moved: false };
      return;
    }
    const hit = surfaceAt(p);
    if (hit?.id !== selected) select(hit?.id ?? null);
    corner = null;
    if (hit) drag = { kind: 'move', start: p, origin: structuredClone(hit.points), moved: false };
  });

  overlay.addEventListener('pointermove', (e) => {
    const p = place(e);
    hover = p;
    if (!drag) return;
    if (drag.kind === 'draw') {
      drag.end = p;
      return;
    }
    const s = active();
    if (!s) return;
    // Kleine Zitterer beim Anklicken sollen nichts verschieben.
    if (!drag.moved && distance(px(p), px(drag.start)) < 3) return;
    drag.moved = true;
    const k = e.shiftKey ? 0.2 : 1;
    const dx = (p.x - drag.start.x) * k;
    const dy = (p.y - drag.start.y) * k;
    const { origin } = drag;
    s.points = origin.map((o, i) => (drag?.kind === 'corner' && i !== drag.index ? o : { x: o.x + dx, y: o.y + dy }));
  });

  const endDrag = (): void => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.kind !== 'draw') return changed();
    const size = { x: Math.abs(px(d.end).x - px(d.start).x), y: Math.abs(px(d.end).y - px(d.start).y) };
    if (size.x < 8 || size.y < 8) return say('Halte die Maustaste gedrückt und zieh die Fläche auf.');
    if (tool === 'quad' || tool === 'ellipse') addSurface(tool, rectangle(d.start, d.end));
  };
  overlay.addEventListener('pointerup', endDrag);
  overlay.addEventListener('pointercancel', endDrag);
  overlay.addEventListener('pointerleave', () => { if (!drag) hover = null; });

  // ---------- Tastatur ----------
  addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;
    const key = e.key.toLowerCase();
    const gameKey = GAME_KEYS.includes(e.key);
    if (mode === 'game' && gameKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (!e.repeat) tell({ type: 'key', key: e.key, down: true });
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') { e.preventDefault(); e.shiftKey ? travel(redo, undo) : travel(undo, redo); }
      else if (key === 'y') { e.preventDefault(); travel(redo, undo); }
      else if (key === 'd') { e.preventDefault(); duplicate(); }
      return;
    }
    if (key === 'b') return setBlack(!black);
    if (key === 'escape') return setTool('select');
    if (key === 'enter' && draft.length) return closeDraft();
    const s = active();
    if (!s) return;
    if (key === 'delete' || key === 'backspace') return removeSurface(s.id);
    const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (!step) return;
    e.preventDefault();
    const k = (e.shiftKey ? 10 : 1) / VIRTUAL_HEIGHT;
    s.points = s.points.map((p, i) => (corner === null || corner === i ? { x: p.x + (step[0] * k) / aspect, y: p.y + step[1] * k } : p));
    changed();
  });

  addEventListener('keyup', (e) => { if (mode === 'game') tell({ type: 'key', key: e.key, down: false }); });

  // ---------- Kopfzeile ----------
  rooms.onchange = () => { store.current = Number(rooms.value); switched(); };
  roomName.onchange = () => { store.map.name = roomName.value.trim() || store.map.name; changed(); refresh(); };
  undoButton.onclick = () => travel(undo, redo);
  redoButton.onclick = () => travel(redo, undo);
  guideToggle.onchange = () => { showGuide = guideToggle.checked; };
  function setBlack(on: boolean): void {
    black = on;
    blackout.classList.toggle('on', on);
  }
  blackout.onclick = () => setBlack(!black);
  file.onchange = async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    try {
      store.add(parseMap(JSON.parse(await chosen.text())));
      switched();
    } catch (error) {
      say(error instanceof SyntaxError ? 'Die Datei lässt sich nicht lesen.' : (error as Error).message);
    }
  };

  // ---------- Beamer ----------
  beamer.onclick = async () => {
    if (output && !output.closed) return output.focus();
    let place = 'width=960,height=540';
    let second = false;
    const manager = window as unknown as {
      getScreenDetails?: () => Promise<{ currentScreen: Screen; screens: (Screen & { availLeft: number; availTop: number })[] }>;
    };
    try {
      const details = await manager.getScreenDetails?.();
      const other = details?.screens.find((s) => s !== details.currentScreen);
      if (other) {
        second = true;
        place = `left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
      }
    } catch {
      // Ohne Erlaubnis öffnet sich ein normales Fenster, das man selbst hinüberzieht.
    }
    output = window.open(`${location.href.split('#')[0]}#beamer`, 'project-mapping-beamer', `popup,${place}`);
    if (!output) return say('Der Browser hat das Beamerfenster blockiert. Erlaube Pop-ups und klicke noch einmal.');
    say(second
      ? 'Das Fenster ist auf dem Beamer. Klicke einmal hinein, dann füllt es das ganze Bild.'
      : 'Zieh das neue Fenster auf den Beamer und klicke hinein. Fehlt der Beamer, drücke Windows+P und wähle „Erweitern“.');
  };

  addEventListener('message', (e: MessageEvent<ToEditor>) => {
    if (!sameOrigin(e.origin) || e.data?.type !== 'hello') return;
    // Nach dem Neuladen dieser Seite meldet sich das offene Beamerfenster von selbst wieder.
    if (e.source !== output) {
      if (output && !output.closed) return;
      output = e.source as Window;
    }
    outputSeen = performance.now();
    outputFullscreen = e.data.fullscreen;
    game = mode === 'game' ? e.data.game : null;
    refreshGame();
    const next = e.data.width / e.data.height;
    if (Number.isFinite(next) && next > 0) aspect = next;
  });

  // ---------- Bildschleife ----------
  function layout(): void {
    const w = Math.max(100, main.clientWidth - 32);
    const h = Math.max(100, main.clientHeight - tip.offsetHeight - 40);
    const width = Math.round(Math.min(w, h * aspect));
    const height = Math.round(width / aspect);
    if (stage.clientWidth !== width || stage.clientHeight !== height) {
      stage.style.width = `${width}px`;
      stage.style.height = `${height}px`;
    }
    const ratio = Math.min(devicePixelRatio, 2);
    for (const [c, r] of [[canvas, 1], [overlay, ratio]] as const) {
      if (c.width !== Math.round(width * r) || c.height !== Math.round(height * r)) {
        c.width = Math.round(width * r);
        c.height = Math.round(height * r);
      }
    }
  }

  let level: { key: string; value: Level } | null = null;
  function currentLevel(): Level {
    const key = JSON.stringify([aspect, figure, surfaces().map((s) => [s.points, s.role, s.visible])]);
    if (level?.key !== key) level = { key, value: buildLevel(surfaces(), aspect, figure) };
    return level.value;
  }

  function drawOverlay(): void {
    const ratio = Math.min(devicePixelRatio, 2);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (mode === 'game') {
      ctx.save();
      const k = overlay.height / VIRTUAL_HEIGHT;
      ctx.scale(k, k);
      drawLevel(ctx, currentLevel(), figure, clock());
      ctx.restore();
    }
    surfaces().forEach((s) => { if (s.id !== selected) drawGuide(ctx, s, { active: false, corner: null, ratio }); });
    const s = active();
    if (s) drawGuide(ctx, s, { active: true, corner, ratio });
    const line = drag?.kind === 'draw' ? rectangle(drag.start, drag.end) : draft.length && hover ? [...draft, hover] : draft;
    if (!line.length) return;
    ctx.strokeStyle = '#22e0ff';
    ctx.lineWidth = 2 * ratio;
    ctx.beginPath();
    if (drag?.kind === 'draw' && tool === 'ellipse') {
      const [a, , c] = line;
      ctx.ellipse(((a.x + c.x) / 2) * overlay.width, ((a.y + c.y) / 2) * overlay.height, ((c.x - a.x) / 2) * overlay.width, ((c.y - a.y) / 2) * overlay.height, 0, 0, Math.PI * 2);
    } else {
      line.forEach((p) => ctx.lineTo(p.x * overlay.width, p.y * overlay.height));
      if (drag) ctx.closePath();
    }
    ctx.stroke();
    ctx.fillStyle = '#22e0ff';
    draft.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x * overlay.width, p.y * overlay.height, 5 * ratio, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  let sent = '';
  let sentTo: Window | null = null;
  let sentAt = 0;
  function sendFrame(now: number): void {
    if (!output || output.closed) return;
    // Beim Zeichnen einer neuen Fläche sieht man den Entwurf schon auf der Wand.
    const drawing: Surface[] =
      drag?.kind === 'draw' && (tool === 'quad' || tool === 'ellipse')
        ? [{ ...createSurface(tool, rectangle(drag.start, drag.end), []), ...lookFor('grid'), id: 'draft', seed: 0 }]
        : draft.length >= 2 && hover
          ? [{ ...createSurface('polygon', [...draft, hover], []), ...lookFor('grid'), id: 'draft', seed: 0 }]
          : [];
    const frame: Frame = {
      map: { ...store.map, surfaces: [...surfaces(), ...drawing] },
      black,
      guide: showGuide && selected && !black && (mode === 'show' || drag) ? { surface: selected, corner } : null,
      pointer: showGuide && (mode === 'show' || drag) ? hover : null,
      game: mode === 'game' ? { id: gameId, size: figure } : null,
    };
    const text = JSON.stringify(frame);
    // Einmal je Sekunde auch ohne Änderung, falls das Fenster neu geladen wurde.
    if (text === sent && sentTo === output && now - sentAt < 1000) return;
    output.postMessage({ type: 'frame', frame }, targetOrigin);
    sent = text;
    sentTo = output;
    sentAt = now;
  }

  function showStatus(now: number): void {
    const open = output !== null && !output.closed && now - outputSeen < 4000;
    const text = !open ? 'Beamer aus' : outputFullscreen ? 'Beamer läuft' : 'Beamerfenster offen';
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle('live', open);
    const label = output && !output.closed ? 'Beamer zeigen' : 'Beamer starten';
    if (beamer.textContent !== label) beamer.textContent = label;
  }

  let frames = 0;
  function loop(now: number): void {
    requestAnimationFrame(loop);
    layout();
    renderer.draw(black ? [] : mode === 'game' ? surfaces().map((s) => ({ ...s, intensity: s.intensity * 0.4 })) : surfaces(), aspect, clock());
    drawOverlay();
    sendFrame(now);
    if (mode === 'show' && frames++ % 4 === 0) drawThumb();
    else if (mode === 'game' && (!output || output.closed)) { game = null; refreshGame(); }
    showStatus(now);
  }

  setMode('show');
  requestAnimationFrame(loop);
  setTimeout(() => renderer.warmUp(), 500);
}
