import { el } from '../dom';
import { showValue } from '../game/stats';
import { PLAYER_STYLES } from '../game/arena';
import { icon, soldier } from './art';
import { GAME_IDS, GAME_NAMES, GAME_STATS, type Board, type BoardRow, type GameId } from './protocol';

type Tab = 'all' | GameId;
const colorOf = (style: number): string => PLAYER_STYLES[style]?.color ?? PLAYER_STYLES[0].color;
const span = (text: string | number, className = ''): HTMLElement => el('span', { textContent: String(text), className });
/** Kinder kommen kurz nacheinander herein. */
export function staggered(className: string, items: HTMLElement[]): HTMLElement {
  items.forEach((node, i) => node.style.setProperty('--i', String(i)));
  return el('div', { className }, ...items);
}
const bar = (k: number): HTMLElement => {
  const node = el('i', { className: 'gain' });
  node.style.setProperty('--k', String(k));
  return node;
};

/** Treppchen mit den Figuren der drei Besten; leere Plätze bleiben als Umriss stehen. */
function podium(rows: BoardRow[]): HTMLElement {
  return el('div', { className: 'podium' }, ...[2, 1, 3].map((place) => {
    const row = rows.find((r) => r.rank === place);
    const node = el('div', { className: `place p${place} ${row ? '' : 'empty'}` },
      ...(row ? [soldier(row.skin, row.style, place === 3 ? -1 : 1), el('strong', { textContent: row.name }), span(`${row.score} Punkte`)] : [span('frei')]),
      el('div', { className: 'step' }, el('b', { textContent: String(place) })));
    if (row) node.style.setProperty('--tone', colorOf(row.style));
    return node;
  }));
}

function ranking(rows: BoardRow[], tab: Tab): HTMLElement {
  const defs = tab === 'all' ? [] : GAME_STATS[tab].filter((d) => d.column).slice(0, 2);
  const heads = ['Punkte', 'Siege', ...(tab === 'all' ? ['Runden'] : defs.map((d) => d.column!))];
  const best = Math.max(1, ...rows.map((r) => r.score));
  const table = staggered('ranking', rows.map((r) => {
    const values = [r.score, r.wins, ...(tab === 'all' ? [r.rounds] : defs.map((d) => (r.values[d.key] === undefined ? '–' : showValue(d, r.values[d.key]))))];
    const node = el('div', { className: `row ${r.me ? 'me' : ''} ${r.rank === 1 ? 'first' : ''}` },
      el('b', { textContent: String(r.rank) }), el('strong', { textContent: r.name }), ...values.map((v) => span(v)), bar(r.score / best));
    node.style.setProperty('--tone', colorOf(r.style));
    return node;
  }));
  table.style.setProperty('--cols', String(heads.length));
  table.prepend(el('div', { className: 'row heads' }, el('b'), el('strong', { textContent: 'Name' }), ...heads.map((h) => span(h))));
  return table;
}

function records(board: Board, tab: Tab): HTMLElement[] {
  const list = board.records.filter((r) => tab === 'all' || r.game === tab);
  if (!list.length) return [];
  return [el('h3', { textContent: 'Rekorde' }), staggered('records', list.map((r) => {
    const def = GAME_STATS[r.game].find((d) => d.key === r.key)!;
    const node = el('div', { className: 'card' }, icon(r.game), el('div', {}, el('small', { textContent: def.record }), el('strong', { textContent: r.name })), el('b', { textContent: showValue(def, r.value) }));
    node.style.setProperty('--tone', colorOf(r.style));
    return node;
  }))];
}

/** Bestenliste mit Reitern: alle Spiele zusammen und jedes für sich. Neue Spiele erscheinen von selbst. */
export function createHall(board: Board, onWall: (() => void) | null): HTMLElement[] {
  if (!board.all.length) return [el('p', { textContent: 'Noch keine Runde zu Ende gespielt.' })];
  const content = el('div', { className: 'hall' });
  const tabs = (['all', ...GAME_IDS] as Tab[]).map((id) => el('button', { className: 'plain', onclick: () => show(id) },
    icon(id === 'all' ? 'stats' : id), span(id === 'all' ? 'Gesamt' : GAME_NAMES[id])));
  function show(tab: Tab): void {
    tabs.forEach((b, i) => b.classList.toggle('on', (['all', ...GAME_IDS] as Tab[])[i] === tab));
    const rows = tab === 'all' ? board.all : board.games[tab];
    const wall = el('button', { className: 'plain wall', textContent: 'An der Wand zeigen', onclick: () => onWall?.() });
    content.replaceChildren(...(rows.length
      ? [el('div', { className: 'stand' }, podium(rows), ...(tab === 'all' && onWall ? [wall] : [])), el('div', { className: 'lists' }, ranking(rows, tab), ...records(board, tab))]
      : [el('p', { textContent: `${GAME_NAMES[tab as GameId]} hat noch niemand zu Ende gespielt. Hol dir den ersten Platz!` })]));
  }
  show('all');
  return [el('div', { className: 'tabs' }, ...tabs), content];
}
