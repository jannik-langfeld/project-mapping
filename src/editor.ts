import { el } from './dom';
import { symbol, type SymbolName } from './icons';
import { icon as gameIcon } from './net/art';
import { ANIMATIONS, effectById, MOODS, type Mood } from './effects';
import { contains, distance, type Vec2 } from './geometry';
import { drawLevel } from './game/draw';
import { ELEMENT_GROUPS, ELEMENT_TYPES, ELEMENTS, settingsOf, type ElementType, type LevelElement, type Placed } from './game/catalog';
import { drawMachine } from './game/gear';
import { buildLevel, levelKey, nearestOn, snap, type Level } from './game/level';
import { canTurn, Machines, type Machine } from './game/machines';
import { GAME_KEYS, type GameId, type GameStatus } from './game/session';
import { drawPanelFrames, MAX_SCALE, MIN_SCALE, PANELS, type PanelId } from './game/hud';
import { rulesOf, defaultRules, type Setting } from './game/rules';
import { DENSITIES, stepsFor, suggestLevel, type Density } from './game/suggest';
import { bendHandles, drawGuide, drawMarks } from './guide';
import { sameOrigin, targetOrigin, type Frame, type ToEditor, type ToOutput } from './link';
import {
  createSurface, emptyMap, fullField, glows, lookFor, MAX_ELEMENTS, MAX_FIELD, MAX_LINE, MAX_POINTS, newId, parseMap, rolesFor, shapeOf, VIRTUAL_HEIGHT,
  type Role, type RoomMap, type Surface, type SurfaceKind,
} from './model';
import { addPoint, bendTo, closedLoop, copyOf, framed, movePoints, onArc, setBend, simplify, snapPoint, viewOf, WHOLE, zoomAt, keepView, type View } from './map/edit';
import { formById, FORMS } from './map/forms';
import { surfaceMenu, type Spot } from './map/menu';
import { drawQr } from './net/qr';
import { clock, dim, Renderer } from './renderer';
import type { ScanStatus } from './scan/session';
import { fit, landmarks, moveMap } from './show/align';
import { mediaOf } from './show/look';
import { fromDataUrl, MAX_EMBED, MediaPool, saveMedia, toDataUrl } from './show/media';
import { lookPanel } from './show/panel';
import { picture, syncProgram, wall, type Play } from './show/program';
import { SoundInput, type Sound, type SoundSource } from './show/sound';
import { timeline } from './show/timeline';
import { Store } from './store';

type Tool = 'select' | SurfaceKind | 'paint' | 'step' | 'field';
type Drag =
  | { kind: 'corner'; index: number; start: Vec2; origin: Vec2[]; moved: boolean }
  | { kind: 'move'; start: Vec2; origin: Map<string, Pick<Surface, 'points' | 'holes'>>; moved: boolean }
  | { kind: 'bend'; edge: number; start: Vec2; moved: boolean }
  | { kind: 'pan'; from: Vec2; view: View }
  | { kind: 'paint' }
  | { kind: 'element'; id: string; start: Vec2; moved: boolean }
  | { kind: 'field'; corners: number[]; start: Vec2; origin: Vec2[]; moved: boolean }
  | { kind: 'panel'; id: PanelId; start: Vec2; origin: Vec2; moved: boolean }
  | { kind: 'mark'; index: number; start: Vec2; origin: Vec2; moved: boolean }
  | { kind: 'draw'; start: Vec2; end: Vec2 };

const TOOLS: { id: Tool; label: string; icon: SymbolName; tip: string; game?: boolean }[] = [
  { id: 'select', label: 'Auswählen', icon: 'select', tip: 'Fläche anklicken, Ecken oder die ganze Fläche ziehen. Umschalt zieht fein, Strg wählt mehrere, Rechtsklick öffnet alles Weitere, Mausrad zoomt.' },
  { id: 'quad', label: 'Viereck', icon: 'quad', tip: 'Viereck aufziehen. Danach schiebst du die vier Ecken einzeln an die richtige Stelle.' },
  { id: 'ellipse', label: 'Kreis', icon: 'ellipse', tip: 'Kreis aufziehen, zum Beispiel für Uhren, Lampen oder Teller.' },
  { id: 'polygon', label: 'Freie Form', icon: 'polygon', tip: 'Punkt für Punkt klicken. Klick auf den ersten Punkt oder Enter schließt die Form, Esc bricht ab.' },
  { id: 'paint', label: 'Malen', icon: 'paint', tip: 'Fahr den Umriss mit gedrückter Maustaste nach. Sobald er sich schließt, wird er zur Fläche. Absetzen geht, Enter schließt gerade, Esc bricht ab.' },
  { id: 'line', label: 'Linie', icon: 'line', tip: 'Linie ziehen, zum Beispiel für ein Regalbrett oder eine Decke. Im Spiel wählst du rechts, was sie bedeutet.' },
  { id: 'step', label: 'Hilfslinie', icon: 'step', game: true, tip: 'Linie ziehen, auf der Figuren stehen können. Eine vorhandene Hilfslinie anklicken und ziehen verschiebt sie.' },
  { id: 'field', label: 'Spielfeld', icon: 'field', game: true, tip: 'Zieh die Kanten oder Ecken des Spielfelds. Die Unterkante ist der Boden. Kleine Punkte fügen eine neue Ecke hinzu, Entf entfernt eine.' },
];

const GAMES: { id: GameId; name: string; text: string; keys: string }[] = [
  { id: 'climb', name: 'Regalklettern', text: 'Wer zuerst genug Sterne holt, gewinnt. Spring anderen auf den Kopf, um sie kurz zu bremsen.', keys: 'Pfeiltasten und Leertaste gehen auch.' },
  { id: 'brawl', name: 'Möbelkrieg', text: 'Wer zuletzt noch Leben hat, gewinnt. Kisten bringen neue Waffen. Allein spielst du gegen den Computer.', keys: 'Ohne Handy: Pfeiltasten, Leertaste springt, X schießt, W zielt hoch.' },
  { id: 'tanks', name: 'Panzerschlacht', text: 'Reihum fahren, zielen, schießen. Volltreffer kosten zwei Leben, nahe Einschläge eins. Achte auf den Wind. Allein spielst du gegen den Computer.', keys: 'Ohne Handy: links und rechts fahren, hoch und runter zielen, X halten und loslassen, Leertaste wechselt das Geschoss.' },
  { id: 'wave', name: 'Welle', text: 'Gemeinsam gegen Maschinen: Beschützt den Reaktor zehn Wellen lang, kauft in der Bauzeit Waffen und Fallen und haltet am Ende den Schwarmkern auf. Geht auch allein.', keys: 'Ohne Handy: Pfeiltasten, Leertaste springt, X schießt und stellt Fallen auf, W zielt hoch. In der Bauzeit kaufen 1 bis 0, Q und E, R heißt bereit.' },
  { id: 'bash', name: 'Abrissparty', text: 'Schubst euch von den Möbeln. Je mehr Schaden, desto weiter fliegt man. Wer in den Abgrund fällt oder durch die Wand kracht, verliert ein Leben. Allein spielst du gegen den Computer.', keys: 'Ohne Handy: Pfeiltasten, Leertaste springt, auch zweimal. X schlägt, X halten wirft den Greifhaken, W schlägt nach oben, Pfeil runter und X stampft.' },
];

