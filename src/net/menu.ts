import { el } from '../dom';
import { PLAYER_STYLES } from '../game/arena';
import { SKINS, type SkinId } from '../game/skins';
import { backdrop, icon, paintSoldier, soldier, type IconName } from './art';
import { createHall, staggered } from './hall';
import { GAME_IDS, GAME_NAMES, NAME_LENGTH, type Board, type ControllerId, type PhoneAction, type ToPhone } from './protocol';

type State = Extract<ToPhone, { t: 'you' }>;
export interface MenuActions {
  act(action: PhoneAction): void;
  /** Menü geht auf: Alle Finger loslassen, sonst läuft die Figur weiter. */
  opened(): void;
  controller(): ControllerId;
  useController(id: ControllerId): void;
  rename(): void;
}
export interface Menu {
  node: HTMLElement;
  toggle(): void;
  close(): void;
  update(m: State): void;
  stats(board: Board): void;
}

const CONTROLLERS: { id: ControllerId; name: string; text: string }[] = [
  { id: 1, name: 'Klassisch', text: 'Links ein Joystick, rechts Knöpfe zum Schießen und Springen.' },
  { id: 2, name: 'Zwei Joysticks', text: 'Links laufen und hoch zum Springen. Rechts zielen, weit außen schießt.' },
  { id: 3, name: 'Kippen', text: 'Handy nach links und rechts kippen läuft. Linker Daumen springt, rechter zielt und schießt.' },
];

const styleOf = (m: State | null): number => Math.max(0, PLAYER_STYLES.findIndex((s) => s.color === m?.color));

/** Menü am Handy: Runde steuern, Statistik, Spiel und Steuerung wechseln. */
export function createMenu(actions: MenuActions): Menu {
  const title = el('strong');
  const back = el('button', { className: 'plain', textContent: '‹ Zurück', onclick: () => show('main') });
  const body = el('div', { className: 'body' });
  const figure = el('canvas', { className: 'soldier' });
  const who = el('b');
  const now = el('span', { className: 'now' });
  const close = (): void => { node.hidden = true; };
  const node = el('div', { className: 'sheet', hidden: true }, backdrop(),
    el('div', { className: 'head' }, back, title, el('button', { className: 'plain close', textContent: 'Schließen', onclick: close })),
    el('div', { className: 'hero' }, figure, el('div', {}, who, now), el('button', { className: 'plain', textContent: 'Figur wechseln', onclick: () => show('skins') })),
    body);

  let state: State | null = null;
  let view: 'main' | 'controllers' | 'games' | 'stats' | 'skins' = 'main';
  let shown = '';
  let painted = '';
  /** Statistik ist angekommen; sonst fragt eine neue Verbindung noch einmal nach. */
  let loaded = false;

  const item = (symbol: IconName, text: string, run: () => void, className = '', disabled = false): HTMLButtonElement =>
    el('button', { onclick: run, className: `tile ${className}`, disabled }, icon(symbol), el('span', { textContent: text }));
  const main = (): HTMLElement => {
    const phase = state?.phase ?? 'lobby';
    const send = (t: 'start' | 'pause' | 'resume' | 'end') => (): void => { actions.act({ t }); close(); };
    const end = item('end', 'Runde beenden', () => {
      // Ein einzelner Fehltipp soll nicht allen die Runde nehmen.
      if (!end.classList.contains('sure')) {
        end.classList.add('sure');
        end.querySelector('span')!.textContent = 'Wirklich beenden?';
      } else send('end')();
    }, '', phase === 'lobby');
    const first = phase === 'lobby' ? item('play', 'Runde starten', send('start'), 'go')
      : state?.paused ? item('play', 'Weiter', send('resume'), 'go')
      : item('pause', 'Pause', () => actions.act({ t: 'pause' }), 'go', phase === 'won');
    return staggered('grid', [first, end,
      item('stats', 'Bestenliste', () => show('stats')),
      item('game', 'Spiel wechseln', () => show('games'), '', phase !== 'lobby'),
      ...(state?.pad === 'shoot' ? [item('pad', `Steuerung ${actions.controller()}`, () => show('controllers'))] : []),
      item('name', 'Name ändern', () => { close(); actions.rename(); })]);
  };

  const controllers = (): HTMLElement => staggered('grid cards', CONTROLLERS.map((c) => el('button', {
    className: `tile ${c.id === actions.controller() ? 'on' : ''}`,
    onclick: () => { close(); actions.useController(c.id); },
  }, el('b', { textContent: String(c.id) }), el('strong', { textContent: c.name }), el('small', { textContent: c.text }))));

  const games = (): HTMLElement => staggered('grid cards', GAME_IDS.map((id) =>
    item(id, GAME_NAMES[id], () => { actions.act({ t: 'game', id }); close(); }, id === state?.game ? 'on' : '')));

  const skins = (): HTMLElement => staggered('grid cards skins', SKINS.map((s) => el('button', {
    className: `tile ${s.id === state?.skin ? 'on' : ''}`,
    onclick: () => { actions.act({ t: 'skin', id: s.id }); close(); },
  }, soldier(s.id, styleOf(state)), el('strong', { textContent: s.name }))));

  function show(next: typeof view): void {
    view = next;
    back.hidden = view === 'main';
    title.textContent = { main: 'Menü', controllers: 'Steuerung', games: 'Spiel wechseln', stats: 'Bestenliste', skins: 'Figur wechseln' }[view];
    node.classList.toggle('wide', view !== 'main');
    if (view === 'stats') {
      body.replaceChildren(el('p', { textContent: 'Wird geladen …' }));
      loaded = false;
      actions.act({ t: 'stats' });
    } else body.replaceChildren(view === 'main' ? main() : view === 'games' ? games() : view === 'skins' ? skins() : controllers());
    body.scrollTop = 0;
  }

  return {
    node,
    toggle() {
      if (!node.hidden) return close();
      actions.opened();
      show('main');
      node.hidden = false;
    },
    close,
    update(m) {
      const before = state;
      state = m;
      who.textContent = m.name;
      now.textContent = m.text;
      const look = m.skin + m.color;
      if (look !== painted) paintSoldier(figure, m.skin, styleOf(m));
      painted = look;
      if (!node.hidden && view === 'stats' && !loaded) actions.act({ t: 'stats' });
      const key = [m.phase, m.paused, m.pad, m.game].join();
      if (key === shown) return;
      shown = key;
      if (node.hidden) return;
      // Sobald gespielt wird, gehört das Handy wieder der Figur.
      if (before && ((before.paused && !m.paused) || (before.phase === 'lobby' && m.phase === 'countdown'))) close();
      else if (view === 'main' || view === 'games') show('main');
    },
    stats(board) {
      if (view !== 'stats') return;
      loaded = true;
      // Während der Runde bleibt die Wand frei fürs Spiel.
      body.replaceChildren(...createHall(board, state?.phase === 'lobby' ? () => { actions.act({ t: 'hall' }); close(); } : null));
    },
  };
}

