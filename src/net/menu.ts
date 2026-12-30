import { el } from '../dom';
import { PLAYER_STYLES } from '../game/arena';
import { backdrop, icon, paintSoldier, soldier, type IconName } from './art';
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
  const back = el('button', { className: 'plain', textContent: '‹ Zurück', onclick: () => show('main') });
  const body = el('div', { className: 'body' });
  const figure = el('canvas', { className: 'soldier' });
  const who = el('b');
  const now = el('span', { className: 'now' });
  const close = (): void => { node.hidden = true; };
  const node = el('div', { className: 'sheet', hidden: true }, backdrop(),
    el('div', { className: 'head' }, back, title, el('button', { className: 'plain close', textContent: 'Schließen', onclick: close })),
    el('div', { className: 'hero' }, figure, el('div', {}, who, now)),
    body);

  let state: State | null = null;
  let view: 'main' | 'controllers' | 'games' | 'stats' = 'main';
  let shown = '';
  let painted = -1;
  /** Statistik ist angekommen; sonst fragt eine neue Verbindung noch einmal nach. */
  let loaded = false;

  const item = (symbol: IconName, text: string, run: () => void, className = '', disabled = false): HTMLButtonElement =>
    el('button', { onclick: run, className: `tile ${className}`, disabled }, icon(symbol), el('span', { textContent: text }));
  /** Kacheln kommen kurz nacheinander herein. */
  const grid = (className: string, items: HTMLElement[]): HTMLElement => {
    items.forEach((node, i) => node.style.setProperty('--i', String(i)));
    return el('div', { className }, ...items);
  };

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
    return grid('grid', [first, end,
      item('stats', 'Statistik', () => show('stats')),
      item('game', 'Spiel wechseln', () => show('games'), '', phase !== 'lobby'),
      ...(state?.pad === 'shoot' ? [item('pad', `Steuerung ${actions.controller()}`, () => show('controllers'))] : []),
      item('name', 'Name ändern', () => { close(); actions.rename(); })]);
  };

  const controllers = (): HTMLElement => grid('grid cards', CONTROLLERS.map((c) => el('button', {
    className: `tile ${c.id === actions.controller() ? 'on' : ''}`,
    onclick: () => { close(); actions.useController(c.id); },
  }, el('b', { textContent: String(c.id) }), el('strong', { textContent: c.name }), el('small', { textContent: c.text }))));

  const games = (): HTMLElement => grid('grid cards', GAME_IDS.map((id) =>
    item(id, GAME_NAMES[id], () => { actions.act({ t: 'game', id }); close(); }, id === state?.game ? 'on' : '')));

  function show(next: typeof view): void {
    view = next;
    back.hidden = view === 'main';
    title.textContent = { main: 'Menü', controllers: 'Steuerung', games: 'Spiel wechseln', stats: 'Statistik' }[view];
    node.classList.toggle('wide', view !== 'main');
    if (view === 'stats') {
      body.replaceChildren(el('p', { textContent: 'Wird geladen …' }));
      loaded = false;
      actions.act({ t: 'stats' });
    } else body.replaceChildren(view === 'main' ? main() : view === 'games' ? games() : controllers());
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
      const style = PLAYER_STYLES.findIndex((s) => s.color === m.color);
      if (style >= 0 && style !== painted) paintSoldier(figure, (painted = style));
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
      if (!rows.length) return body.replaceChildren(el('p', { textContent: 'Noch keine Runde zu Ende gespielt.' }));
      const sum = (r: StatsRow, key: 'rounds' | 'wins'): number => GAME_IDS.reduce((n, id) => n + r.games[id][key], 0);
      const cell = (text: string | number): HTMLElement => el('span', { textContent: String(text) });
      const best = Math.max(1, ...rows.map((r) => sum(r, 'wins')));
      const bar = (k: number): HTMLElement => {
        const node = el('i', { className: 'gain' });
        node.style.setProperty('--k', String(k));
        return node;
      };
      const table = grid('ranking', rows.map((r) => el('div', { className: `row ${r.me ? 'me' : ''} ${r.rank === 1 ? 'first' : ''}` },
        el('b', { textContent: String(r.rank) }), el('strong', { textContent: r.name }),
        cell(sum(r, 'wins')), cell(sum(r, 'rounds')), cell(r.games.climb.points), cell(r.games.brawl.points + r.games.tanks.points), bar(sum(r, 'wins') / best))));
      table.prepend(el('div', { className: 'row heads' }, el('b'), el('strong', { textContent: 'Name' }), ...['Siege', 'Runden', 'Sterne', 'Kills'].map(cell)));
      const me = rows.find((r) => r.me);
      body.replaceChildren(table, ...(me ? [el('h3', { textContent: 'Deine Spiele' }), grid('mine', GAME_IDS.map((id) => {
        const g = me.games[id];
        return el('div', { className: 'card' }, icon(id), el('strong', { textContent: GAME_NAMES[id] }),
          el('span', { textContent: g.rounds ? `${g.wins} von ${g.rounds} gewonnen` : 'noch nicht gespielt' }), bar(g.rounds ? g.wins / g.rounds : 0));
      }))] : []));
    },
  };
}

/** Fragt beim Beitreten nach dem Namen. Der Tipp auf den Knopf erlaubt zugleich das Vollbild. */
export function createJoin(done: (name: string) => void): { node: HTMLFormElement; show(name: string, again?: boolean): void } {
  const title = el('h1');
  const input = el('input', { type: 'text', maxLength: NAME_LENGTH, autocomplete: 'given-name', placeholder: 'Dein Name', enterKeyHint: 'go', required: true });
  input.setAttribute('aria-label', 'Dein Name');
  const go = el('button', { className: 'go', type: 'submit' });
  const squad = el('div', { className: 'squad' }, soldier(1), soldier(0), soldier(2, -1), soldier(3, -1));
  const node = el('form', { className: 'join', hidden: true }, backdrop(), squad, title, input, go,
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
