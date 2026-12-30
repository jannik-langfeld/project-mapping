import { el } from '../dom';
import type { Setting } from '../game/rules';
import type { Vec2 } from '../geometry';
import { shapeOf, VIRTUAL_HEIGHT, type Surface } from '../model';
import { addPoint, around, bendable, copyOf, dropPoint, framed, middleOf, mirror, movePoints, punch, setBend, simplify, smooth, split, straighten, toPolygon, turned } from './edit';
import { formById, FORMS } from './forms';

export interface MenuHost {
  chosen: () => Surface[];
  active: () => Surface | undefined;
  surfaces: () => Surface[];
  setSurfaces: (list: Surface[]) => void;
  aspect: () => number;
  dial: (o: Setting, value: number, write: (v: number) => void) => HTMLElement;
  tint: (label: string, value: string, write: (v: string) => void) => HTMLElement;
  /** Führt eine Änderung aus, die Kanten verschiebt; Spielelemente bleiben dabei an ihrem Platz. */
  reshape: (work: () => void) => void;
  /** Speichert und zeichnet Liste und Regler neu. */
  saved: () => void;
  /** Speichert, zeichnet Liste und Regler neu und öffnet das Menü wieder am selben Platz. */
  done: () => void;
  choose: (ids: string[]) => void;
  /** Tauscht den Inhalt des Menüs gegen eine Unterseite. */
  page: (parts: HTMLElement[]) => void;
  back: () => void;
  close: () => void;
  say: (text: string) => void;
  zoomTo: () => void;
  duplicate: () => void;
  copy: () => void;
  remove: () => void;
  group: (join: boolean) => void;
}
/** Ecke oder Kante, auf die der Rechtsklick ging. */
export interface Spot { corner: number; edge: number; at: Vec2 }

const MAX_PARTS = 60;
const button = (textContent: string, title: string, onclick: () => void): HTMLButtonElement => el('button', { textContent, title, onclick });
const row = (...parts: HTMLElement[]): HTMLElement => el('div', { className: 'row' }, ...parts);
const head = (textContent: string): HTMLElement => el('h3', { textContent });

