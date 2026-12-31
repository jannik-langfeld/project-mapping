import { el } from '../dom';
import type { RoomMap, Surface } from '../model';
import { effectById } from '../effects';
import {
  addScene, advance, jump, MAX_SCENES, moveScene, openScene, ORDERS, position, removeScene, TRANSITIONS, wall,
  type Order, type Play, type Scene, type Transition,
} from './program';

export interface TimelineHost {
  map: () => RoomMap;
  selected: () => string | null;
  select: (id: string) => void;
  changed: () => void;
  refresh: () => void;
  say: (text: string) => void;
}

export interface Timeline {
  element: HTMLElement;
  refresh: () => void;
  /** Rückt den Ablauf vor und bewegt den Zeiger; `beat` ist null ohne Musik. */
  tick: (beat: boolean | null) => Play | null;
  toggle: () => void;
  stop: () => void;
}

const seconds = (n: number): string => `${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} s`;

/** Das eigene Programm: oben die Szenen, darunter für die offene Szene eine Spur je Fläche. */
export function timeline(host: TimelineHost): Timeline {
  let play: Play | null = null;
  let clicked = { id: '', at: 0 };
  const button = (textContent: string, title: string, onclick: () => void): HTMLButtonElement => el('button', { textContent, title, onclick });
  const run = button('▶ Abspielen', 'Programm ab der offenen Szene abspielen (P)', () => toggle());
  const halt = button('■', 'Programm beenden', () => stop());
  const total = el('span', { className: 'none' });
  const cards = el('div', { className: 'scenes' });
  const detail = el('div', { className: 'scene-detail' });
  const tracks = el('div', { className: 'tracks' });
  const loop = el('input', { type: 'checkbox' });
  const onBeat = el('input', { type: 'checkbox' });
  const intro = el('p', { className: 'none', textContent: 'Richte deine Flächen ein und halte sie mit „+ Szene“ fest. Ändere etwas, füge die nächste Szene hinzu und spiel alles nacheinander ab.' });
  const options = el('span', { className: 'options' },
    el('label', { className: 'check' }, loop, ' Endlos'),
    el('label', { className: 'check', title: 'Bei laufender Musik wechselt die Szene erst auf den nächsten Schlag' }, onBeat, ' Wechsel im Takt'));
  const element = el('section', { className: 'program' },
    el('div', { className: 'program-bar' }, el('h2', { textContent: 'Mein Programm' }), run, halt, options, total),
    intro, cards, detail, tracks);

  loop.onchange = () => { const p = host.map().program; if (p) { p.loop = loop.checked; host.changed(); } };
  onBeat.onchange = () => { const p = host.map().program; if (p) { p.onBeat = onBeat.checked; host.changed(); } };

  const update = (): void => { host.changed(); host.refresh(); };
  function toggle(): void {
    const { program } = host.map();
    if (!program) return host.say('Halte zuerst mit „+ Szene“ fest, wie es gerade aussieht.');
    const now = wall();
    if (!play) play = { scene: program.current, from: null, since: now, paused: null };
    else if (play.paused === null) play = { ...play, paused: position(play, now) };
    else play = { ...play, since: now - play.paused, paused: null };
    refresh();
  }
  function stop(): void {
    play = null;
    refresh();
  }
  function open(index: number): void {
    if (play && play.scene !== index) play = jump(play, index, wall());
    openScene(host.map(), index);
    update();
  }

  function card(scene: Scene, i: number, current: number): HTMLElement {
    const colors = Object.values(scene.parts).filter((p) => p.visible).slice(0, 8);
    const strip = el('span', { className: 'strip' }, ...colors.map((p) => {
      const dot = el('i', { title: effectById(p.effect).name });
      dot.style.background = `linear-gradient(135deg, ${p.color1}, ${p.color2})`;
      return dot;
    }));
    const b = el('button', { className: i === current ? 'scene on' : 'scene', title: 'Szene öffnen und bearbeiten', onclick: () => open(i) },
      strip, el('span', { className: 'name', textContent: scene.name }), el('small', { textContent: seconds(scene.seconds) }), el('i', { className: 'done' }));
    b.style.width = `${Math.round(Math.min(220, 84 + scene.seconds * 4))}px`;
    return b;
  }

  function refresh(): void {
    const map = host.map();
    const { program } = map;
    run.textContent = !play ? '▶ Abspielen' : play.paused === null ? '❚❚ Pause' : '▶ Weiter';
    run.classList.toggle('on', play !== null);
    halt.hidden = !play;
    intro.hidden = program !== undefined;
    options.hidden = detail.hidden = tracks.hidden = !program;
    const plus = button('+ Szene', 'Hält fest, wie der Raum gerade aussieht, als neue Szene', () => {
      if (!map.surfaces.some((s) => s.role !== 'step')) return host.say('Zeichne zuerst eine Fläche.');
      addScene(host.map());
      update();
      host.say(host.map().program!.scenes.length === 1
        ? 'Szene 1 ist gespeichert. Klicke noch einmal auf „+ Szene“ und ändere dann den Look, so entsteht Szene 2.'
        : 'Neue Szene, noch eine Kopie der vorigen. Alles, was du jetzt am Look änderst, gilt nur für diese Szene.');
    });
    plus.className = 'plus';
    plus.disabled = (program?.scenes.length ?? 0) >= MAX_SCENES;
    cards.replaceChildren(...(program?.scenes.map((s, i) => card(s, i, program.current)) ?? []), plus);
    if (!program) { total.textContent = ''; return; }
    loop.checked = program.loop;
    onBeat.checked = program.onBeat;
    const sum = Math.round(program.scenes.reduce((n, s) => n + s.seconds, 0));
    total.textContent = `Gesamt ${Math.floor(sum / 60)}:${String(sum % 60).padStart(2, '0')}`;
    refreshDetail(program.scenes[program.current], program.current, program.scenes.length);
    refreshTracks(program.scenes[program.current], map.surfaces.filter((s) => s.role !== 'step'));
  }

  function refreshDetail(scene: Scene, index: number, count: number): void {
    const name = el('input', { value: scene.name, maxLength: 40, ariaLabel: 'Name der Szene' });
    name.onchange = () => { scene.name = name.value.trim() || scene.name; update(); };
    const number = (label: string, key: 'seconds' | 'fade', min: number, max: number): HTMLElement => {
      const input = el('input', { type: 'number', min: String(min), max: String(max), step: '0.5', value: String(scene[key]) });
      input.onchange = () => {
        const v = input.valueAsNumber;
        if (Number.isFinite(v)) scene[key] = Math.min(max, Math.max(min, v));
        update();
      };
      return el('label', {}, label, input);
    };
    const choice = <T extends string>(label: string, list: readonly { id: T; name: string }[], value: T, set: (v: T) => void): HTMLElement => {
      const input = el('select', {}, ...list.map((o) => el('option', { value: o.id, textContent: o.name })));
      input.value = value;
      input.onchange = () => { set(input.value as T); update(); };
      return el('label', {}, label, input);
    };
    const left = button('←', 'Szene früher', () => { moveScene(host.map(), index, index - 1); stop(); update(); });
    const right = button('→', 'Szene später', () => { moveScene(host.map(), index, index + 1); stop(); update(); });
    left.disabled = index === 0;
    right.disabled = index === count - 1;
    detail.replaceChildren(
      el('label', {}, 'Szene', name),
      number('Dauer (s)', 'seconds', 0.5, 600),
      choice<Transition>('Übergang', TRANSITIONS, scene.transition, (v) => { scene.transition = v; }),
      choice<Order>('Flächen wechseln', ORDERS, scene.order, (v) => { scene.order = v; }),
      number('Übergang (s)', 'fade', 0, 20),
      el('span', { className: 'move' }, left, right, button('✕', 'Szene löschen', () => { stop(); removeScene(host.map(), index); update(); })),
    );
  }

  function refreshTracks(scene: Scene, surfaces: Surface[]): void {
    tracks.replaceChildren(...surfaces.map((s) => {
      const part = scene.parts[s.id];
      const bar = el('div', { className: part?.visible ? 'bar' : 'bar off', title: 'Balken ziehen: wann die Fläche in dieser Szene leuchtet. Doppelklick: ganze Szene.' },
        el('i', { className: 'grip' }), el('span', { textContent: part ? effectById(part.effect).name : '' }), el('i', { className: 'grip' }));
      const lane = el('div', { className: 'lane' }, bar);
      const paint = (): void => {
        if (!part) return;
        bar.style.left = `${part.from * 100}%`;
        bar.style.width = `${(part.to - part.from) * 100}%`;
        bar.style.background = `linear-gradient(90deg, ${part.color1}88, ${part.color2}88)`;
      };
      paint();
      bar.onpointerdown = (e) => {
        if (!part || e.button !== 0) return;
        e.preventDefault();
        bar.setPointerCapture(e.pointerId);
        const width = lane.clientWidth;
        const side = [...bar.children].indexOf(e.target as Element);
        const [x, from, to] = [e.clientX, part.from, part.to];
        // Halbe Sekunden rasten ein, in kurzen Szenen Zwanzigstel.
        const step = Math.min(0.05, 0.5 / scene.seconds);
        const round = (v: number): number => Math.min(1, Math.max(0, Math.round(v / step) * step));
        let moved = false;
        bar.onpointermove = (m) => {
          const by = (m.clientX - x) / width;
          if (Math.abs(m.clientX - x) > 2) moved = true;
          if (!moved) return;
          if (side === 0) part.from = Math.min(round(from + by), part.to - step);
          else if (side === 2) part.to = Math.max(round(to + by), part.from + step);
          else {
            part.from = Math.min(round(from + by), 1 - (to - from));
            part.to = part.from + to - from;
          }
          paint();
        };
        bar.onpointerup = bar.onpointercancel = () => {
          bar.onpointermove = bar.onpointerup = bar.onpointercancel = null;
          if (moved) return host.changed();
          // Das Auswählen baut die Spuren neu auf, deshalb käme ein echter Doppelklick nie an.
          const twice = clicked.id === s.id && performance.now() - clicked.at < 400;
          clicked = { id: s.id, at: performance.now() };
          if (!twice) return host.select(s.id);
          part.from = 0;
          part.to = 1;
          update();
        };
      };
      return el('div', { className: s.id === host.selected() ? 'track on' : 'track' },
        el('button', { className: 'name', textContent: s.name, title: 'Fläche auswählen', onclick: () => host.select(s.id) }), lane);
    }), el('i', { className: 'needle' }));
  }

  function tick(beat: boolean | null): Play | null {
    const { program } = host.map();
    if (!play) return null;
    const now = wall();
    play = program ? advance(play, program, now, beat) : null;
    if (!play || !program) { refresh(); return null; }
    const scene = program.scenes[play.scene];
    const done = Math.min(1, position(play, now) / scene.seconds);
    [...cards.children].forEach((c, i) => {
      const line = c.querySelector<HTMLElement>('.done');
      c.classList.toggle('live', i === play!.scene);
      if (line) line.style.width = i === play!.scene ? `${done * 100}%` : '0';
    });
    const needle = tracks.querySelector<HTMLElement>('.needle')!;
    needle.hidden = play.scene !== program.current;
    needle.style.setProperty('--at', String(done));
    return play;
  }

  return { element, refresh, tick, toggle, stop };
}
