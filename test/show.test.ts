import { describe, expect, it } from 'vitest';
import { ANIMATIONS, EFFECTS, MOODS } from '../src/effects';
import { createSurface, emptyMap, parseMap, type RoomMap } from '../src/model';
import { fit, landmarks, moveMap } from '../src/show/align';
import { lookFor, putLook } from '../src/show/look';
import { addScene, advance, moveScene, openScene, picture, presence, removeScene, syncProgram, type Play } from '../src/show/program';
import { BANDS, Listener } from '../src/show/sound';
import { fill } from '../src/show/text';

const box = (x: number, y: number, w = 0.2, h = 0.2) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
function room(): RoomMap {
  const map = emptyMap();
  map.surfaces.push(createSurface('quad', box(0.1, 0.1), []), createSurface('quad', box(0.6, 0.5), []));
  map.surfaces[0].effect = 'fire';
  return map;
}
function twoScenes(): RoomMap {
  const map = room();
  addScene(map);
  addScene(map);
  map.surfaces[0].effect = 'snow';
  map.surfaces[0].layers = [{ ...lookFor('text'), text: 'Hi', blend: 'mask' }];
  syncProgram(map);
  return map;
}

describe('Animationen', () => {
  it('haben eindeutige Kennungen, und Stimmungen nennen nur vorhandene', () => {
    expect(new Set(EFFECTS.map((e) => e.id)).size).toBe(EFFECTS.length);
    expect(ANIMATIONS.length).toBeGreaterThanOrEqual(40);
    MOODS.flatMap((m) => m.effects).forEach((id) => expect(ANIMATIONS.some((e) => e.id === id), id).toBe(true));
  });
});

describe('Programm', () => {
  it('ändert nur die offene Szene', () => {
    const map = twoScenes();
    const id = map.surfaces[0].id;
    expect(map.program!.scenes.map((s) => s.parts[id].effect)).toEqual(['fire', 'snow']);
    openScene(map, 0);
    expect(map.surfaces[0]).toMatchObject({ effect: 'fire' });
    expect(map.surfaces[0].layers).toBeUndefined();
    openScene(map, 1);
    expect(map.surfaces[0].layers![0].text).toBe('Hi');
  });

  it('nimmt neue Flächen in alle Szenen auf und vergisst gelöschte', () => {
    const map = twoScenes();
    const gone = map.surfaces.pop()!;
    map.surfaces.push(createSurface('quad', box(0.4, 0.4), []));
    syncProgram(map);
    for (const s of map.program!.scenes) {
      expect(s.parts[gone.id]).toBeUndefined();
      expect(s.parts[map.surfaces[1].id]).toBeDefined();
    }
  });

  it('bleibt beim Verschieben und Löschen auf der offenen Szene', () => {
    const map = twoScenes();
    const open = map.program!.scenes[1];
    moveScene(map, 1, 0);
    expect(map.program!.scenes[map.program!.current]).toBe(open);
    removeScene(map, 1);
    expect(map.program!.scenes).toEqual([open]);
    removeScene(map, 0);
    expect(map.program).toBeUndefined();
  });

  it('läuft weiter, holt lange Lücken auf und endet ohne Endlos', () => {
    const { program } = twoScenes();
    const start: Play = { scene: 0, from: null, since: 100, paused: null };
    expect(advance(start, program!, 109, null)).toBe(start);
    expect(advance(start, program!, 111, null)).toMatchObject({ scene: 1, since: 110 });
    expect(advance(start, program!, 145, null)).toMatchObject({ scene: 0, since: 140 });
    expect(advance({ ...start, paused: 3 }, program!, 500, null)).toMatchObject({ scene: 0, paused: 3 });
    program!.loop = false;
    expect(advance(start, program!, 121, null)).toBeNull();
  });

  it('wartet im Takt auf den Schlag, aber nicht ewig', () => {
    const { program } = twoScenes();
    program!.onBeat = true;
    const start: Play = { scene: 0, from: null, since: 100, paused: null };
    expect(advance(start, program!, 111, false)!.scene).toBe(0);
    expect(advance(start, program!, 111, true)).toMatchObject({ scene: 1, since: 111 });
    expect(advance(start, program!, 112.1, false)).toMatchObject({ scene: 1, since: 112.1 });
    expect(advance(start, program!, 111, null)!.scene).toBe(1);
  });

  it('wechselt die Flächen auf Wunsch nacheinander', () => {
    const map = twoScenes();
    const scene = map.program!.scenes[1];
    scene.order = 'right';
    scene.fade = 4;
    const play: Play = { scene: 1, from: { scene: 0, at: 10 }, since: 100, paused: null };
    const { change, now } = picture(map.surfaces, map.program!, play, 101.6);
    expect(now[0].surface.effect).toBe('snow');
    expect(change!.before[0].surface.effect).toBe('fire');
    expect(change!.done.get(map.surfaces[0].id)).toBeCloseTo(1);
    expect(change!.done.get(map.surfaces[1].id)).toBe(0);
    expect(picture(map.surfaces, map.program!, play, 105).change).toBeNull();
  });

  it('lässt Flächen erst zu ihrem Einsatz leuchten', () => {
    const map = twoScenes();
    const part = { ...map.program!.scenes[0].parts[map.surfaces[0].id], from: 0.5, to: 0.8 };
    expect([1, 5.4, 6.5, 9].map((t) => presence(part, 10, t))).toEqual([0, 1, 1, 0]);
  });

  it('übersteht Sichern und Öffnen und verwirft Unsinn', () => {
    const map = twoScenes();
    const loaded = parseMap(JSON.parse(JSON.stringify(map)));
    expect(Object.keys(loaded.program!.scenes[1].parts)).toEqual(loaded.surfaces.map((s) => s.id));
    expect(loaded.program!.scenes[1].parts[loaded.surfaces[0].id]).toEqual(map.program!.scenes[1].parts[map.surfaces[0].id]);
    expect(loaded.surfaces[0].layers).toEqual(map.surfaces[0].layers);
    const odd = parseMap({ ...map, program: { scenes: [null, { seconds: -5, transition: 'x', parts: { nix: {}, [map.surfaces[0].id]: { effect: 'gibtsnicht', from: 3, layers: 'a' } } }], current: 99 } });
    expect(odd.program).toMatchObject({ current: 0, scenes: [{ seconds: 0.5, transition: 'fade' }] });
    expect(parseMap({ ...map, program: { scenes: [] } }).program).toBeUndefined();
  });

  it('lässt beim Übertragen eines Looks nichts Altes stehen', () => {
    const map = twoScenes();
    putLook(map.surfaces[0], { ...map.surfaces[1], layers: undefined });
    expect(map.surfaces[0].layers).toBeUndefined();
  });
});

