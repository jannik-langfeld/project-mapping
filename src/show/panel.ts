import { el } from '../dom';
import { EFFECT_GROUPS, effectById, EFFECTS, type Effect, type EffectGroup } from '../effects';
import { newId, type Surface } from '../model';
import { clock, Renderer } from '../renderer';
import { BLENDS, FONTS, lookFor, MAX_LAYERS, MAX_TEXT, MUSIC, pickLook, putLook, type Blend, type Layer, type Look } from './look';
import { allMedia, deleteMedia, readFile, saveMedia, type MediaPool } from './media';
import type { Sound } from './sound';
import { TOKENS } from './text';

/** Was die Bedienfelder der Show vom Bedienfenster brauchen. */
export interface ShowHost {
  active: () => Surface | undefined;
  chosen: () => Surface[];
  surfaces: () => Surface[];
  /** Merkt sich den Stand für Rückgängig und speichert. */
  changed: () => void;
  refresh: () => void;
  say: (text: string) => void;
  duplicate: () => void;
  media: MediaPool;
  /** Ob ein Bild noch irgendwo gebraucht wird, auch in anderen Räumen. */
  usesMedia: (id: string) => boolean;
}

export interface LookPanel {
  controls: HTMLElement;
  gallery: HTMLElement;
  refresh: () => void;
  /** Zeichnet ein Vorschaubild weiter. */
  tick: (sound: Sound | null) => void;
}