const SHAPE_TIP = 'Form aufziehen, mit Umschalt gleich hoch wie breit. Danach schiebst du die vier Ecken an die richtige Stelle.';

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function startEditor(): void {
  const store = new Store();
  let selected: string | null = store.map.surfaces[0]?.id ?? null;
  let corner: number | null = null;
  /** Mit Strg dazugewählte Flächen. */
  let also = new Set<string>();
  let elementId: string | null = null;
  let panelId: PanelId | null = null;
  let density: Density = 'normal';
  let tool: Tool = 'select';
  let draft: Vec2[] = [];
  /** Fertige Form für das Werkzeug `shape`. */
  let formId = FORMS[0].id;
  /** Sichtbarer Ausschnitt der Vorschau. Die Wand zeigt immer das ganze Bild. */
  let view: View = WHOLE;
  let snapping = true;
  /** Wo der Zeiger gerade eingerastet ist. */
  let snapped: Vec2 | null = null;
  /** Kopierte Flächen, auch für andere Räume. */
  let clip: Surface[] = [];
  let drag: Drag | null = null;
  let hover: Vec2 | null = null;
  let black = false;
  /** Der Handy-Scan ist offen. */
  let scanning = false;
  let showGuide = true;
  let play: Play | null = null;
  let sound: Sound | null = null;
  let beats = 0;
  /** Gesetzt, während der Raum nach dem Umstellen des Beamers neu angepasst wird. */
  let align: { from: Vec2[]; to: (Vec2 | null)[]; active: number; base: RoomMap } | null = null;
  let mode: 'show' | 'game' = 'show';
  let figure = 1;
  let gameId: GameId = 'climb';
  let game: GameStatus | null = null;
  let output: Window | null = null;
  let outputSeen = 0;
  let outputFullscreen = false;
  let outputRate = 0;
  let aspect = 16 / 9;
  let shownGame = '';
  let shownQr = '';
  let undo: string[] = [];
  let redo: string[] = [];
  let snapshot = JSON.stringify(store.map);

  const surfaces = (): Surface[] => store.map.surfaces;
  const active = (): Surface | undefined => surfaces().find((s) => s.id === selected);
  const elements = (): LevelElement[] => store.map.elements;
  const activeElement = (): LevelElement | undefined => elements().find((e) => e.id === elementId);
  /** In der Show gibt es keine Hilfslinien. */
  const shown = (): Surface[] => (mode === 'game' ? surfaces() : surfaces().filter(glows));
  const family = (s: Surface): Surface[] => (s.group ? surfaces().filter((o) => o.group === s.group) : [s]);
  /** Alles Gewählte, Gruppen immer ganz. */
  const chosen = (): Surface[] => {
    const ids = new Set(surfaces().filter((s) => s.id === selected || also.has(s.id)).flatMap((s) => family(s).map((f) => f.id)));
    return surfaces().filter((s) => ids.has(s.id));
  };

  // ---------- Aufbau ----------
  const rooms = el('select', { title: 'Raum wechseln' });
  const roomName = el('input', { className: 'room-name', maxLength: 60, ariaLabel: 'Name des Raums' });
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const status = el('span', { className: 'status' });
  const beamerLabel = el('span', { textContent: 'Beamer starten' });
  const beamer = el('button', { className: 'primary' }, symbol('beamer'), beamerLabel);
  const blackout = el('button', { textContent: 'Schwarz', title: 'Beamerbild schwarz schalten (B)' });
  const guideToggle = el('input', { type: 'checkbox', checked: true });
  const undoButton = el('button', { className: 'square', title: 'Rückgängig (Strg+Z)', ariaLabel: 'Rückgängig' }, symbol('undo'));
  const redoButton = el('button', { className: 'square', title: 'Wiederholen (Strg+Y)', ariaLabel: 'Wiederholen' }, symbol('redo'));
  const button = (textContent: string, title: string, onclick: () => void): HTMLButtonElement =>
    el('button', { textContent, title, onclick });

  const modes = el('div', { className: 'modes' }, button('Show', 'Animationen auf Flächen zeigen', () => setMode('show')), button('Spiel', 'Auf deinen Flächen spielen', () => setMode('game')));

  modes.children[0].prepend(symbol('show'));
  modes.children[1].prepend(symbol('game'));

  const header = el(
    'header', {},
    modes,
    el('div', { className: 'room' },
      rooms, roomName,
      button('Neu', 'Neuen, leeren Raum anlegen', () => { store.add(emptyMap(`Raum ${store.maps.length + 1}`)); switched(); }),
      button('Löschen', 'Diesen Raum löschen', removeRoom),
      button('Sichern', 'Raum samt Programm und Bildern als Datei herunterladen', () => void exportRoom()),
      button('Öffnen', 'Gesicherten Raum laden', () => file.click())),
    file,
    el('span', { className: 'gap' }),
    undoButton, redoButton,
    el('label', { className: 'check', title: 'Griffe und Mauszeiger auch auf der Wand zeigen' }, guideToggle, 'Griffe'),
    blackout, status, beamer,
  );

  const toolbar = el('div', { className: 'tools' });
  const toolButtons = TOOLS.map((t) => {
    const b = el('button', { title: t.tip, onclick: () => setTool(t.id) }, symbol(t.icon), t.label);
    if (t.game) b.classList.add('only-game');
    toolbar.append(b);
    return b;
  });
  const shapeButtons = FORMS.map((f) => {
    const b = el('button', { title: f.name, ariaLabel: f.name, onclick: () => { formId = f.id; setTool('shape'); } });
    const path = f.rings(f.amount?.def ?? 0).map((ring) => `M${ring.map((p) => `${(p.x * 20 + 2).toFixed(1)} ${(p.y * 20 + 2).toFixed(1)}`).join('L')}Z`).join('');
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="currentColor" stroke="none" fill-rule="evenodd"/></svg>`;
    return b;
  });
  const shapes = el('div', { className: 'shapes' }, ...shapeButtons);
  const list = el('ul', { className: 'surfaces' });
  const grouping = el('div', { className: 'row grouping' });
  const moods = el('div', { className: 'moods' });
  MOODS.forEach((m) => {
    const b = button(m.name, `Alle Flächen im Stil „${m.name}“ einrichten`, () => applyMood(m));
    const [[a1, a2], [b1, b2]] = m.palettes;
    b.style.setProperty('--tint', `linear-gradient(100deg, ${a1}, ${a2} 40%, ${b1} 70%, ${b2})`);
    moods.append(b);
  });
  moods.append(button('Überrasch mich', 'Bunt gemischt', surprise));

  // ---------- Musik ----------
  const ear = new SoundInput(() => { refreshSound(); say('Die Tonfreigabe wurde beendet.'); });
  const meter = el('div', { className: 'meter' }, ...Array.from({ length: 16 }, () => el('i')));
  const listen = (source: SoundSource) => async (): Promise<void> => {
    if (ear.source === source) ear.stop();
    else {
      try {
        await ear.start(source);
        say('Die Show hört mit. Wie stark eine Fläche reagiert, stellst du rechts bei „Reaktion auf Musik“ ein.');
      } catch (error) {
        say((error as Error).message);
      }
    }
    refreshSound();
  };
  const soundButtons = {
    mic: button('Mikrofon', 'Hört auf die Musik im Raum', () => void listen('mic')()),
    pc: button('Laptop-Ton', 'Hört auf das, was der Laptop abspielt. Im Fenster „Gesamter Bildschirm“ wählen und den Ton einschalten.', () => void listen('pc')()),
  };
  const soundBox = el('div', { className: 'sound' }, el('div', { className: 'row' }, soundButtons.mic, soundButtons.pc), meter);
  function refreshSound(): void {
    soundButtons.mic.classList.toggle('on', ear.source === 'mic');
    soundButtons.pc.classList.toggle('on', ear.source === 'pc');
    meter.hidden = !ear.source;
    if (!ear.source) tell({ type: 'sound', sound: null });
  }
  function hear(): boolean | null {
    sound = ear.read();
    if (!sound) return null;
    tell({ type: 'sound', sound });
    sound.bands.forEach((v, i) => { (meter.children[i] as HTMLElement).style.height = `${8 + v * 92}%`; });
    const beat = sound.beats !== beats;
    beats = sound.beats;
    return beat;
  }

  // ---------- Raum neu anpassen ----------
  const alignBox = el('div', { className: 'align' });
  function refreshAlign(): void {
    const b = button('Raum neu anpassen', 'Zieht alle Flächen auf einmal wieder an ihren Platz', startAlign);
    b.disabled = !surfaces().length;
    alignBox.replaceChildren(...(align
      ? [el('p', { className: 'none', textContent: 'Zieh jede Marke dorthin, wo ihre Ecke jetzt an der Wand ist. Alles andere wandert mit.' }),
        el('div', { className: 'row' }, el('button', { className: 'primary', textContent: 'Passt', onclick: () => endAlign(true) }), button('Abbrechen', 'Alles wieder wie vorher', () => endAlign(false)))]
      : [b]));
  }
  function startAlign(): void {
    const from = landmarks(store.map);
    if (from.length < 4) return say('Dafür braucht der Raum mindestens ein Viereck oder eine freie Form mit etwas Abstand zwischen den Ecken.');
    program.stop();
    setTool('select');
    select(null);
    align = { from, to: from.map(() => null), active: 0, base: structuredClone(store.map) };
    refresh();
    say('Vier Marken: Zieh sie nacheinander auf die echten Ecken an der Wand. Umschalt halten für feine Bewegung, Tab wechselt zur nächsten.');
  }
  function endAlign(keep: boolean): void {
    if (!align) return;
    if (!keep) store.map = align.base;
    align = null;
    changed();
    refresh();
    if (keep) say('Der Raum sitzt. Einzelne Ecken kannst du wie immer nachziehen, Strg+Z holt den alten Stand zurück.');
  }
  function markAt(i: number): Vec2 {
    const a = align!;
    return a.to[i] ?? fit(a.from, a.to, aspect)(a.from[i]);
  }
  function moveMark(i: number, to: Vec2): void {
    if (!align) return;
    align.to[i] = to;
    store.map = moveMap(align.base, fit(align.from, align.to, aspect));
  }
  const marks = (): Frame['marks'] => align && align.from.map((_, i) => ({ ...markAt(i), on: i === align!.active, set: align!.to[i] !== null }));

  const canvas = el('canvas');
  const overlay = el('canvas', { className: 'overlay', tabIndex: 0 });
  const empty = el(
    'div', { className: 'empty' },
    el('strong', { textContent: 'Zieh deine erste Fläche auf' }),
    'Wähle links Viereck, Kreis oder freie Form und zeichne hier, wo an der Wand etwas leuchten soll.',
  );
  const aura = el('canvas', { className: 'aura', width: 48, height: 27 });
  const stage = el('div', { className: 'stage' }, aura, canvas, overlay, empty);
  const tip = el('p', { className: 'tip' });
  const zoomText = button('100 %', 'Ganzes Bild zeigen (0)', () => { view = WHOLE; });
  const zoomFit = button('Auswahl', 'Auswahl groß zeigen (F)', () => zoomTo());
  const snapToggle = el('input', { type: 'checkbox', checked: true, onchange: () => { snapping = snapToggle.checked; } });
  const zoomBar = el('div', { className: 'row zoom' },
    button('−', 'Verkleinern (Minus oder Mausrad)', () => zoomBy(1 / 1.5)), zoomText, button('+', 'Vergrößern (Plus oder Mausrad)', () => zoomBy(1.5)), zoomFit,
    el('label', { title: 'Punkte springen an Ecken und Kanten anderer Flächen. Mit gedrückter Alt-Taste kurz aus.' }, snapToggle, ' Einrasten'));
  const under = el('div', { className: 'under' }, zoomBar, tip);
  const media = new MediaPool();
  const program = timeline({ map: () => store.map, selected: () => selected, select, changed, refresh, say });
  const looks = lookPanel({
    active, chosen, surfaces, changed, refresh, say, duplicate, media,
    usesMedia: (id) => store.maps.some((m) => usedMedia(m).has(id)),
  });
  const main = el('main', {}, stage, under, program.element);
  const qr = el('canvas', { width: 480, height: 480, className: 'qr' });
  const gameChoice = el('div', { className: 'games' }, ...GAMES.map((g) => {
    const b = button(g.name, g.text, () => chooseGame(g.id));
    b.prepend(gameIcon(g.id));
    return b;
  }));
  const step = (n: number, words: string): HTMLElement => el('h2', {}, el('b', { textContent: String(n) }), words);
  const gameText = el('p', { className: 'none' });
  const gameHint = el('p', { className: 'none' });
  const players = el('ul', { className: 'players' });
  const startRound = el('button', { className: 'primary', textContent: 'Runde starten', onclick: () => tell({ type: 'act', act: game?.paused ? 'resume' : game?.phase === 'lobby' ? 'start' : 'pause' }) });
  const endRound = button('Runde beenden', 'Zurück zum Aufwärmen, ohne Sieger', () => tell({ type: 'act', act: 'end' }));
  const figureSize = el('input', { type: 'range', min: '0.5', max: '2', step: '0.05' });
  figureSize.value = '1';
  figureSize.oninput = () => { figure = Number(figureSize.value); };
  const roles = el('div', { className: 'controls' });
  const densitySelect = el('select', { ariaLabel: 'Wie viel im Level los ist' }, ...DENSITIES.map((d) => el('option', { value: d.id, textContent: d.name })));
  densitySelect.value = density;
  densitySelect.onchange = () => { density = densitySelect.value as Density; };
  const autoSteps = el('input', { type: 'checkbox' });
  autoSteps.onchange = () => { store.map.autoSteps = autoSteps.checked; changed(); };
  const lostText = el('p', { className: 'lost', hidden: true });
  const addSteps = button('Stufen ergänzen', 'Legt Hilfslinien an, bis alles erreichbar ist', () => {
    surfaces().push(...stepsFor(store.map, aspect, figure));
    changed();
    refresh();
  });
  const palette = el('div', { className: 'palette' });
  const ruleRows = el('div', { className: 'controls' });
  const popup = el('div', { className: 'popup controls', hidden: true });
  document.body.append(popup);
  popup.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePopup(); } };
  const gamePanel = el(
    'div', { className: 'game-panel controls' },
    gameChoice, gameText,
    el('div', { className: 'controls' },
      step(1, 'Spielfeld eingrenzen'),
      el('div', { className: 'row' },
        button('Grenzen ziehen', 'Kanten und Ecken des Spielfelds verschieben, unten liegt der Boden', () => setTool('field')),
        button('Ganzes Bild', 'Spielfeld wieder so groß wie das Beamerbild machen', () => { store.map.field = fullField(); changed(); })),
    ),
    el('div', { className: 'controls' },
      step(2, 'Level erstellen'),
      el('div', { className: 'row wide' }, el('button', { className: 'primary make', textContent: 'Level erstellen', title: 'Verteilt passende Elemente und Stufen auf deine Flächen. Noch einmal klicken würfelt neu.', onclick: makeLevel }), densitySelect),
      el('label', { className: 'check', title: 'Fügt fehlende Stufen von selbst hinzu, auch wenn du später Flächen verschiebst' }, autoSteps, ' Stufen automatisch ergänzen'),
      lostText, addSteps,
      button('Alles leeren', 'Entfernt alle Elemente, Hilfslinien und Stufen. Deine Flächen, Linien und Anzeigen bleiben.', () => {
        store.map.autoSteps = false;
        store.map.elements = [];
        store.map.surfaces = surfaces().filter(glows);
        elementId = null;
        if (!active()) selected = null;
        changed();
        refresh();
      }),
    ),
    roles,
    el('div', { className: 'controls elements' }, step(3, 'Elemente auf die Flächen ziehen'), palette),
    ruleRows,
    el('div', { className: 'controls' },
      step(5, 'Spielen'), qr, gameHint, players,
      el('label', { title: 'Kleiner für enge Regale, größer für eine leere Wand' }, 'Größe der Figuren', figureSize)),
    el('div', { className: 'launch' }, startRound, endRound),
  );
  const scanQr = el('canvas', { width: 480, height: 480 });
  const scanText = el('p', {});
  const scanBox = el('div', { className: 'scan-box', hidden: true }, el('h2', { textContent: 'Handy-Scan' }), scanQr, scanText, button('Fertig', 'Scan beenden', () => setScanning(false)));
  document.body.append(scanBox);
  document.body.className = 'editor';
  document.body.append(
    header,
    el('aside', { className: 'left' }, el('h2', { textContent: 'Fläche zeichnen' }), toolbar, shapes,
      el('button', { className: 'scan-start', title: 'Der Beamer zeigt Streifen, das Handy filmt sie. Danach tippst du deine Möbel auf dem Foto an.', onclick: () => setScanning(true) }, symbol('scan'), 'Mit dem Handy scannen'), el('h2', { textContent: 'Flächen' }), list, grouping, el('h2', { textContent: 'Beamer steht anders?' }), alignBox, el('div', { className: 'only-show' }, el('h2', { textContent: 'Musik' }), soundBox, el('h2', { textContent: 'Stimmung für alle' }), moods)),
    main,
    el('aside', { className: 'right' }, el('div', { className: 'show-panel' }, looks.controls, el('h2', { textContent: 'Animationen' }), looks.gallery), gamePanel),
  );

  const renderer = new Renderer(canvas, media);
  const ctx = overlay.getContext('2d')!;

  // ---------- Spielemodus ----------
  function tell(message: ToOutput): void {
    if (output && !output.closed) output.postMessage(message, targetOrigin);
  }

  function setScanning(on: boolean): void {
    scanning = on;
    scanBox.hidden = !on;
    if (!on) return;
    showScan(null);
    if (!output || output.closed) beamer.click();
  }

  function showScan(s: ScanStatus | null): void {
    scanQr.hidden = !s?.ready || s.phase !== 'wait';
    if (!scanQr.hidden) drawQr(scanQr.getContext('2d')!, s!.url, 0, 0, 480);
    scanText.textContent = !s ? 'Warte auf das Beamerfenster …'
      : !outputFullscreen ? 'Klicke zuerst einmal ins Beamerfenster, damit es das ganze Bild füllt.'
      : s.phase === 'measure' ? 'Der Beamer zeigt Streifen. Bitte nicht durchs Bild laufen.'
      : s.phase === 'ready' ? 'Das Handy ist verbunden, weiter geht es dort. Neue Flächen erscheinen hier von selbst.'
      : s.ready ? 'Scanne den Code mit dem Handy. Er steht auch auf der Wand.'
      : s.error || 'Verbindung wird aufgebaut …';
  }

  function setMode(next: 'show' | 'game'): void {
    closePopup();
    panelId = null;
    mode = next;
    game = null;
    elementId = null;
    if (mode === 'show') {
      if (TOOLS.find((t) => t.id === tool)?.game) tool = 'select';
      if (active()?.role === 'step') selected = null;
    }
    if (align) endAlign(false);
    if (mode === 'game') program.stop();
    document.body.classList.toggle('playing', mode === 'game');
    [...modes.children].forEach((b, i) => b.classList.toggle('on', (i === 0) === (mode === 'show')));
    refresh();
    refreshGame();
  }

  function refreshRoles(): void {
    const s = active();
    const e = activeElement();
    autoSteps.checked = store.map.autoSteps;
    if (e) {
      const info = ELEMENTS[e.type];
      roles.replaceChildren(
        el('h2', { textContent: info.name }),
        el('p', { className: 'none', textContent: info.text }),
        ...elementSettings(e),
      );
      return;
    }
    if (!s) {
      roles.replaceChildren(el('h2', { textContent: 'Bedeutung im Spiel' }), el('p', { className: 'none', textContent: 'Wähle eine Fläche, eine Linie oder ein Element aus.' }));
      return;
    }
    const choice = el('select', {}, ...rolesFor(s.kind).map((r) => el('option', { value: r.id, textContent: r.name })));
    choice.value = s.role;
    choice.onchange = () => setRole(choice.value as Role);
    const lonely = s.role === 'portal' && surfaces().filter((o) => o.role === 'portal' && o.visible).length < 2;
    roles.replaceChildren(
      el('h2', { textContent: 'Bedeutung im Spiel' }),
      el('label', {}, chosen().length > 1 ? `${chosen().length} Flächen` : s.name, choice),
      ...(lonely ? [el('p', { className: 'none', textContent: 'Portale brauchen ein zweites Portal.' })] : []),
    );
  }

  /** Regler oder Auswahl für einen Zahlenwert, mit Anzeige des aktuellen Werts. */
  function dial(o: Setting, value: number, write: (v: number) => void): HTMLLabelElement {
    if (o.names) {
      const choice = el('select', {}, ...o.names.map((n, i) => el('option', { value: String(i), textContent: n })));
      choice.value = String(value);
      choice.onchange = () => { write(Number(choice.value)); changed(); };
      return el('label', { className: 'dial' }, el('span', { textContent: o.label }), choice);
    }
    const show = (v: number): string => `${String(Math.round(v * 100) / 100).replace('.', ',')}${o.unit ? ` ${o.unit}` : ''}`;
    const out = el('output', { textContent: show(value) });
    const input = el('input', { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step) });
    input.value = String(value);
    input.oninput = () => { write(Number(input.value)); out.textContent = show(Number(input.value)); };
    input.onchange = changed;
    return el('label', { className: 'dial' }, el('span', { textContent: o.label }), out, input);
  }
  const tint = (label: string, value: string, write: (v: string) => void): HTMLLabelElement => {
    const input = el('input', { type: 'color', value });
    input.oninput = () => write(input.value);
    input.onchange = changed;
    return el('label', { className: 'dial' }, el('span', { textContent: label }), input);
  };

  function refreshRules(): void {
    const { rules } = store.map;
    ruleRows.replaceChildren(
      step(4, 'Spieleinstellungen'),
      ...rulesOf(gameId).map((o) => dial(o, rules[o.key], (v) => { rules[o.key] = v; })),
      button('Standardwerte', 'Alle Spieleinstellungen zurücksetzen', () => { store.map.rules = defaultRules(); changed(); refreshRules(); }),
    );
  }

  /** Einstellungen eines Elements, rechts und im Menü des Rechtsklicks gleich. */
  function elementSettings(e: LevelElement): HTMLElement[] {
    const redo = (): void => { changed(); refresh(); };
    return [
      ...settingsOf(e.type).map((o) => dial(o, e.set?.[o.key] ?? o.def, (v) => {
        e.set = { ...e.set, [o.key]: v };
        if (v === o.def) delete e.set[o.key];
      })),
      tint('Farbe', e.color ?? ELEMENTS[e.type].color, (v) => { e.color = v; }),
      el('div', { className: 'row' },
        ...(canTurn(e.type) ? [button('Umdrehen', 'Richtung wechseln', () => { e.flip = !e.flip; redo(); })] : []),
        button('Standardwerte', 'Einstellungen dieses Elements zurücksetzen', () => { delete e.set; delete e.color; redo(); reopen(); }),
        button('Für alle gleichen', `Überträgt die Werte auf jedes Element „${ELEMENTS[e.type].name}“`, () => {
          for (const o of elements()) if (o.type === e.type) { o.set = { ...e.set }; if (e.color) o.color = e.color; else delete o.color; }
          redo();
        }),
        button('Duplizieren', 'Element kopieren (Strg+D)', () => { closePopup(); duplicate(); }),
        button('Löschen', 'Element entfernen (Entf)', () => { closePopup(); removeElement(e.id); })),
    ];
  }

  let openAt: { x: number; y: number } | null = null;
  let openSpot: Spot | null = null;
  function closePopup(): void {
    popup.hidden = true;
    openAt = null;
  }
  const reopen = (): void => {
    if (!openAt) return;
    const { scrollTop } = popup;
    openPopup(openAt);
    popup.scrollTop = scrollTop;
  };
  /** Ändert Umrisse. Bekommt ein Möbel andere Kanten, suchen sich seine Elemente am alten Platz eine neue. */
  function reshape(work: () => void): void {
    const count = (s: Surface): number => shapeOf(s, aspect)?.outline.length ?? 0;
    const before = new Map(surfaces().map((s) => [s.id, count(s)]));
    const spots = elements().flatMap((e) => (e.host ? [{ e, at: placed(e.id)! }] : []));
    work();
    const now = new Map(surfaces().map((s) => [s.id, count(s)]));
    for (const { e, at } of spots) {
      const id = e.host!.surface;
      if (before.has(id) && before.get(id) !== now.get(id)) { delete e.host; Object.assign(e, snap(e.type, at, store.map, aspect)); }
    }
  }
  function choose(ids: string[]): void {
    select(ids[0] ?? null);
    also = new Set(ids.slice(1));
    refresh();
  }
  /** Menü zum Gewählten: Element, Anzeige oder Fläche. */
  function openPopup(at: { x: number; y: number }, spot: Spot | null = null): void {
    openSpot = spot;
    const e = activeElement();
    const s = active();
    const title = (words: string): HTMLElement => el('h2', { textContent: words });
    let parts: HTMLElement[] = [];
    if (e) parts = [title(ELEMENTS[e.type].name), ...elementSettings(e)];
    else if (panelId) {
      const id = panelId;
      const spot = store.map.panels[id];
      parts = [
        title(PANELS.find((o) => o.id === id)!.name),
        dial({ key: 'scale', label: 'Größe', min: MIN_SCALE, max: MAX_SCALE, step: 0.05, def: 1, unit: '×' }, spot.scale, (v) => { spot.scale = v; }),
        button('Ausblenden', 'Holst du aus der Auswahl rechts zurück', () => { spot.hidden = true; panelId = null; closePopup(); changed(); }),
      ];
    } else if (s) {
      const roleSelect = el('select', {}, ...rolesFor(s.kind).map((r) => el('option', { value: r.id, textContent: r.name })));
      roleSelect.value = s.role;
      roleSelect.onchange = () => { setRole(roleSelect.value as Role); };
      const items = surfaceMenu({
        chosen, active, surfaces, dial, tint, reshape, choose, say, duplicate,
        setSurfaces: (next) => { store.map.surfaces = next; },
        aspect: () => aspect,
        saved: () => { changed(); refresh(); },
        done: () => { changed(); refresh(); reopen(); },
        page: showPopup,
        back: reopen,
        close: closePopup,
        zoomTo, copy: copyChosen, remove: removeChosen, group,
      }, openSpot);
      parts = [
        items[0],
        ...(mode === 'game' ? [el('label', { className: 'dial' }, el('span', { textContent: 'Bedeutung' }), roleSelect)] : []),
        ...items.slice(1),
        ...(glows(s) ? [
          el('h3', { textContent: 'Licht' }),
          tint('Farbe 1', s.color1, (v) => { chosen().forEach((o) => { o.color1 = v; }); }),
          tint('Farbe 2', s.color2, (v) => { chosen().forEach((o) => { o.color2 = v; }); }),
          dial({ key: 'intensity', label: 'Helligkeit', min: 0, max: 1.5, step: 0.05, def: 1 }, s.intensity, (v) => { chosen().forEach((o) => { o.intensity = v; }); }),
        ] : []),
      ];
    }
    if (!parts.length) return closePopup();
    openAt = at;
    showPopup(parts);
  }
  function showPopup(parts: HTMLElement[]): void {
    if (!openAt) return;
    const at = openAt;
    popup.replaceChildren(...parts);
    popup.hidden = false;
    popup.scrollTop = 0;
    // Neben dem Zeiger, damit das Element sichtbar bleibt, und immer ganz im Bild.
    const beside = at.x + 32 + popup.offsetWidth < innerWidth ? at.x + 32 : at.x - 32 - popup.offsetWidth;
    popup.style.left = `${Math.max(8, beside)}px`;
    popup.style.top = `${Math.max(8, Math.min(at.y + 8, innerHeight - popup.offsetHeight - 8))}px`;
  }
  addEventListener('pointerdown', (e) => { if (!popup.contains(e.target as Node)) closePopup(); }, { capture: true });

  function setRole(role: Role): void {
    for (const o of chosen()) if (rolesFor(o.kind).some((r) => r.id === role)) o.role = role;
    changed();
    refresh();
  }

  function removeChosen(): void {
    const gone = new Set(chosen().map((o) => o.id));
    store.map.surfaces = surfaces().filter((o) => !gone.has(o.id));
    select(null);
    changed();
  }

  /** Macht aus den selbst ergänzten Stufen echte Hilfslinien, damit man sie anfassen kann. Der Haken bleibt, Fehlendes kommt also weiter dazu. */
  function fixSteps(): void {
    if (store.map.autoSteps) surfaces().push(...stepsFor(store.map, aspect, figure));
  }

  function refreshGrouping(): void {
    const some = chosen();
    const same = some.length > 1 && some.every((s) => s.group && s.group === some[0].group);
    grouping.replaceChildren(
      ...(some.length > 1 && !same ? [button('Gruppieren', 'Zählt zusammen als ein Möbelstück (Strg+G)', () => group(true))] : []),
      ...(some.some((s) => s.group) ? [button('Gruppe lösen', 'Wieder einzelne Flächen', () => group(false))] : []),
    );
    grouping.hidden = !grouping.children.length;
  }

  function group(join: boolean): void {
    const some = chosen();
    if (join && some.length < 2) return;
    const id = newId();
    const lead = active();
    for (const s of some) {
      if (join) {
        s.group = id;
        if (lead && rolesFor(s.kind).some((r) => r.id === lead.role)) s.role = lead.role;
      } else delete s.group;
    }
    also.clear();
    changed();
    refresh();
  }

  function removeElement(id: string): void {
    store.map.elements = elements().filter((e) => e.id !== id);
    if (elementId === id) elementId = null;
    changed();
    refresh();
  }

  function makeLevel(): void {
    store.map = suggestLevel(store.map, aspect, figure, density);
    elementId = null;
    changed();
    refresh();
    say(surfaces().some(glows)
      ? 'Fertig. Zieh Elemente und Hilfslinien, wohin du willst. Noch einmal klicken würfelt neu, Strg+Z holt das vorige Level zurück.'
      : 'Fertig, aber noch ohne Möbel. Zeichne links deine Regale und Schränke ein und klicke noch einmal.');
  }

  function chooseGame(id: GameId): void {
    if (id === gameId) return;
    gameId = id;
    shownGame = '';
    level = null;
    refreshGame();
    refreshRules();
  }

  function refreshGame(): void {
    const open = output !== null && !output.closed;
    const key = JSON.stringify([open, game]);
    if (key === shownGame) return;
    shownGame = key;
    const chosen = GAMES.find((g) => g.id === gameId)!;
    document.body.classList.toggle('no-elements', gameId === 'tanks');
    [...gameChoice.children].forEach((b, i) => b.classList.toggle('on', GAMES[i] === chosen));
    gameText.textContent = chosen.text;
    qr.hidden = !game?.ready;
    // Diese Stelle läuft bei jeder neuen Laufzeit eines Handys, der Code ändert sich dabei nicht.
    if (game?.ready && shownQr !== game.url) drawQr(qr.getContext('2d')!, (shownQr = game.url), 0, 0, qr.width);
    gameHint.textContent = !open ? 'Klicke auf „Beamer starten“, dann erscheint hier der QR-Code.'
      : !game?.ready ? game?.error || 'Verbindung wird aufgebaut …'
      : `Mit dem Handy scannen. Alle müssen im selben WLAN sein. ${chosen.keys}`;
    players.replaceChildren(...(game?.players ?? []).map((p) => {
      const dot = el('span', { className: 'dot' });
      dot.style.background = p.color;
      return el('li', {}, dot, el('span', { className: 'name', textContent: p.name }), p.local ? p.local : p.rtt ? `${Math.round(p.rtt / 2)} ms` : '…');
    }));
    startRound.disabled = !game?.players.length || game.phase === 'won';
    startRound.textContent = game?.paused ? 'Weiter' : !game || game.phase === 'lobby' ? 'Runde starten' : 'Pause';
    endRound.hidden = !game || game.phase === 'lobby';
  }

  // ---------- Zustand ----------
  function changed(): void {
    // Während des Anpassens zählt erst das Ergebnis als ein Schritt.
    if (align) return;
    syncProgram(store.map);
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
    if (align) return endAlign(false);
    const state = from.pop();
    if (!state) return;
    to.push(snapshot);
    snapshot = state;
    store.map = JSON.parse(state);
    if (!active()) selected = null;
    also.clear();
    if (!activeElement()) elementId = null;
    corner = null;
    persist();
    refresh();
  }

  function switched(): void {
    align = null;
    program.stop();
    undo = [];
    redo = [];
    snapshot = JSON.stringify(store.map);
    selected = shown()[0]?.id ?? null;
    also.clear();
    elementId = null;
    corner = null;
    draft = [];
    view = WHOLE;
    persist();
    refresh();
  }

  function removeRoom(): void {
    if (surfaces().length && !confirm(`„${store.map.name}“ mit ${surfaces().length} Flächen endgültig löschen?`)) return;
    store.remove();
    switched();
  }

  function usedMedia(map: RoomMap): Set<string> {
    return new Set([...map.surfaces, ...(map.program?.scenes.flatMap((o) => Object.values(o.parts)) ?? [])].flatMap(mediaOf));
  }

  async function exportRoom(): Promise<void> {
    const files = [...usedMedia(store.map)].flatMap((id) => media.get(id) ?? []);
    const small = files.reduce((sum, f) => sum + f.blob.size, 0) <= MAX_EMBED;
    const packed = small ? await Promise.all(files.map(async ({ id, name, blob }) => ({ id, name, data: await toDataUrl(blob) }))) : [];
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...store.map, ...(packed.length ? { media: packed } : {}) })], { type: 'application/json' }));
    el('a', { href: url, download: `${store.map.name.replace(/[\\/:*?"<>|]/g, '-') || 'Raum'}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (!small) say('Der Raum ist gesichert, aber ohne Bilder und Videos, weil sie zusammen zu groß sind. In diesem Browser bleiben sie erhalten.');
  }

  /** Holt mitgesicherte Bilder und Videos aus einer Raumdatei. */
  function importMedia(raw: unknown): void {
    const list = (raw as { media?: unknown } | null)?.media;
    for (const m of Array.isArray(list) ? (list as Partial<Record<'id' | 'name' | 'data', unknown>>[]) : []) {
      const blob = fromDataUrl(m?.data);
      if (!blob || typeof m.id !== 'string' || !/^[a-z0-9]{1,20}$/.test(m.id) || media.get(m.id)) continue;
      const item = { id: m.id, name: String(m.name ?? 'Bild').slice(0, 60), blob };
      media.add(item);
      void saveMedia(item).catch(() => say('Ein Bild konnte nicht im Browser gespeichert werden.'));
    }
  }

  function select(id: string | null): void {
    selected = id;
    also.clear();
    elementId = null;
    corner = null;
    refresh();
  }

  /** Nimmt eine Fläche zur Auswahl dazu oder wieder heraus. */
  function toggle(id: string): void {
    elementId = null;
    corner = null;
    if (!selected) selected = id;
    else if (id === selected) {
      selected = [...also][0] ?? null;
      if (selected) also.delete(selected);
    } else if (!also.delete(id)) also.add(id);
    refresh();
  }

  function setTool(next: Tool): void {
    tool = next;
    corner = null;
    panelId = null;
    draft = [];
    refreshTools();
  }

  function addSurface(kind: SurfaceKind, points: Vec2[], step = false): void {
    const s = createSurface(kind, points, surfaces(), step ? 'Hilfslinie' : kind === 'shape' ? formById(formId)?.name : undefined);
    if (kind === 'shape') s.form = formId;
    if (step) s.role = 'step';
    also.clear();
    elementId = null;
    surfaces().push(s);
    selected = s.id;
    corner = null;
    setTool('select');
    changed();
    refresh();
  }

  function removeSurface(id: string): void {
    store.map.surfaces = surfaces().filter((s) => s.id !== id);
    also.delete(id);
    if (selected === id) selected = null;
    corner = null;
    changed();
    refresh();
  }

  function duplicate(): void {
    const e = activeElement();
    if (e) {
      if (elements().length >= MAX_ELEMENTS) return say(`Mehr als ${MAX_ELEMENTS} Elemente gehen nicht.`);
      const at = placed(e.id)!;
      const copy = { ...e, id: newId(), ...snap(e.type, { x: at.x + 90, y: at.y }, store.map, aspect) };
      elements().push(copy);
      elementId = copy.id;
      changed();
      return refresh();
    }
    paste(chosen(), 0.03);
  }

  /** Legt Kopien an und wählt sie aus. */
  function paste(from: Surface[], shift: number): void {
    if (!from.length) return;
    const names = new Set(surfaces().map((s) => s.name));
    const groups = new Map<string, string>();
    const made = from.map((s) => {
      const base = s.name.replace(/ Kopie( \d+)?$/, '').slice(0, 45);
      let name = `${base} Kopie`;
      for (let n = 2; names.has(name); n++) name = `${base} Kopie ${n}`;
      names.add(name);
      const copy = copyOf(s, name);
      // Eine ganz kopierte Gruppe bleibt unter sich eine Gruppe.
      if (s.group && from.length > 1) {
        if (!groups.has(s.group)) groups.set(s.group, newId());
        copy.group = groups.get(s.group);
      }
      return Object.assign(copy, movePoints(copy, (p) => ({ x: p.x + shift, y: p.y + shift * 1.33 })));
    });
    surfaces().push(...made);
    choose(made.map((s) => s.id));
    changed();
  }
  function copyChosen(): void {
    clip = structuredClone(chosen());
    if (clip.length) say(`${clip.length === 1 ? 'Kopiert' : `${clip.length} Flächen kopiert`}. Strg+V fügt ein, auch in einem anderen Raum.`);
  }

  /** Beim Durchwürfeln bleiben eigene Bilder und Texte liegen, andere Ebenen passen nicht mehr dazu. */
  function keepOwn(s: Surface): void {
    s.layers = s.layers?.filter((l) => effectById(l.effect).source);
    if (!s.layers?.length) delete s.layers;
  }

  function applyMood(mood: Mood): void {
    const shift = Math.floor(Math.random() * mood.effects.length);
    surfaces().forEach((s, i) => {
      if (effectById(s.effect).source) return;
      const [color1, color2] = mood.palettes[(i + shift) % mood.palettes.length];
      Object.assign(s, lookFor(mood.effects[(i + shift) % mood.effects.length]), { color1, color2 });
      keepOwn(s);
    });
    changed();
    refresh();
  }

  function surprise(): void {
    const palettes = MOODS.flatMap((m) => m.palettes);
    surfaces().forEach((s) => {
      if (effectById(s.effect).source) return;
      const [color1, color2] = pick(palettes);
      Object.assign(s, lookFor(pick(ANIMATIONS).id), { color1, color2, scale: 0.7 + Math.random(), speed: 0.6 + Math.random() });
      keepOwn(s);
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
    shapeButtons.forEach((b, i) => b.classList.toggle('on', tool === 'shape' && FORMS[i].id === formId));
    tip.textContent = TOOLS.find((t) => t.id === tool)?.tip ?? SHAPE_TIP;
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
    list.replaceChildren(...[...shown()].reverse().map(surfaceRow));
    if (!shown().length) list.append(el('li', { className: 'none', textContent: 'Noch keine' }));
    looks.refresh();
    program.refresh();
    refreshAlign();
    refreshRoles();
    refreshRules();
    refreshGrouping();
    refreshButtons();
    refreshTools();
  }

  function surfaceRow(s: Surface): HTMLLIElement {
    const at = surfaces().indexOf(s);
    const act = (name: SymbolName, label: string, run: () => void): HTMLButtonElement =>
      el('button', { title: label, ariaLabel: `${s.name}: ${label}`, onclick: (e) => { e.stopPropagation(); run(); } }, symbol(name));
    const tint = el('i', { className: 'tint' });
    if (glows(s)) tint.style.background = `linear-gradient(${s.color1}, ${s.color2})`;
    const up = act('up', 'nach vorne', () => {
      surfaces().splice(at, 1);
      surfaces().splice(at + 1, 0, s);
      changed();
      refresh();
    });
    up.disabled = at === surfaces().length - 1;
    return el(
      'li',
      {
        className: chosen().includes(s) ? 'on' : '', title: 'Rechtsklick öffnet alle Einstellungen',
        onclick: (e) => (e.ctrlKey || e.metaKey ? toggle(s.id) : select(s.id)),
        oncontextmenu: (e) => {
          e.preventDefault();
          if (align) return;
          if (!chosen().includes(s)) select(s.id);
          elementId = null;
          panelId = null;
          openPopup({ x: e.clientX, y: e.clientY });
        },
      },
      tint,
      act(s.visible ? 'eye' : 'hidden', s.visible ? 'ausblenden' : 'einblenden', () => { s.visible = !s.visible; changed(); refresh(); }),
      el('span', { className: 'name', textContent: s.group ? `⛓ ${s.name}` : s.name }),
      up,
      act('close', 'löschen', () => removeSurface(s.id)),
    );
  }

  // ---------- Elemente zum Ziehen ----------
  /** Ruhendes Element für Vorschau und Auswahl. */
  const still = (e: Placed): Machine => ({
    ...e, home: { x: e.x, y: e.y }, age: 0, wait: 0, hp: 1, gone: 0, aim: Math.atan2(e.n.y, e.n.x) + (e.type === 'turret' ? 0.7 : 0),
    reach: e.type === 'heal' ? 1 : 0, on: !['geyser', 'fan'].includes(e.type), dir: e.flip ? -1 : 1, board: null, power: 'jet', flash: 0,
  });
  const icon = (type: ElementType): HTMLCanvasElement => {
    const c = el('canvas', { width: 128, height: 104 });
    const g = c.getContext('2d')!;
    const wide = ['conveyor', 'shock'].includes(type) ? 0.52 : ['gravity', 'hole'].includes(type) ? 0.27 : ['lift', 'crumble', 'heli', 'fan'].includes(type) ? 0.85 : 1.15;
    const low = ELEMENTS[type].mount === 'floor' || ELEMENTS[type].mount === 'edge';
    g.translate(64, low && type !== 'saw' ? 90 : type === 'spider' ? 28 : 54);
    drawMachine(g, still({ id: '', type, x: 0, y: 0, n: { x: 0, y: -1 }, flip: false, color: ELEMENTS[type].color, set: Object.fromEntries(settingsOf(type).map((o) => [o.key, o.def])) }), wide, 0.4);
    return c;
  };
  for (const { id, name } of ELEMENT_GROUPS) {
    const items = ELEMENT_TYPES.filter((t) => ELEMENTS[t].group === id).map((type) => {
      const b = el('button', { title: ELEMENTS[type].text }, icon(type), ELEMENTS[type].name);
      b.dataset.type = type;
      b.onpointerdown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        carry = { type, from: { x: e.clientX, y: e.clientY }, id: null };
      };
      // Mit der Tastatur landet das Element in der Mitte.
      b.onclick = (e) => { if (e.detail === 0) dropElement(type, { x: 0.5, y: 0.5 }); };
      return b;
    });
    palette.append(el('h3', { textContent: name }), el('div', { className: 'items' }, ...items));
  }
  const panelIcons: Record<PanelId, string> = { qr: '▦', score: '♥', turn: '⇶', message: '③' };
  palette.append(el('h3', { textContent: 'Anzeigen' }), el('div', { className: 'items' }, ...PANELS.map(({ id, name }) => {
    const b = el('button', { title: 'Auf die Wand ziehen, auch außerhalb des Spielfelds' }, el('span', { className: 'icon', textContent: panelIcons[id] }), name);
    b.dataset.panel = id;
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      select(null);
      setTool('select');
      panelId = id;
      store.map.panels[id].hidden = false;
      carryPanel = id;
    };
    return b;
  })));
  let carryPanel: PanelId | null = null;
  addEventListener('pointermove', (e) => {
    if (!carryPanel) return;
    const p = place(e);
    if (onStage(e)) Object.assign(store.map.panels[carryPanel], p);
  });
  const endPanel = (): void => { if (carryPanel) { carryPanel = null; changed(); } };
  addEventListener('pointerup', endPanel);
  addEventListener('pointercancel', endPanel);
  let carry: { type: ElementType; from: Vec2; id: string | null } | null = null;

  function dropElement(type: ElementType, p: Vec2): string | null {
    if (elements().length >= MAX_ELEMENTS) {
      say(`Mehr als ${MAX_ELEMENTS} Elemente gehen nicht.`);
      return null;
    }
    const flip = canTurn(type) && p.x > 0.5;
    const e: LevelElement = { id: newId(), type, ...snap(type, virtual(p), store.map, aspect), ...(flip ? { flip } : {}) };
    elements().push(e);
    elementId = e.id;
    selected = null;
    also.clear();
    if (tool !== 'select') setTool('select');
    if (!carry) changed();
    refresh();
    return e.id;
  }

  addEventListener('pointermove', (e) => {
    if (!carry) return;
    const p = place(e);
    const over = onStage(e);
    if (over && !carry.id) carry.id = dropElement(carry.type, p);
    if (over && carry.id) moveElement(carry.id, p);
    else if (!over && carry.id) {
      store.map.elements = elements().filter((o) => o.id !== carry!.id);
      carry.id = null;
    }
    document.body.style.cursor = over ? 'grabbing' : 'copy';
  });
  const endCarry = (e: PointerEvent): void => {
    if (!carry) return;
    const { type, from, id } = carry;
    carry = null;
    document.body.style.cursor = '';
    // Nur angetippt: in die Mitte legen, von dort lässt es sich schieben.
    if (!id && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) dropElement(type, { x: 0.5, y: 0.5 });
    changed();
    refresh();
  };
  addEventListener('pointerup', endCarry);
  addEventListener('pointercancel', endCarry);

  const virtual = (p: Vec2): Vec2 => ({ x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT });
  const placed = (id: string): Placed | undefined => currentLevel().elements.find((e) => e.id === id);
  function moveElement(id: string, p: Vec2): void {
    const e = elements().find((o) => o.id === id);
    if (!e) return;
    delete e.host;
    Object.assign(e, snap(e.type, virtual(p), store.map, aspect));
  }
  const elementAt = (p: Vec2): string | null => {
    if (mode !== 'game' || gameId === 'tanks') return null;
    const v = virtual(p);
    const reach = Math.max(36 * figure, 16 * perPixel());
    return [...currentLevel().elements].reverse().find((e) => {
      const up = ELEMENTS[e.type].mount === 'free' ? 0 : 24 * figure;
      return Math.hypot(e.x + e.n.x * up - v.x, e.y + e.n.y * up - v.y) < reach;
    })?.id ?? null;
  };

  // ---------- Maus ----------
  const place = (e: MouseEvent): Vec2 => {
    const r = overlay.getBoundingClientRect();
    return { x: view.x + (e.clientX - r.left) / r.width / view.k, y: view.y + (e.clientY - r.top) / r.height / view.k };
  };
  const onStage = (e: MouseEvent): boolean => {
    const r = overlay.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  /** Virtuelle Pixel je Bildschirmpixel; mit Zoom entsprechend weniger. */
  const perPixel = (): number => VIRTUAL_HEIGHT / overlay.clientHeight / view.k;
  function zoomBy(factor: number, at: Vec2 = { x: view.x + 0.5 / view.k, y: view.y + 0.5 / view.k }): void {
    view = zoomAt(view, at, factor);
  }
  function zoomTo(): void {
    const some = chosen();
    view = some.length ? viewOf(some.flatMap((s) => shapeOf(s, aspect)?.outline ?? []).map(share)) : WHOLE;
  }
  const share = (v: Vec2): Vec2 => ({ x: v.x / (VIRTUAL_HEIGHT * aspect), y: v.y / VIRTUAL_HEIGHT });
  /** Zieht einen Punkt an andere Flächen, wenn Einrasten an ist. Umschalt (fein) und Alt schalten es kurz ab. */
  function stick(p: Vec2, e: PointerEvent, moving: Surface[] = []): Vec2 {
    snapped = null;
    if (!snapping || e.altKey || e.shiftKey) return p;
    const found = snapPoint(p, shown().filter((s) => s.visible && !moving.includes(s)), aspect, 9 * perPixel());
    snapped = found.at;
    return found.p;
  }
  /** Kante der Fläche unter dem Zeiger, auch wenn sie rund ist. */
  function edgeAt(s: Surface, p: Vec2, reach = 10): number {
    let best = -1;
    s.points.forEach((_, i) => {
      if (s.kind === 'line' && i === s.points.length - 1) return;
      const [a, b] = [px(s.points[i]), px(s.points[(i + 1) % s.points.length])];
      const n = s.bends?.[i] ? 16 : 1;
      for (let k = 0; k < n; k++) {
        const d = distance(nearestOn(onArc(a, b, s.bends?.[i] ?? 0, k / n), onArc(a, b, s.bends?.[i] ?? 0, (k + 1) / n), px(p)), px(p));
        if (d < reach) [best, reach] = [i, d];
      }
    });
    return best;
  }
  const px = (p: Vec2): Vec2 => ({ x: p.x * overlay.clientWidth * view.k, y: p.y * overlay.clientHeight * view.k });
  const cornerAt = (points: Vec2[], p: Vec2): number => {
    const near = points.map((c, i) => ({ i, d: distance(px(c), px(p)) })).filter((c) => c.d < 14).sort((a, b) => a.d - b.d);
    return near[0]?.i ?? -1;
  };
  const surfaceAt = (p: Vec2): Surface | undefined => {
    const v = { x: p.x * VIRTUAL_HEIGHT * aspect, y: p.y * VIRTUAL_HEIGHT };
    return [...shown()].reverse().find((s) => {
      if (!s.visible) return false;
      // Linien sind dünn, deshalb zählt auch knapp daneben.
      if (s.kind === 'line') return edgeAt(s, p, 9) >= 0;
      const shape = shapeOf(s, aspect);
      return shape && contains(shape.outline, v);
    });
  };
  /** Umschalt beim Aufziehen: gleich hoch wie breit. */
  const squared = (a: Vec2, b: Vec2): Vec2 => {
    const size = Math.max(Math.abs(b.x - a.x) * aspect, Math.abs(b.y - a.y));
    return { x: a.x + (Math.sign(b.x - a.x) * size) / aspect, y: a.y + Math.sign(b.y - a.y) * size };
  };
  const rectangle = (a: Vec2, b: Vec2): Vec2[] => {
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  };
  /** Mitten der Kanten; dort lässt sich eine neue Ecke herausziehen. */
  const middles = (points: Vec2[]): Vec2[] => points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  });
  const grabField = (p: Vec2): void => {
    const { field } = store.map;
    let corners: number[] = [];
    const at = cornerAt(field, p);
    const mid = at < 0 && field.length < MAX_FIELD ? cornerAt(middles(field), p) : -1;
    if (at >= 0) corners = [at];
    else if (mid >= 0) {
      field.splice(mid + 1, 0, middles(field)[mid]);
      corners = [mid + 1];
    } else {
      const edge = field.findIndex((a, i) => distance(nearestOn(px(a), px(field[(i + 1) % field.length]), px(p)), px(p)) < 12);
      if (edge >= 0) corners = [edge, (edge + 1) % field.length];
    }
    corner = corners.length === 1 ? corners[0] : null;
    if (corners.length) drag = { kind: 'field', corners, start: p, origin: structuredClone(field), moved: false };
  };
  /** Hilfslinie unter dem Zeiger, mit etwas Spielraum. Von selbst ergänzte Stufen werden dabei zu Hilfslinien. */
  const stepAt = (p: Vec2): string | null => {
    if (mode !== 'game') return null;
    const v = virtual(p);
    const reach = 13 * perPixel();
    if (store.map.autoSteps && currentLevel().platforms.some((f) => f.made && distance(nearestOn(f.a, f.b, v), v) < reach)) fixSteps();
    return [...surfaces()].reverse().find((s) => s.role === 'step' && s.visible
      && s.points.some((a, i) => i > 0 && distance(nearestOn(virtual(s.points[i - 1]), virtual(a), v), v) < reach))?.id ?? null;
  };
  const panelAt = (p: Vec2): PanelId | null => PANELS.filter((o) => {
    const spot = store.map.panels[o.id];
    const v = virtual({ x: p.x - spot.x, y: p.y - spot.y });
    return !spot.hidden && (o.id !== 'turn' || gameId === 'tanks' || gameId === 'wave' || gameId === 'bash') && Math.abs(v.x) < (o.w / 2) * spot.scale && Math.abs(v.y) < (o.h / 2) * spot.scale;
  })
    // Liegen welche übereinander, gewinnt die kleinste.
    .sort((a, b) => a.w * a.h * store.map.panels[a.id].scale ** 2 - b.w * b.h * store.map.panels[b.id].scale ** 2)[0]?.id ?? null;
  overlay.addEventListener('wheel', (e) => {
    const at = mode === 'game' && panelId && panelAt(place(e)) === panelId ? panelId : null;
    e.preventDefault();
    if (!at) {
      // Touchpads melden das Aufziehen mit zwei Fingern als kleines Rad mit Strg.
      const lines = e.deltaMode === 1 ? 33 : 1;
      return zoomBy(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * lines)) * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? 0.01 : 0.002)), place(e));
    }
    const spot = store.map.panels[at];
    spot.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, spot.scale * (e.deltaY < 0 ? 1.06 : 1 / 1.06)));
    changed();
  }, { passive: false });
  const closeDraft = (): void => {
    if (draft.length < 3) return;
    addSurface('polygon', tool === 'paint' ? painted(draft) : draft);
  };

  /** Gemalter Umriss mit so wenigen Punkten, dass man ihn noch bearbeiten kann. */
  const painted = (points: Vec2[]): Vec2[] => simplify(points.map(virtual), Math.max(0.4, 0.8 * perPixel())).map(share);
  /** Hängt einen Punkt an den Strich. Schließt er sich damit, ist die Fläche fertig. */
  function paint(p: Vec2): boolean {
    const last = draft[draft.length - 1];
    if (last && distance(px(last), px(p)) < 3) return false;
    draft.push(p);
    const loop = closedLoop(draft.map(virtual), 9 * perPixel(), (18 * perPixel()) ** 2);
    if (!loop) return false;
    addSurface('polygon', painted(loop.map(share)));
    say('Fertig. Ecken ziehst du einzeln, Rechtsklick bietet Glätten, Begradigen und mehr.');
    return true;
  }
  const startPan = (e: PointerEvent): void => {
    overlay.setPointerCapture(e.pointerId);
    drag = { kind: 'pan', from: { x: e.clientX, y: e.clientY }, view };
  };

  overlay.addEventListener('pointerdown', (e) => {
    if (e.button === 1) {
      e.preventDefault();
      if (!drag) startPan(e);
      return;
    }
    if (e.button !== 0 || drag) return;
    e.preventDefault();
    overlay.focus();
    const p = place(e);
    hover = p;
    if (align) {
      const near = align.from.map((_, i) => ({ i, d: distance(px(markAt(i)), px(p)) })).sort((a, b) => a.d - b.d)[0];
      if (near.d > 40) return view.k > 1 ? startPan(e) : undefined;
      align.active = near.i;
      const at = markAt(near.i);
      overlay.setPointerCapture(e.pointerId);
      drag = { kind: 'mark', index: near.i, start: p, origin: at, moved: false };
      return;
    }
    if (tool === 'polygon') {
      if (draft.length >= 3 && cornerAt([draft[0]], p) === 0) return closeDraft();
      if (cornerAt(draft, p) < 0) draft.push(stick(p, e));
      if (draft.length === MAX_POINTS) closeDraft();
      return;
    }
    overlay.setPointerCapture(e.pointerId);
    if (tool === 'paint') {
      if (!paint(p)) drag = { kind: 'paint' };
      return;
    }
    if (tool === 'field') return grabField(p);
    if (tool === 'step') {
      const near = stepAt(p);
      if (near) {
        setTool('select');
        select(near);
        const line = active()!;
        drag = { kind: 'move', start: p, origin: new Map([[line.id, structuredClone({ points: line.points })]]), moved: false };
        return;
      }
    }
    if (tool !== 'select') {
      const at = tool === 'step' ? p : stick(p, e);
      drag = { kind: 'draw', start: at, end: at };
      return;
    }
    const current = active();
    const index = current ? cornerAt(current.points, p) : -1;
    if (current && index >= 0) {
      corner = index;
      drag = { kind: 'corner', index, start: p, origin: structuredClone(current.points), moved: false };
      return;
    }
    const handle = current && bendHandles(current, overlay.clientWidth * view.k, overlay.clientHeight * view.k, 44).find((o) => distance(px(o.p), px(p)) < 9);
    if (handle) {
      corner = null;
      drag = { kind: 'bend', edge: handle.edge, start: p, moved: false };
      return;
    }
    const element = elementAt(p);
    if (element) {
      select(null);
      elementId = element;
      refresh();
      drag = { kind: 'element', id: element, start: p, moved: false };
      return;
    }
    // Die gewählte Anzeige bleibt greifbar, auch wenn etwas darunter liegt.
    const front = panelId && panelAt(p) === panelId ? panelId : null;
    const step = front ? null : stepAt(p);
    const hit = front ? undefined : (step && surfaces().find((s) => s.id === step)) || surfaceAt(p);
    const panel = front ?? (hit || mode !== 'game' ? null : panelAt(p));
    if (panel) {
      select(null);
      panelId = panel;
      drag = { kind: 'panel', id: panel, start: p, origin: { ...store.map.panels[panel] }, moved: false };
      return;
    }
    panelId = null;
    if (hit && (e.ctrlKey || e.metaKey)) return toggle(hit.id);
    if (!hit || !chosen().includes(hit)) select(hit?.id ?? null);
    else if (hit.id !== selected) {
      // Innerhalb der Auswahl nur wechseln, wessen Ecken man sieht.
      if (selected) also.add(selected);
      also.delete(hit.id);
      selected = hit.id;
      refresh();
    }
    corner = null;
    if (hit) drag = { kind: 'move', start: p, origin: new Map(chosen().map((s) => [s.id, structuredClone({ points: s.points, holes: s.holes })])), moved: false };
    else if (view.k > 1) startPan(e);
  });

  overlay.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (align || drag) return;
    if (draft.length >= 3) return closeDraft();
    const p = place(e);
    if (tool !== 'select') setTool('select');
    const element = elementAt(p);
    const hit = element ? null : stepAt(p) ?? surfaceAt(p)?.id ?? null;
    const panel = element || hit || mode !== 'game' ? null : panelAt(p);
    if (!hit || !chosen().some((s) => s.id === hit)) select(hit);
    elementId = element;
    panelId = panel;
    refresh();
    const s = active();
    const at = s ? cornerAt(s.points, p) : -1;
    if (at >= 0) corner = at;
    if (!element && !hit && !panel) return openEmpty({ x: e.clientX, y: e.clientY }, p);
    openPopup({ x: e.clientX, y: e.clientY }, s && !framed(s) || s?.kind === 'quad' ? { corner: at, edge: edgeAt(s, p), at: p } : null);
  });
  /** Menü auf leerer Stelle. */
  function openEmpty(at: { x: number; y: number }, p: Vec2): void {
    openAt = at;
    const away = (run: () => void) => (): void => { closePopup(); run(); };
    const start = (label: string, id: Tool): HTMLButtonElement => button(label, TOOLS.find((t) => t.id === id)!.tip, away(() => setTool(id)));
    showPopup([
      el('h2', { textContent: 'Hier ist noch nichts' }),
      el('div', { className: 'row' }, start('Viereck', 'quad'), start('Freie Form', 'polygon'), start('Malen', 'paint')),
      el('div', { className: 'row' },
        ...(clip.length ? [button('Einfügen', 'Kopierte Flächen hier einfügen (Strg+V)', away(() => { paste(clip, 0); centerAt(p); }))] : []),
        ...(shown().length ? [button('Alles auswählen', 'Alle Flächen auf einmal bearbeiten (Strg+A)', away(() => choose(shown().map((s) => s.id))))] : []),
        button('Hier vergrößern', 'Ausschnitt um diese Stelle zeigen', away(() => zoomBy(Math.max(1.5, 4 / view.k), p))),
        ...(view.k > 1 ? [button('Ganzes Bild', 'Zoom zurücksetzen (0)', away(() => { view = WHOLE; }))] : [])),
    ]);
  }
  /** Schiebt die Auswahl mit ihrer Mitte an diese Stelle. */
  function centerAt(p: Vec2): void {
    const all = chosen().flatMap((s) => s.points);
    const mid = (k: 'x' | 'y'): number => (Math.min(...all.map((o) => o[k])) + Math.max(...all.map((o) => o[k]))) / 2;
    const [dx, dy] = [p.x - mid('x'), p.y - mid('y')];
    for (const s of chosen()) Object.assign(s, movePoints(s, (o) => ({ x: o.x + dx, y: o.y + dy })));
    changed();
    refresh();
  }

  overlay.addEventListener('pointermove', (e) => {
    const p = place(e);
    hover = p;
    if (!drag) {
      // Schon vor dem Klick zeigen, wohin der nächste Punkt springt.
      snapped = null;
      if (tool !== 'select' && tool !== 'paint' && tool !== 'step' && tool !== 'field') hover = stick(p, e);
      return;
    }
    if (drag.kind === 'pan') {
      const { from, view: old } = drag;
      view = keepView({ ...old, x: old.x - (e.clientX - from.x) / overlay.clientWidth / old.k, y: old.y - (e.clientY - from.y) / overlay.clientHeight / old.k });
      return;
    }
    if (drag.kind === 'paint') {
      // Bei schnellen Strichen liefert der Browser mehrere Zwischenpunkte auf einmal.
      for (const step of e.getCoalescedEvents?.() ?? []) if (paint(place(step))) { drag = null; return; }
      if (paint(p)) drag = null;
      return;
    }
    if (drag.kind === 'draw') {
      drag.end = tool === 'step' ? p : tool !== 'line' && e.shiftKey ? squared(drag.start, p) : stick(p, e);
      return;
    }
    // Kleine Zitterer beim Anklicken sollen nichts verschieben.
    if (!drag.moved && distance(px(p), px(drag.start)) < 3) return;
    drag.moved = true;
    const k = e.shiftKey ? 0.2 : 1;
    const dx = (p.x - drag.start.x) * k;
    const dy = (p.y - drag.start.y) * k;
    if (drag.kind === 'element') return moveElement(drag.id, p);
    const shift = (o: Vec2): Vec2 => ({ x: o.x + dx, y: o.y + dy });
    if (drag.kind === 'mark') return moveMark(drag.index, shift(drag.origin));
    if (drag.kind === 'move') {
      const { origin } = drag;
      const moving = surfaces().filter((s) => origin.has(s.id));
      // Die Ecke mit dem kürzesten Weg rastet ein und nimmt den Rest mit.
      let pull = { x: 0, y: 0, d: Infinity };
      let mark: Vec2 | null = null;
      if (!moving.every((s) => s.role === 'step')) {
        for (const o of [...origin.values()].flatMap((f) => f.points).slice(0, 200).map(shift)) {
          const to = stick(o, e, moving);
          if (snapped && distance(px(to), px(o)) < pull.d) [pull, mark] = [{ x: to.x - o.x, y: to.y - o.y, d: distance(px(to), px(o)) }, to];
        }
        snapped = mark;
      }
      for (const s of moving) Object.assign(s, movePoints(origin.get(s.id)!, (o) => { const at = shift(o); return { x: at.x + pull.x, y: at.y + pull.y }; }));
      return;
    }
    if (drag.kind === 'bend') {
      const s = active();
      if (s) setBend(s, drag.edge, bendTo(virtual(s.points[drag.edge]), virtual(s.points[(drag.edge + 1) % s.points.length]), virtual(p)));
      return;
    }
    if (drag.kind === 'panel') {
      const at = shift(drag.origin);
      Object.assign(store.map.panels[drag.id], { x: Math.min(1, Math.max(0, at.x)), y: Math.min(1, Math.max(0, at.y)) });
      return;
    }
    if (drag.kind === 'field') {
      const { corners } = drag;
      const keep = (v: number): number => Math.min(1, Math.max(0, v));
      store.map.field = drag.origin.map((o, i) => (corners.includes(i) ? { x: keep(o.x + dx), y: keep(o.y + dy) } : o));
      return;
    }
    const { origin, index } = drag;
    const s = active();
    if (s) s.points = origin.map((o, i) => (i === index ? stick(shift(o), e, [s]) : o));
  });

  const endDrag = (): void => {
    const d = drag;
    drag = null;
    snapped = null;
    if (!d || d.kind === 'pan') return;
    if (d.kind === 'paint') return draft.length > 2 ? say('Noch offen. Mal am Ende weiter bis zum Anfang, oder drück Enter zum Schließen.') : undefined;
    if (d.kind === 'mark') {
      // Auch nur angeklickt heißt: Diese Ecke stimmt schon.
      if (!d.moved) moveMark(d.index, d.origin);
      const open = align?.to.findIndex((t) => !t) ?? -1;
      if (align && open >= 0) align.active = open;
      return;
    }
    if (d.kind !== 'draw') {
      changed();
      return d.kind === 'element' ? refreshRoles() : undefined;
    }
    if (tool === 'line' || tool === 'step') {
      if (distance(px(d.end), px(d.start)) < 12) return say('Halte die Maustaste gedrückt und zieh die Linie.');
      const again = tool === 'step';
      addSurface('line', d.start.x <= d.end.x ? [d.start, d.end] : [d.end, d.start], again);
      // Hilfslinien setzt man meist mehrere hintereinander.
      if (again) setTool('step');
      return;
    }
    const size = { x: Math.abs(px(d.end).x - px(d.start).x), y: Math.abs(px(d.end).y - px(d.start).y) };
    if (size.x < 8 || size.y < 8) return say('Halte die Maustaste gedrückt und zieh die Fläche auf.');
    if (tool === 'quad' || tool === 'ellipse' || tool === 'shape') addSurface(tool, rectangle(d.start, d.end));
  };
  overlay.addEventListener('pointerup', endDrag);
  overlay.addEventListener('pointercancel', endDrag);
  // Doppelklick auf eine Kante macht daraus einen Knick, so folgen Linien und freie Formen jedem Umriss.
  overlay.addEventListener('dblclick', (e) => {
    const s = active();
    if (tool !== 'select' || !s || (s.kind !== 'line' && s.kind !== 'polygon') || s.points.length >= (s.kind === 'line' ? MAX_LINE : MAX_POINTS)) return;
    const p = place(e);
    if (cornerAt(s.points, p) >= 0) return;
    const at = edgeAt(s, p);
    if (at < 0) return;
    reshape(() => addPoint(s, at, p));
    corner = at + 1;
    changed();
  });
  overlay.addEventListener('pointerleave', () => { if (!drag) { hover = null; snapped = null; } });

  /** Nimmt den letzten Punkt oder das letzte Stück Strich zurück. */
  function shorten(): void {
    draft = tool === 'paint' ? draft.slice(0, -12) : draft.slice(0, -1);
  }

  // ---------- Tastatur ----------
  addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
    const key = e.key.toLowerCase();
    if (align && !e.ctrlKey && !e.metaKey) {
      const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
      if (by) {
        const k = (e.shiftKey ? 10 : 1) / VIRTUAL_HEIGHT;
        const at = markAt(align.active);
        moveMark(align.active, { x: at.x + (by[0] * k) / aspect, y: at.y + by[1] * k });
      } else if (key === 'tab') align.active = (align.active + (e.shiftKey ? 3 : 1)) % 4;
      else if (key === 'enter') endAlign(true);
      else if (key === 'escape') endAlign(false);
      if (by || key === 'tab' || key === 'enter') e.preventDefault();
      if (key !== 'b') return;
    }
    const gameKey = GAME_KEYS.includes(e.key);
    if (mode === 'game' && gameKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (!e.repeat) tell({ type: 'key', key: e.key, down: true });
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z' && draft.length) { e.preventDefault(); shorten(); }
      else if (key === 'z') { e.preventDefault(); e.shiftKey ? travel(redo, undo) : travel(undo, redo); }
      else if (key === 'y') { e.preventDefault(); travel(redo, undo); }
      else if (key === 'd') { e.preventDefault(); duplicate(); }
      else if (key === 'c') { if (chosen().length && !getSelection()?.toString()) { e.preventDefault(); copyChosen(); } }
      else if (key === 'v') { if (clip.length) { e.preventDefault(); paste(clip, clip.some((c) => surfaces().some((s) => s.id === c.id)) ? 0.03 : 0); } }
      else if (key === 'a') { e.preventDefault(); choose(shown().map((s) => s.id)); }
      else if (key === 'g') { e.preventDefault(); group(true); }
      return;
    }
    if (key === 'b') return setBlack(!black);
    if (key === 'f') return zoomTo();
    if (key === '0') { view = WHOLE; return; }
    if (key === '+' || key === '-') return zoomBy(key === '+' ? 1.5 : 1 / 1.5, hover ?? undefined);
    if (key === 'p' && mode === 'show') return program.toggle();
    if (key === 'escape') {
      closePopup();
      return setTool('select');
    }
    if (key === 'enter' && draft.length) return closeDraft();
    const erase = key === 'delete' || key === 'backspace';
    if (erase && draft.length) return shorten();
    if (erase && tool === 'field') {
      if (corner === null || store.map.field.length <= 3) return;
      store.map.field.splice(corner, 1);
      corner = null;
      return changed();
    }
    if (erase && elementId) return removeElement(elementId);
    if (erase && panelId) {
      store.map.panels[panelId].hidden = true;
      panelId = null;
      return changed();
    }
    const s = active();
    if (!s) return;
    if (erase) return removeChosen();
    const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (!step) return;
    e.preventDefault();
    const k = (e.shiftKey ? 10 : 1) / VIRTUAL_HEIGHT;
    const nudge = (p: Vec2): Vec2 => ({ x: p.x + (step[0] * k) / aspect, y: p.y + step[1] * k });
    if (corner !== null) s.points = s.points.map((p, i) => (corner === i ? nudge(p) : p));
    else chosen().forEach((o) => { Object.assign(o, movePoints(o, nudge)); });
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
      const raw: unknown = JSON.parse(await chosen.text());
      store.add(parseMap(raw));
      importMedia(raw);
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
    if (!sameOrigin(e.origin)) return;
    if (e.data?.type === 'scanned' && e.source === output && scanning) return addSurface('quad', e.data.points);
    if (e.data?.type === 'need' && e.source === output) {
      const found = media.get(e.data.id);
      if (found) tell({ type: 'media', file: found });
      return;
    }
    if (e.data?.type === 'choose' && e.source === output && mode === 'game') return chooseGame(e.data.game);
    if (e.data?.type !== 'hello') return;
    // Nach dem Neuladen dieser Seite meldet sich das offene Beamerfenster von selbst wieder.
    if (e.source !== output) {
      if (output && !output.closed) return;
      output = e.source as Window;
    }
    outputSeen = performance.now();
    outputFullscreen = e.data.fullscreen;
    outputRate = e.data.rate;
    game = mode === 'game' ? e.data.game : null;
    refreshGame();
    if (scanning) showScan(e.data.scan);
    const next = e.data.width / e.data.height;
    if (Number.isFinite(next) && next > 0) aspect = next;
  });

  // ---------- Bildschleife ----------
  function layout(): void {
    const w = Math.max(100, main.clientWidth - 32);
    const h = Math.max(100, main.clientHeight - under.offsetHeight - (program.element.offsetHeight ? program.element.offsetHeight + 10 : 0) - 40);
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

  let level: { key: string; value: Level; size: number; preview: Machines<never> } | null = null;
  function currentLevel(): Level {
    const key = levelKey(store.map, aspect, figure);
    if (level?.key !== key) {
      const value = buildLevel(store.map, aspect, figure);
      const idle = (): boolean => false;
      const preview = new Machines<never>({ level: value, size: figure, players: () => [], random: () => 0.4, harm: idle, heal: idle, arm: idle, shield: idle, blast: idle, spark: idle });
      level = { key, value, size: figure, preview };
      const { platforms, elements: far, sealed } = value.lost;
      const count = platforms.length + (gameId === 'tanks' ? 0 : far.size);
      lostText.hidden = !count;
      lostText.textContent = count === 1 ? 'Eine Stelle ist für Figuren nicht erreichbar, sie pulsiert rot.' : `${count} Stellen sind für Figuren nicht erreichbar, sie pulsieren rot.`;
      if (sealed) lostText.textContent += ' Dorthin führt keine Lücke, durch die eine Figur passt. Mach die Figuren kleiner, die Lücke breiter oder setz zwei Portale.';
      addSteps.hidden = !count || store.map.autoSteps;
    }
    return level.value;
  }

  function drawOverlay(): void {
    const ratio = Math.min(devicePixelRatio, 2);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.save();
    ctx.translate(-view.x * overlay.width * view.k, -view.y * overlay.height * view.k);
    drawScene(ratio, { width: overlay.width * view.k, height: overlay.height * view.k });
    ctx.restore();
    if (view.k > 1) drawMap(ratio);
  }

  /** Kleine Übersicht unten links: wo im Bild der vergrößerte Ausschnitt liegt. */
  function drawMap(ratio: number): void {
    const w = 120 * ratio;
    const h = w / aspect;
    const [x, y] = [10 * ratio, overlay.height - h - 10 * ratio];
    ctx.fillStyle = 'rgba(16,19,26,.85)';
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = ratio;
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.strokeRect(x, y, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (const s of shown()) {
      ctx.beginPath();
      for (const p of shapeOf(s, aspect)?.outline ?? []) ctx.lineTo(x + (p.x * h) / VIRTUAL_HEIGHT, y + (p.y * h) / VIRTUAL_HEIGHT);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#22e0ff';
    ctx.lineWidth = 2 * ratio;
    ctx.strokeRect(x + view.x * w, y + view.y * h, w / view.k, h / view.k);
  }

  function drawScene(ratio: number, size: { width: number; height: number }): void {
    if (mode === 'game') {
      ctx.save();
      const k = size.height / VIRTUAL_HEIGHT;
      ctx.scale(k, k);
      const now = currentLevel();
      drawLevel(ctx, now, figure, clock(), true);
      if (gameId !== 'tanks') {
        level!.preview.update(1 / 60, true);
        for (const m of level!.preview.list) drawMachine(ctx, m, figure, clock());
        const e = now.elements.find((o) => o.id === elementId);
        if (e) {
          ctx.beginPath();
          ctx.arc(e.x + e.n.x * 24 * figure, e.y + e.n.y * 24 * figure, 52 * figure, 0, Math.PI * 2);
          ctx.setLineDash([14, 10]);
          ctx.strokeStyle = '#22e0ff';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }
    if (align) return drawMarks(ctx, marks()!, ratio, size);
    // Beim Abspielen soll die Vorschau aussehen wie die Wand.
    if (play && play.paused === null) return;
    const some = new Set(chosen());
    shown().forEach((s) => { if (s.id !== selected) drawGuide(ctx, s, { active: false, with: some.has(s), corner: null, ratio, size }); });
    const s = active();
    if (s && tool !== 'field') drawGuide(ctx, s, { active: true, corner, ratio, size, bends: tool === 'select', fine: view.k >= 3 });
    if (tool === 'field') drawField(ratio, size);
    if (mode === 'game' && tool === 'select') {
      ctx.save();
      ctx.scale(size.height / VIRTUAL_HEIGHT, size.height / VIRTUAL_HEIGHT);
      drawPanelFrames(ctx, store.map.panels, VIRTUAL_HEIGHT * aspect, VIRTUAL_HEIGHT, panelId, gameId === 'tanks' || gameId === 'wave' || gameId === 'bash');
      ctx.restore();
    }
    ctx.strokeStyle = '#22e0ff';
    ctx.fillStyle = '#22e0ff';
    ctx.lineWidth = 2 * ratio;
    if (snapped) {
      ctx.beginPath();
      ctx.arc(snapped.x * size.width, snapped.y * size.height, 11 * ratio, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd23c';
      ctx.stroke();
      ctx.strokeStyle = '#22e0ff';
    }
    const trace = (rings: Vec2[][], closed: boolean, unit: Vec2): void => {
      ctx.beginPath();
      for (const ring of rings) {
        ring.forEach((p, i) => (i ? ctx.lineTo(p.x * unit.x, p.y * unit.y) : ctx.moveTo(p.x * unit.x, p.y * unit.y)));
        if (closed) ctx.closePath();
      }
      ctx.stroke();
    };
    const whole = { x: size.width, y: size.height };
    if (drag?.kind === 'draw') {
      const shape = tool === 'line' || tool === 'step' ? null : shapeOf(sketch(drag.start, drag.end), aspect);
      if (shape) trace([shape.outline, ...shape.holes], true, { x: size.height / VIRTUAL_HEIGHT, y: size.height / VIRTUAL_HEIGHT });
      else trace([[drag.start, drag.end]], false, whole);
    }
    if (!draft.length) return;
    trace([hover && tool === 'polygon' ? [...draft, hover] : draft], false, whole);
    // Beim Malen zählt nur der Anfang, dort schließt sich die Fläche.
    (tool === 'paint' ? draft.slice(0, 1) : draft).forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x * size.width, p.y * size.height, (tool === 'paint' ? 7 : 5) * ratio, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  /** Fläche, die gerade aufgezogen wird. */
  const sketch = (a: Vec2, b: Vec2): Surface => ({
    ...createSurface(tool === 'ellipse' || tool === 'shape' ? tool : 'quad', rectangle(a, b), []), ...lookFor('grid'), role: 'deco', id: 'draft', seed: 0,
    ...(tool === 'shape' ? { form: formId } : {}),
  });

  function drawField(ratio: number, size: { width: number; height: number }): void {
    const { field } = store.map;
    const at = (p: Vec2): [number, number] => [p.x * size.width, p.y * size.height];
    ctx.beginPath();
    ctx.rect(0, 0, size.width, size.height);
    field.forEach((p, i) => (i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))));
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fill('evenodd');
    ctx.beginPath();
    field.forEach((p) => ctx.lineTo(...at(p)));
    ctx.closePath();
    ctx.strokeStyle = '#ffd23c';
    ctx.lineWidth = 3 * ratio;
    ctx.stroke();
    const dots = (points: Vec2[], r: number, fill: string): void => points.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(...at(p), (i === corner && r > 5 ? r + 3 : r) * ratio, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5 * ratio;
      ctx.stroke();
    });
    dots(middles(field), 4, '#a88a2a');
    dots(field, 8, '#ffd23c');
  }

  let sent = '';
  let sentTo: Window | null = null;
  let sentAt = 0;
  function sendFrame(now: number): void {
    if (!output || output.closed) return;
    // Beim Zeichnen einer neuen Fläche sieht man den Entwurf schon auf der Wand.
    const drawing: Surface[] =
      drag?.kind === 'draw' && (tool === 'quad' || tool === 'ellipse' || tool === 'shape')
        ? [sketch(drag.start, drag.end)]
        : drag?.kind === 'draw'
          ? [{ ...createSurface('line', [drag.start, drag.end], []), ...lookFor('grid'), role: 'deco', id: 'draft', seed: 0 }]
        : draft.length >= 2 && hover
          ? [{ ...createSurface('polygon', tool === 'paint' ? painted(draft) : [...draft, hover], []), ...lookFor('grid'), role: 'deco', id: 'draft', seed: 0 }]
          : [];
    const frame: Frame = {
      map: { ...store.map, surfaces: [...surfaces(), ...drawing] },
      black,
      guide: !scanning && !play && showGuide && selected && !black && (mode === 'show' || drag) ? { surface: selected, corner, fine: view.k > 1 } : null,
      pointer: showGuide && !play && !align && (mode === 'show' || drag || view.k > 1) ? hover : null,
      game: mode === 'game' ? { id: gameId, size: figure } : null,
      panels: mode === 'game' && panelId ? { active: panelId } : null,
      scan: scanning,
      play,
      marks: marks(),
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
    const text = !open ? 'Beamer aus' : `${outputFullscreen ? 'Beamer läuft' : 'Beamerfenster offen'}${mode === 'game' && outputRate ? ` · ${outputRate} Bilder/s` : ''}`;
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle('live', open);
    const label = output && !output.closed ? 'Beamer zeigen' : 'Beamer starten';
    if (beamerLabel.textContent !== label) beamerLabel.textContent = label;
  }

  let drawn = 0;
  let touched = 0;
  for (const type of ['pointerdown', 'pointermove', 'wheel']) addEventListener(type, () => { touched = performance.now(); }, { passive: true });
  const halo = aura.getContext('2d')!;
  let shone = 0;
  /** Das Bild der Show strahlt über den Rand der Bühne. Winzig gerechnet, nur achtmal je Sekunde und nie im Spiel. */
  function shine(now: number): void {
    if (now - shone < 120) return;
    shone = now;
    halo.globalAlpha = 0.3;
    halo.filter = 'none';
    halo.fillStyle = '#000';
    halo.fillRect(0, 0, 48, 27);
    halo.filter = 'blur(3px) brightness(5) saturate(1.4)';
    halo.drawImage(canvas, 8, 4.5, 32, 18);
  }
  function loop(now: number): void {
    requestAnimationFrame(loop);
    // Beide Fenster teilen sich Prozessor und Grafik. Solange hier niemand etwas tut, gehört die Leistung dem Spiel an der Wand.
    if (mode === 'game' && !scanning && output && !output.closed && now - touched > 1000 && now - drawn < 95) return;
    drawn = now;
    layout();
    const beat = hear();
    play = program.tick(beat);
    const lit = black ? [] : surfaces().filter(glows);
    renderer.view = view;
    const zoomed = `${Math.round(view.k * 100)} %`;
    if (zoomText.textContent !== zoomed) zoomText.textContent = zoomed;
    if (play && store.map.program && !black) renderer.show(picture(lit, store.map.program, play, wall()), aspect, clock(), sound);
    else renderer.draw(mode === 'game' ? dim(lit, 0.4) : lit, aspect, clock(), sound);
    drawOverlay();
    sendFrame(now);
    if (mode === 'show') { looks.tick(sound); shine(now); }
    else if (mode === 'game' && (!output || output.closed)) { game = null; refreshGame(); }
    showStatus(now);
  }

  setMode('show');
  requestAnimationFrame(loop);
  refreshSound();
}