describe('Raum neu anpassen', () => {
  const from = [{ x: 0.1, y: 0.1 }, { x: 0.8, y: 0.15 }, { x: 0.9, y: 0.9 }, { x: 0.15, y: 0.8 }];
  const to = [{ x: 0.2, y: 0.15 }, { x: 0.85, y: 0.1 }, { x: 0.8, y: 0.8 }, { x: 0.25, y: 0.85 }];

  it('legt jede gesetzte Marke genau auf ihr Ziel, egal wie viele es sind', () => {
    for (const set of [[0], [2], [1, 3], [0, 1, 3], [0, 1, 2, 3]]) {
      const move = fit(from, to.map((p, i) => (set.includes(i) ? p : null)), 16 / 9);
      for (const i of set) {
        expect(move(from[i]).x).toBeCloseTo(to[i].x, 6);
        expect(move(from[i]).y).toBeCloseTo(to[i].y, 6);
      }
    }
  });

  it('findet vier weit entfernte Ecken und verschiebt auch das Level', () => {
    const map = room();
    const marks = landmarks(map);
    expect(marks).toHaveLength(4);
    expect(marks).toContainEqual({ x: 0.1, y: 0.1 });
    expect(marks).toContainEqual({ x: 0.8, y: 0.7 });
    const moved = moveMap(map, (p) => ({ x: p.x + 0.05, y: p.y }));
    expect(moved.surfaces[1].points[0].x).toBeCloseTo(0.65);
    expect(moved.field).toEqual(map.field);
    expect(moved.panels.score.x).toBeCloseTo(0.55);
    expect(landmarks(emptyMap())).toEqual([]);
  });
});

describe('Musik und Text', () => {
  it('zählt die Schläge eines Takts mit 120 Schlägen je Minute, laut wie leise', () => {
    for (const loud of [0.9, 0.3]) {
      const ear = new Listener();
      for (let i = 0; i < 60 * 10; i++) {
        const k = (i / 60) % 0.5;
        ear.hear(Array.from({ length: BANDS }, (_, b) => loud * (b < 3 ? Math.exp(-k * 9) : 0.3)), 1 / 60);
      }
      expect(Math.abs(ear.sound.beats - 20)).toBeLessThanOrEqual(1);
    }
    const quiet = new Listener();
    for (let i = 0; i < 300; i++) quiet.hear(Array<number>(BANDS).fill(0.01), 1 / 60);
    expect(quiet.sound.beats).toBe(0);
  });

  it('füllt Uhrzeit und Countdown ein', () => {
    const now = new Date(2026, 11, 31, 23, 58, 30);
    expect(fill('{uhr} noch {neujahr}', now)).toBe('23:58 noch 1:30');
    expect(fill('{bis 23:59}', now)).toBe('30');
    expect(fill('{bis 20:00}', now)).toBe('20:01:30');
    expect(fill('{neujahr}', new Date(2027, 0, 1, 0, 5))).toBe('Frohes neues Jahr!');
    expect(fill('{quatsch}', now)).toBe('{quatsch}');
  });
});