/** Einträge des Rechtsklick-Menüs für die gewählten Flächen, in Liste und Vorschau gleich. */
export function surfaceMenu(h: MenuHost, spot: Spot | null): HTMLElement[] {
  const s = h.active();
  if (!s) return [];
  const some = h.chosen();
  const one = some.length === 1;
  const work = (run: () => void) => (): void => { h.reshape(run); h.done(); };
  const each = (run: (o: Surface) => void) => work(() => h.chosen().forEach(run));
  const parts: HTMLElement[] = [];

  if (one) {
    const name = el('input', { value: s.name, maxLength: 60, ariaLabel: 'Name der Fläche', className: 'rename' });
    name.onchange = () => { s.name = name.value.trim() || s.name; h.saved(); };
    name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); };
    parts.push(name);
  } else parts.push(el('h2', { textContent: `${some.length} Flächen` }));

  if (one && spot && bendable(s)) {
    const least = s.kind === 'line' ? 2 : 3;
    if (spot.corner >= 0 && s.kind !== 'quad') {
      const drop = button('Punkt löschen', 'Diese Ecke entfernen', work(() => dropPoint(s, spot.corner)));
      drop.disabled = s.points.length <= least;
      parts.push(head('Dieser Punkt'), row(drop));
    } else if (spot.corner < 0 && spot.edge >= 0) {
      const curved = Boolean(s.bends?.[spot.edge]);
      parts.push(head('Diese Kante'), row(
        button(curved ? 'Gerade machen' : 'Rund machen', 'Den kleinen Griff in der Kantenmitte kannst du auch ziehen', work(() => setBend(s, spot.edge, curved ? 0 : 0.2))),
        button('Punkt einfügen', 'Neue Ecke an dieser Stelle (Doppelklick auf die Kante)', work(() => {
          if (s.kind === 'quad') { s.kind = 'polygon'; }
          addPoint(s, spot.edge, spot.at);
        })),
      ));
    }
  }

  parts.push(head('Form'));
  if (some.every(framed)) {
    const choice = el('select', { ariaLabel: 'Form' }, el('option', { value: 'quad', textContent: 'Viereck' }), el('option', { value: 'ellipse', textContent: 'Kreis' }), ...FORMS.map((f) => el('option', { value: f.id, textContent: f.name })));
    choice.value = s.kind === 'shape' ? s.form! : s.kind;
    choice.onchange = each((o) => {
      const form = formById(choice.value);
      o.kind = form ? 'shape' : (choice.value as 'quad' | 'ellipse');
      delete o.amount;
      delete o.bends;
      if (form) o.form = form.id;
      else delete o.form;
      if (o.role === 'portal' && o.kind !== 'ellipse') o.role = 'solid';
    });
    parts.push(el('label', { className: 'dial' }, el('span', { textContent: 'Umriss' }), choice));
    const form = s.kind === 'shape' ? formById(s.form) : undefined;
    if (form?.amount && some.every((o) => o.form === s.form)) {
      parts.push(h.dial({ key: 'amount', label: form.amount.label, min: 0, max: 1, step: 0.01, def: form.amount.def }, s.amount ?? form.amount.def, (v) => { h.chosen().forEach((o) => { o.amount = v; }); }));
    }
  }
  const start = new Map(some.map((o) => [o.id, structuredClone({ points: o.points, holes: o.holes })]));
  const center = middleOf(some, h.aspect());
  let [turn, size] = [0, 1];
  const pose = (): void => {
    const move = turned(center, turn, size, h.aspect());
    for (const o of h.chosen()) { const from = start.get(o.id); if (from) Object.assign(o, movePoints(from, move)); }
  };
  parts.push(
    h.dial({ key: 'turn', label: 'Drehen', min: -180, max: 180, step: 1, def: 0, unit: '°' }, 0, (v) => { turn = v; pose(); }),
    h.dial({ key: 'size', label: 'Größe', min: 0.2, max: 3, step: 0.01, def: 1, unit: '×' }, 1, (v) => { size = v; pose(); }),
    row(
      button('⇋ Spiegeln', 'Links und rechts vertauschen', each((o) => mirror(o, 'x', center, h.aspect()))),
      button('⇵ Spiegeln', 'Oben und unten vertauschen', each((o) => mirror(o, 'y', center, h.aspect()))),
    ),
  );
  if (some.every((o) => o.kind === 'polygon')) {
    const pixels = (o: Surface): Vec2[] => shapeOf(o, h.aspect())?.outline ?? [];
    const share = (list: Vec2[]): Vec2[] => list.map((p) => ({ x: p.x / (VIRTUAL_HEIGHT * h.aspect()), y: p.y / VIRTUAL_HEIGHT }));
    parts.push(row(
      button('Glätten', 'Rundet zackige Umrisse ab', each((o) => { const list = pixels(o); if (list.length) { o.points = share(smooth(list)); delete o.bends; } })),
      button('Begradigen', 'Macht aus einem gemalten Umriss gerade Kanten, bei vier Ecken ein echtes Viereck', each((o) => straighten(o, h.aspect()))),
      button('Weniger Punkte', 'Behält die Form, lässt überflüssige Punkte weg', each((o) => { o.points = share(simplify(pixels(o), 2.5)); delete o.bends; })),
    ));
  } else if (some.every((o) => o.kind !== 'line')) {
    parts.push(row(button('In freie Form umwandeln', 'Danach lässt sich jeder Punkt einzeln ziehen', each((o) => toPolygon(o, h.aspect())))));
  }

  parts.push(head('Mehr daraus machen'), row(
    ...(one && framed(s) ? [button('In Fächer teilen …', 'Zum Beispiel ein Regal in gleich große Fächer', () => h.page(splitPage(h, s)))] : []),
    button('Reihe …', 'Mehrere Kopien mit gleichem Abstand', () => h.page(rowPage(h))),
  ));
  if (one) {
    const host = around(s, h.surfaces(), h.aspect());
    const holes = [
      ...(host ? [button(`Als Loch in „${host.name}“`, 'Stanzt diese Fläche aus der größeren darunter aus, zum Beispiel für ein Bild oder Fenster', () => {
        if (!punch(host, s, h.aspect())) return h.say('Mehr als 8 Löcher gehen in eine Fläche nicht.');
        h.setSurfaces(h.surfaces().filter((o) => o !== s));
        h.choose([host.id]);
        h.done();
      })] : []),
      ...(s.holes ? [button('Löcher herauslösen', 'Macht aus den Löchern wieder eigene Flächen', () => {
        const free = s.holes!.map((points, i): Surface => {
          const o = copyOf(s, `${s.name} Loch ${i + 1}`);
          for (const key of ['holes', 'bends', 'form', 'amount'] as const) delete o[key];
          return { ...o, kind: 'polygon', points, role: 'deco' };
        });
        delete s.holes;
        h.setSurfaces([...h.surfaces(), ...free]);
        h.choose(free.map((o) => o.id));
        h.done();
      })] : []),
    ];
    if (holes.length) parts.push(row(...holes));
  }

  const move = (front: boolean) => (): void => {
    const rest = h.surfaces().filter((o) => !some.includes(o));
    h.setSurfaces(front ? [...rest, ...some] : [...some, ...rest]);
    h.done();
  };
  const grouped = some.length > 1 && some.every((o) => o.group && o.group === s.group);
  const away = (run: () => void) => (): void => { h.close(); run(); };
  parts.push(head('Allgemein'), row(
    button('Nach vorn', 'Über alle anderen legen', move(true)),
    button('Nach hinten', 'Unter alle anderen legen', move(false)),
    button(s.visible ? 'Ausblenden' : 'Einblenden', 'Leuchtet nicht, bleibt aber in der Liste', () => { const on = !s.visible; some.forEach((o) => { o.visible = on; }); h.done(); }),
    button('Heranzoomen', 'Fläche groß in der Vorschau zeigen (F)', away(h.zoomTo)),
    ...(some.length > 1 && !grouped ? [button('Gruppieren', 'Zählt zusammen als ein Möbelstück (Strg+G)', away(() => h.group(true)))] : []),
    ...(some.some((o) => o.group) ? [button('Gruppe lösen', 'Wieder einzelne Flächen', away(() => h.group(false)))] : []),
    button('Kopieren', 'Mit Strg+V einfügen, auch in einem anderen Raum (Strg+C)', away(h.copy)),
    button('Duplizieren', 'Fläche kopieren (Strg+D)', away(h.duplicate)),
    button('Löschen', 'Entfernen (Entf)', away(h.remove)),
  ));
  return parts;
}