/** Fragt beim Beitreten nach Name und Figur. Der Tipp auf den Knopf erlaubt zugleich das Vollbild. */
export function createJoin(done: (name: string, picked: SkinId | null) => void): { node: HTMLFormElement; show(name: string, skin: SkinId, again?: boolean): void; suggest(skin: SkinId): void } {
  const title = el('h1');
  const input = el('input', { type: 'text', maxLength: NAME_LENGTH, autocomplete: 'given-name', placeholder: 'Dein Name', enterKeyHint: 'go', required: true });
  input.setAttribute('aria-label', 'Dein Name');
  const go = el('button', { className: 'go', type: 'submit' });
  let picked: SkinId | null = null;
  const mark = (skin: SkinId): void => SKINS.forEach((s, i) => {
    tiles[i].classList.toggle('on', s.id === skin);
    tiles[i].setAttribute('aria-pressed', String(s.id === skin));
  });
  // Die Farbe vergibt erst das Spiel, deshalb tragen hier alle dieselbe.
  const tiles = SKINS.map((s) => el('button', { type: 'button', className: 'tile', onclick: () => mark((picked = s.id)) }, soldier(s.id, 1), el('span', { textContent: s.name })));
  const squad = el('div', { className: 'squad' }, ...tiles);
  const node = el('form', { className: 'join', hidden: true }, backdrop(), squad, title, input, go,
    el('p', { textContent: 'Die App merkt sich deine Figur und deine Statistik zum Namen.' }));
  node.onsubmit = (e) => {
    e.preventDefault();
    input.blur();
    done(input.value, picked);
  };
  return {
    node,
    suggest(skin) { if (!picked) mark(skin); },
    show(name, skin, again = false) {
      picked = null;
      mark(skin);
      // Die Figur hat im Menü ihren eigenen Platz.
      squad.hidden = again;
      title.textContent = again ? 'Name ändern' : name ? `Hallo ${name}!` : 'Wie heißt du?';
      go.textContent = again ? 'Speichern' : 'Mitspielen';
      input.value = name;
      node.hidden = false;
    },
  };
}
