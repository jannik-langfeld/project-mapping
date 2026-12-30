import { el } from '../dom';
import { GAME_IDS, GAME_NAMES, NAME_LENGTH, type ControllerId, type PhoneAction, type StatsRow, type ToPhone } from './protocol';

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
  stats(rows: StatsRow[]): void;
}

const CONTROLLERS: { id: ControllerId; name: string; text: string }[] = [
  { id: 1, name: 'Klassisch', text: 'Links ein Joystick, rechts Knöpfe zum Schießen und Springen.' },
  { id: 2, name: 'Zwei Joysticks', text: 'Links laufen und hoch zum Springen. Rechts zielen, weit außen schießt.' },
  { id: 3, name: 'Kippen', text: 'Handy nach links und rechts kippen läuft. Linker Daumen springt, rechter zielt und schießt.' },
];

/** Menü am Handy: Runde steuern, Statistik, Spiel und Steuerung wechseln. */
export function createMenu(actions: MenuActions): Menu {
  const title = el('strong');
  const back = el('button', { textContent: '‹ Zurück', onclick: () => show('main') });
  const body = el('div', { className: 'body' });
  const close = (): void => { node.hidden = true; };
  const node = el('div', { className: 'sheet', hidden: true }, el('div', { className: 'head' }, back, title, el('button', { className: 'close', textContent: 'Schließen', onclick: close })), body);

  let state: State | null = null;
  let view: 'main' | 'controllers' | 'games' | 'stats' = 'main';
  let shown = '';
  /** Statistik ist angekommen; sonst fragt eine neue Verbindung noch einmal nach. */
  let loaded = false;

  const item = (text: string, run: () => void, className = '', disabled = false): HTMLButtonElement =>
    el('button', { textContent: text, onclick: run, className, disabled });

  const main = (): HTMLElement => {
    const phase = state?.phase ?? 'lobby';
    const send = (t: 'start' | 'pause' | 'resume' | 'end') => (): void => { actions.act({ t }); close(); };
    const end = item('Runde beenden', () => {
      // Ein einzelner Fehltipp soll nicht allen die Runde nehmen.
      if (!end.classList.contains('sure')) {
        end.classList.add('sure');
        end.textContent = 'Wirklich beenden?';
      } else send('end')();
    }, 'end', phase === 'lobby');
    const first = phase === 'lobby' ? item('Runde starten', send('start'), 'go')
      : state?.paused ? item('Weiter', send('resume'), 'go')
      : item('Pause', () => actions.act({ t: 'pause' }), 'go', phase === 'won');
    return el('div', { className: 'grid' }, first, end,
      item('Statistik', () => show('stats')),
      item('Spiel wechseln', () => show('games'), '', phase !== 'lobby'),
      ...(state?.pad === 'shoot' ? [item(`Steuerung ${actions.controller()}`, () => show('controllers'))] : []),
      item('Name ändern', () => { close(); actions.rename(); }));
  };

  const controllers = (): HTMLElement => el('div', { className: 'cards' }, ...CONTROLLERS.map((c) => el('button', {
    className: c.id === actions.controller() ? 'on' : '',
    onclick: () => { close(); actions.useController(c.id); },
  }, el('b', { textContent: String(c.id) }), el('strong', { textContent: c.name }), el('span', { textContent: c.text }))));

  const games = (): HTMLElement => el('div', { className: 'grid' }, ...GAME_IDS.map((id) =>
    item(GAME_NAMES[id], () => { actions.act({ t: 'game', id }); close(); }, id === state?.game ? 'on' : '')));

  function show(next: typeof view): void {
    view = next;
    back.hidden = view === 'main';
    title.textContent = { main: 'Menü', controllers: 'Steuerung', games: 'Spiel wechseln', stats: 'Statistik' }[view];
    if (view === 'stats') {
      body.replaceChildren(el('p', { textContent: 'Wird geladen …' }));
      loaded = false;
      actions.act({ t: 'stats' });
    } else body.replaceChildren(view === 'main' ? main() : view === 'games' ? games() : controllers());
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
      if (!node.hidden && view === 'stats' && !loaded) actions.act({ t: 'stats' });
      const key = [m.phase, m.paused, m.pad, m.game].join();
      if (key === shown) return;
      shown = key;
      if (node.hidden) return;
      // Sobald gespielt wird, gehört das Handy wieder der Figur.
      if (before && ((before.paused && !m.paused) || (before.phase === 'lobby' && m.phase === 'countdown'))) close();
      else if (view === 'main' || view === 'games') show('main');
    },
    stats(rows) {
      if (view !== 'stats') return;
      loaded = true;
      const cell = (text: string | number): HTMLElement => el('td', { textContent: String(text) });
      const sum = (r: StatsRow, key: 'rounds' | 'wins'): number => GAME_IDS.reduce((n, id) => n + r.games[id][key], 0);
      const table = (heads: string[], lines: HTMLElement[]): HTMLElement =>
        el('table', {}, el('tr', {}, ...heads.map((h) => el('th', { textContent: h }))), ...lines);
      const me = rows.find((r) => r.me);
      body.replaceChildren(...(rows.length ? [
        table(['Name', 'Siege', 'Runden', 'Sterne', 'Abschüsse'], rows.map((r) => el('tr', { className: r.me ? 'me' : '' },
          cell(r.name), cell(sum(r, 'wins')), cell(sum(r, 'rounds')), cell(r.games.climb.points), cell(r.games.brawl.points + r.games.tanks.points)))),
        ...(me ? [el('h3', { textContent: 'Deine Spiele' }), table(['Spiel', 'Siege', 'Runden'], GAME_IDS.map((id) =>
          el('tr', {}, cell(GAME_NAMES[id]), cell(me.games[id].wins), cell(me.games[id].rounds))))] : []),
      ] : [el('p', { textContent: 'Noch keine Runde zu Ende gespielt.' })]));
    },
  };
}

/** Fragt beim Beitreten nach dem Namen. Der Tipp auf den Knopf erlaubt zugleich das Vollbild. */
export function createJoin(done: (name: string) => void): { node: HTMLFormElement; show(name: string, again?: boolean): void } {
  const title = el('h1');
  const input = el('input', { type: 'text', maxLength: NAME_LENGTH, autocomplete: 'given-name', placeholder: 'Dein Name', enterKeyHint: 'go', required: true });
  input.setAttribute('aria-label', 'Dein Name');
  const go = el('button', { className: 'go', type: 'submit' });
  const node = el('form', { className: 'join', hidden: true }, title, input, go,
    el('p', { textContent: 'Unter diesem Namen zählt deine Statistik weiter.' }));
  node.onsubmit = (e) => {
    e.preventDefault();
    input.blur();
    done(input.value);
  };
  return {
    node,
    show(name, again = false) {
      title.textContent = again ? 'Name ändern' : name ? `Hallo ${name}!` : 'Wie heißt du?';
      go.textContent = again ? 'Speichern' : 'Mitspielen';
      input.value = name;
      node.hidden = false;
    },
  };
}