/** Rechte Seite im Show-Modus: Ebenen und Regler der gewählten Fläche, darunter die Auswahl. */
export function lookPanel(host: ShowHost): LookPanel {
  /** 0 ist das Aussehen der Fläche selbst, danach kommen ihre Ebenen. */
  let level = 0;
  let group: EffectGroup | 'all' = 'all';
  const controls = el('div', { className: 'controls' });
  const button = (textContent: string, title: string, onclick: () => void): HTMLButtonElement => el('button', { textContent, title, onclick });

  const at = (s: Surface): Look | undefined => (level ? s.layers?.[level - 1] : s);
  const targets = (): Look[] => host.chosen().flatMap((s) => at(s) ?? []);
  const nameOf = (l: Look): string =>
    l.effect === 'media' ? (l.media && host.media.get(l.media)?.name) || 'Bild oder Video' : effectById(l.effect).source === 'text' ? `„${(l.text ?? '').split('\n')[0]}“` : effectById(l.effect).name;

  // ---------- Regler ----------
  function refresh(): void {
    const s = host.active();
    if (s && level > (s.layers?.length ?? 0)) level = 0;
    const look = s && at(s);
    gallery.classList.toggle('disabled', !s);
    effects.querySelectorAll<HTMLElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.effect === look?.effect));
    refreshMedia(look);
    if (!s || !look) {
      controls.replaceChildren(el('h2', { textContent: 'Einstellungen' }), el('p', { className: 'none', textContent: 'Wähle eine Fläche aus.' }));
      return;
    }
    const effect = effectById(look.effect);
    const name = el('input', { value: s.name, maxLength: 60, ariaLabel: 'Name der Fläche' });
    name.onchange = () => { s.name = name.value.trim() || s.name; host.changed(); host.refresh(); };
    const slider = (label: string, key: 'speed' | 'scale' | 'intensity' | 'music', min: number, max: number, title = ''): HTMLLabelElement => {
      const input = el('input', { type: 'range', min: String(min), max: String(max), step: '0.05' });
      input.value = String(look[key] ?? MUSIC);
      input.oninput = () => { targets().forEach((o) => { o[key] = Number(input.value); }); };
      input.onchange = host.changed;
      return el('label', { title }, label, input);
    };
    const swatch = (label: string, key: 'color1' | 'color2'): HTMLLabelElement => {
      const input = el('input', { type: 'color', value: look[key] });
      input.oninput = () => { targets().forEach((o) => { o[key] = input.value; }); };
      input.onchange = host.changed;
      return el('label', {}, label, input);
    };
    controls.replaceChildren(
      el('h2', { textContent: 'Einstellungen' }),
      name,
      layerList(s),
      ...(level ? [blendChoice(look as Layer)] : []),
      ...(effect.source === 'text' ? textFields(look) : []),
      el('div', { className: 'swatches' }, ...(effect.source === 'media' ? [swatch('Einfärben', 'color1')] : [swatch('Farbe 1', 'color1'), swatch('Farbe 2', 'color2')])),
      slider('Tempo', 'speed', 0, 3),
      slider('Größe', 'scale', 0.3, 3),
      slider('Helligkeit', 'intensity', 0, 1.5),
      slider('Reaktion auf Musik', 'music', 0, 1, 'Wie stark Helligkeit und Bewegung dem Bass folgen, sobald links Musik läuft'),
      el('div', { className: 'row' },
        button('Duplizieren', 'Fläche kopieren (Strg+D)', host.duplicate),
        button('Look auf alle', 'Animation, Ebenen, Farben und Regler auf alle Flächen übertragen', () => {
          const all = pickLook(s);
          host.surfaces().forEach((other) => { if (other !== s) putLook(other, all); });
          host.changed();
          host.refresh();
        }),
      ),
    );
  }

  function layerList(s: Surface): HTMLElement {
    const layers = s.layers ?? [];
    const choose = (i: number) => (): void => { level = i; refresh(); };
    const act = (textContent: string, label: string, run: () => void): HTMLButtonElement =>
      el('button', { textContent, title: label, ariaLabel: label, onclick: (e) => { e.stopPropagation(); run(); host.changed(); refresh(); } });
    const rows = layers.map((l, i) => {
      const up = act('↑', 'Ebene nach oben', () => {
        layers.splice(i + 1, 0, ...layers.splice(i, 1));
        level = i + 2;
      });
      up.disabled = i === layers.length - 1;
      return el('li', { className: level === i + 1 ? 'on' : '', onclick: choose(i + 1) },
        act(l.hidden ? '○' : '●', l.hidden ? 'Ebene einblenden' : 'Ebene ausblenden', () => { if (l.hidden) delete l.hidden; else l.hidden = true; }),
        el('span', { className: 'name', textContent: nameOf(l) }),
        up,
        act('✕', 'Ebene löschen', () => {
          layers.splice(i, 1);
          if (!layers.length) delete s.layers;
          level = Math.min(level, layers.length);
        }));
    }).reverse();
    const add = button('+ Ebene', 'Noch etwas über diese Fläche legen: eine Animation, ein Bild oder Schrift', () => {
      for (const o of host.chosen()) {
        if ((o.layers?.length ?? 0) < MAX_LAYERS) (o.layers ??= []).push({ ...lookFor('sparks'), blend: 'add' });
      }
      level = s.layers?.length ?? 0;
      host.changed();
      refresh();
      host.say('Neue Ebene. Such darunter aus, was darauf zu sehen sein soll.');
    });
    add.disabled = layers.length >= MAX_LAYERS;
    return el('div', { className: 'layers' },
      el('ul', { className: 'surfaces' }, ...rows,
        el('li', { className: level ? '' : 'on', onclick: choose(0) }, el('span', { className: 'name', textContent: `${nameOf(s)}${layers.length ? ' (ganz unten)' : ''}` }))),
      add);
  }

  function blendChoice(look: Layer): HTMLElement {
    const choice = el('select', {}, ...BLENDS.map((b) => el('option', { value: b.id, textContent: b.name })));
    choice.value = look.blend;
    choice.onchange = () => { targets().forEach((o) => { (o as Layer).blend = choice.value as Blend; }); host.changed(); };
    return el('label', {}, 'Wie die Ebene wirkt', choice);
  }

  function textFields(look: Look): HTMLElement[] {
    const input = el('textarea', { value: look.text ?? '', maxLength: MAX_TEXT, rows: 2 });
    input.oninput = () => { targets().forEach((o) => { o.text = input.value; }); };
    input.onchange = () => { host.changed(); refresh(); };
    const font = el('select', {}, ...FONTS.map((f, i) => el('option', { value: String(i), textContent: f.name })));
    font.value = String(look.font ?? 0);
    font.onchange = () => { targets().forEach((o) => { o.font = Number(font.value); }); host.changed(); };
    const insert = el('div', { className: 'chips' }, ...TOKENS.map((t) => button(t.name, `Fügt ${t.token} ein`, () => {
      input.setRangeText(t.token, input.selectionStart, input.selectionEnd, 'end');
      targets().forEach((o) => { o.text = input.value; });
      host.changed();
      input.focus();
    })));
    return [el('label', {}, 'Text', input), insert, el('label', {}, 'Schriftart', font)];
  }

  // ---------- Eigene Bilder und Videos ----------
  const file = el('input', { type: 'file', accept: 'image/*,video/*', multiple: true, hidden: true });
  const shelf = el('div', { className: 'shelf' });
  file.onchange = () => { const files = [...(file.files ?? [])]; file.value = ''; void addFiles(files); };
  async function addFiles(files: File[]): Promise<void> {
    for (const f of files) {
      try {
        host.say(`„${f.name}“ wird geladen …`);
        const item = { id: newId(), name: f.name.slice(0, 60), blob: await readFile(f) };
        host.media.add(item);
        use('media', item.id);
        await saveMedia(item).catch(() => { throw new Error('Das Bild läuft jetzt, konnte aber nicht im Browser gespeichert werden. Vielleicht ist kein Platz mehr frei.'); });
        host.say(host.active() ? `„${f.name}“ ist auf der Fläche.` : `„${f.name}“ liegt bereit. Wähle eine Fläche und klicke es an.`);
      } catch (error) {
        host.say((error as Error).message);
      }
    }
    refresh();
  }
  function refreshMedia(look: Look | undefined): void {
    const items = host.media.list();
    shelf.replaceChildren(
      button('+ Bild oder Video', 'Eigene Datei vom Laptop laden, sie bleibt auf diesem Gerät', () => file.click()), file,
      ...items.map((m) => el('div', { className: look?.effect === 'media' && look.media === m.id ? 'item on' : 'item' },
        el('button', { className: 'name', textContent: `${m.blob.type.startsWith('video/') ? '▶' : '▣'} ${m.name}`, title: 'Auf die gewählte Fläche legen', onclick: () => use('media', m.id) }),
        el('button', { textContent: '✕', title: 'Aus der Sammlung löschen', ariaLabel: `${m.name} löschen`, onclick: () => {
          if (host.usesMedia(m.id) && !confirm(`„${m.name}“ wird noch auf einer Fläche gezeigt. Trotzdem löschen?`)) return;
          host.media.remove(m.id);
          void deleteMedia(m.id).catch(() => undefined);
          refresh();
        } }))),
    );
  }
  void allMedia().then((files) => { files.forEach((f) => { if (!host.media.get(f.id)) host.media.add(f); }); refresh(); }).catch(() => undefined);

  // ---------- Auswahl ----------
  function use(effect: string, media?: string): void {
    const list = targets();
    if (!list.length) { if (!media) host.say('Zeichne oder wähle zuerst eine Fläche.'); return; }
    for (const o of list) {
      const { speed, scale, intensity, text } = o;
      Object.assign(o, lookFor(effect), { speed, scale, intensity }, text === undefined ? {} : { text }, media ? { media, scale: 1 } : {});
      // Schrift soll das Bild darunter nicht verdecken, aber gut lesbar bleiben.
      if ('blend' in o && effectById(effect).source && (o as Layer).blend === 'add') (o as Layer).blend = 'over';
    }
    host.changed();
    host.refresh();
  }
  const chips = el('div', { className: 'chips' });
  const effects = el('div', { className: 'effects' });
  const gallery = el('div', { className: 'gallery' }, chips, shelf, effects);
  const thumbCanvas = el('canvas', { width: 176, height: 99 });
  const renderer = new Renderer(thumbCanvas);
  let over: string | null = null;
  const thumbs = EFFECTS.map((e: Effect) => {
    const preview = el('canvas', { width: 176, height: 99 });
    const surface: Surface = {
      ...lookFor(e.id), id: e.id, name: '', kind: 'quad', role: 'deco', visible: true, seed: 7,
      points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
      scale: e.source ? 1 : e.group === 'music' ? 1.6 : 2.2, music: 0, ...(e.source === 'text' ? { text: 'Text' } : {}),
    };
    const b = el('button', { onclick: () => { if (e.source === 'media' && !host.media.list().length) file.click(); else use(e.id, e.source === 'media' ? host.media.list()[0].id : undefined); } }, preview, e.name);
    b.onpointerenter = () => { over = e.id; };
    b.onpointerleave = () => { over = null; };
    b.dataset.effect = e.id;
    effects.append(b);
    const ctx = preview.getContext('2d')!;
    if (e.source === 'media') {
      ctx.fillStyle = '#9aa2b1';
      ctx.font = '44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▣ ▶', 88, 66);
    }
    return { effect: e, surface, button: b, ctx };
  });
  function filter(id: EffectGroup | 'all'): void {
    group = id;
    [...chips.children].forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.group === id));
    thumbs.forEach((t) => { t.button.hidden = !(id === 'all' || t.effect.group === id); });
    shelf.hidden = id !== 'own' && id !== 'all';
  }
  for (const g of [{ id: 'all' as const, name: 'Alle' }, ...EFFECT_GROUPS]) {
    const chip = button(g.name, `Nur „${g.name}“ zeigen`, () => filter(g.id));
    chip.dataset.group = g.id;
    chips.append(chip);
  }
  filter(group);

  let next = 0;
  let turn = 0;
  function tick(sound: Sound | null): void {
    // Unter dem Mauszeiger läuft die Vorschau flüssig, die übrigen reihum.
    if (turn++ % 2 && !over) return;
    const list = thumbs.filter((t) => !t.button.hidden && t.effect.id !== 'media');
    const t = (turn % 4 && thumbs.find((o) => o.effect.id === over)) || list[next++ % list.length];
    if (!t) return;
    renderer.draw([t.surface], 16 / 9, clock(), sound);
    t.ctx.drawImage(thumbCanvas, 0, 0);
  }

  return { controls, gallery, refresh, tick };
}
