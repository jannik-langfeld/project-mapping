import { el } from '../dom';
import { goodOf, GOODS, type GoodId, type Shelf } from '../game/goods';
import type { PhoneAction, ToPhone } from './protocol';

type State = Extract<ToPhone, { t: 'shop' }>;
export interface Shop { node: HTMLElement; button: HTMLButtonElement; close(): void; update(m: State): void }

const SHELVES: { id: Shelf; name: string }[] = [
  { id: 'gun', name: 'Waffen' },
  { id: 'trap', name: 'Fallen' },
  { id: 'team', name: 'Ausbau' },
];
const PATHS: Record<GoodId, string> = {
  rifle: 'M2 10h16v3H9l-2 5H4l1-5H2zM18 11h4',
  scatter: 'M2 9h13v5H8l-3 4H2zM15 9l7-2M15 12h7M15 14l7 3',
  lance: 'M2 9h9v6H2zM11 12h11M14 8v8',
  launcher: 'M2 8h14v7H2zM16 6h4v11h-4zM8 15v4',
  arc: 'M13 2L5 13h6l-2 9 9-12h-6z',
  mine: 'M4 17a8 8 0 0116 0zM12 9V5M5 11L3 8M19 11l2-3',
  frost: 'M12 2v20M3 7l18 10M21 7L3 17M9 4l3 3 3-3M9 20l3-3 3 3',
  zap: 'M3 6v14M21 6v14M3 13l5-3 3 5 4-6 3 4h3',
  turret: 'M6 20l6-8 6 8M8 6h8v6H8zM16 8h6',
  power: 'M12 3l7 8h-4v9H9v-9H5z',
  armor: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  repair: 'M12 5v14M5 12h14',
};
function symbol(id: GoodId): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[id]);
  svg.append(path);
  return svg;
}

/** Laden in der Bauzeit. Er öffnet sich von selbst und macht Platz, sobald etwas aufzustellen ist oder die Welle kommt. */
export function createShop(act: (action: PhoneAction) => void, opened: () => void): Shop {
  const money = el('b', { className: 'money' });
  const clock = el('span', { className: 'clock' });
  const ready = el('button', { className: 'plain ready', onclick: () => act({ t: 'ready' }) });
  const close = (): void => { node.hidden = true; };
  const tiles = new Map(GOODS.map((g) => {
    const price = el('em');
    const steps = el('i', { className: 'steps' }, ...(g.prices.length > 1 ? g.prices.map(() => el('u')) : []));
    const tile = el('button', { className: 'good', onclick: () => {
      act({ t: 'buy', id: g.id });
      // Eine Falle will gleich aufgestellt werden, dafür braucht man den Controller.
      if (g.shelf === 'trap' && tile.dataset.state === 'ok') close();
    } }, symbol(g.id), el('strong', { textContent: g.name }), el('small', { textContent: g.text }), price, steps);
    tile.style.setProperty('--good', g.color);
    return [g.id, { tile, price, steps }] as const;
  }));
  const node = el('div', { className: 'shop', hidden: true },
    el('div', { className: 'head' }, el('div', {}, money, clock), ready, el('button', { className: 'plain', textContent: 'Spielen', onclick: close })),
    el('div', { className: 'shelves' }, ...SHELVES.map((s) => el('section', {}, el('h3', { textContent: s.name }), ...GOODS.filter((g) => g.shelf === s.id).map((g) => tiles.get(g.id)!.tile)))));
  const button = el('button', { className: 'plain open-shop', textContent: 'Laden', hidden: true, onclick: () => { opened(); node.hidden = false; } });
  /** Für diese Welle hat sich der Laden schon einmal von selbst geöffnet. */
  let greeted = 0;

  return {
    node,
    button,
    close,
    update(m) {
      button.hidden = !m.open;
      if (!m.open) {
        greeted = 0;
        return close();
      }
      if (greeted !== m.wave) {
        greeted = m.wave;
        opened();
        node.hidden = false;
        // Wer noch wild auf den Schießknopf tippt, soll nicht aus Versehen einkaufen.
        node.classList.add('fresh');
        setTimeout(() => node.classList.remove('fresh'), 700);
      }
      money.textContent = `${m.money} Schrott`;
      clock.textContent = `Welle ${m.wave} in ${m.left} s`;
      ready.textContent = m.ready ? 'Doch nicht' : 'Bereit';
      ready.classList.toggle('on', m.ready);
      for (const o of m.offers) {
        const t = tiles.get(o.id);
        if (!t) continue;
        t.tile.dataset.state = o.state;
        t.tile.disabled = o.state !== 'ok';
        t.price.textContent = o.state === 'own' ? 'Ausgerüstet' : o.state === 'full' ? (goodOf(o.id).shelf === 'trap' ? 'Alle 5 stehen' : 'Voll') : String(o.price);
        [...t.steps.children].forEach((s, i) => s.classList.toggle('on', i < o.level));
      }
    },
  };
}