const whole = (key: string, label: string, max: number): Setting => ({ key, label, min: 1, max, step: 1, def: 1 });

function splitPage(h: MenuHost, s: Surface): HTMLElement[] {
  let [columns, rows, gap] = [3, 3, 0.05];
  return [
    el('h2', { textContent: 'In Fächer teilen' }),
    el('p', { className: 'none', textContent: 'Zieh vorher die vier Ecken auf den Rand des Regals, dann passt die Perspektive in jedem Fach.' }),
    h.dial(whole('columns', 'Nebeneinander', 10), columns, (v) => { columns = v; }),
    h.dial(whole('rows', 'Übereinander', 10), rows, (v) => { rows = v; }),
    h.dial({ key: 'gap', label: 'Brettdicke', min: 0, max: 0.5, step: 0.01, def: 0.05 }, gap, (v) => { gap = v; }),
    row(
      el('button', { className: 'primary', textContent: 'Teilen', onclick: () => {
        if (columns * rows > MAX_PARTS) return h.say(`Mehr als ${MAX_PARTS} Fächer auf einmal gehen nicht.`);
        const made = split(s, columns, rows, gap);
        if (!made.length) return h.say('Dafür müssen die vier Ecken ein normales Viereck bilden.');
        h.reshape(() => h.setSurfaces(h.surfaces().flatMap((o) => (o === s ? made : [o]))));
        h.choose(made.map((o) => o.id));
        h.close();
        h.done();
      } }),
      button('Zurück', 'Zurück zum Menü', h.back),
    ),
  ];
}

function rowPage(h: MenuHost): HTMLElement[] {
  let [count, gap, way] = [3, 0.2, 0];
  return [
    el('h2', { textContent: 'Reihe anlegen' }),
    h.dial(whole('count', 'Kopien', 12), count, (v) => { count = v; }),
    h.dial({ key: 'gap', label: 'Abstand', min: 0, max: 2, step: 0.05, def: 0.2, unit: '×' }, gap, (v) => { gap = v; }),
    h.dial({ key: 'way', label: 'Richtung', min: 0, max: 3, step: 1, def: 0, names: ['nach rechts', 'nach links', 'nach unten', 'nach oben'] }, way, (v) => { way = v; }),
    row(
      el('button', { className: 'primary', textContent: 'Anlegen', onclick: () => {
        const some = h.chosen();
        const all = some.flatMap((o) => o.points);
        const span = (axis: 'x' | 'y'): number => Math.max(...all.map((p) => p[axis])) - Math.min(...all.map((p) => p[axis]));
        const step = way < 2 ? { x: span('x') * (1 + gap) * (way ? -1 : 1), y: 0 } : { x: 0, y: span('y') * (1 + gap) * (way === 3 ? -1 : 1) };
        const made = Array.from({ length: count }, (_, i) => some.map((o) => {
          const copy = copyOf(o, `${o.name} · ${i + 2}`);
          return Object.assign(copy, movePoints(copy, (p) => ({ x: p.x + step.x * (i + 1), y: p.y + step.y * (i + 1) })));
        })).flat();
        h.setSurfaces([...h.surfaces(), ...made]);
        h.choose([...some, ...made].map((o) => o.id));
        h.close();
        h.done();
      } }),
      button('Zurück', 'Zurück zum Menü', h.back),
    ),
  ];
}
