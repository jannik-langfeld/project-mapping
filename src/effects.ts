import { MORE } from './show/animations';

export type EffectGroup = 'light' | 'nature' | 'pattern' | 'life' | 'space' | 'music' | 'own' | 'tool';
export const EFFECT_GROUPS: { id: EffectGroup; name: string }[] = [
  { id: 'light', name: 'Licht' },
  { id: 'nature', name: 'Natur' },
  { id: 'pattern', name: 'Muster' },
  { id: 'life', name: 'Wesen' },
  { id: 'space', name: 'Räume' },
  { id: 'music', name: 'Musik' },
  { id: 'own', name: 'Eigenes' },
  { id: 'tool', name: 'Einrichten' },
];

export interface Effect {
  id: string;
  name: string;
  group: EffectGroup;
  colors: [string, string];
  /** Hilfsmittel zum Einrichten, keine Animation. */
  tool?: boolean;
  /** Braucht ein Bild, ein Video oder einen Text; liegt als `uTex` bereit, `alpha` trägt die Deckkraft. */
  source?: 'media' | 'text';
  /**
   * GLSL-Rumpf von `vec3 fx()`. Verfügbar sind:
   * uv (0..1, y nach unten), q (Pixel auf der Fläche, mit Größe skaliert), sz (Größe in q),
   * d (Abstand zum Rand in Pixeln), per/total (Position auf dem Rand und Umfang),
   * t (Zeit mit Tempo), c1/c2 (Farben), S (Größe), seed, dazu die Musik: band(0..1) von tief bis hoch,
   * uBass, uBeat (klingt nach jedem Schlag ab) und uBeats (zählt Schläge).
   */
  glsl: string;
}

const FIRST: Effect[] = [
  {
    id: 'neon',
    name: 'Neonrahmen',
    group: 'light',
    colors: ['#ff2bd6', '#22e0ff'],
    glsl: `
      float w = 7. * S;
      float core = exp(-pow((d - w * 1.6) / (w * .55), 2.));
      float glow = exp(-abs(d - w * 1.6) / (w * 4.));
      vec3 c = mix(c1, c2, .5 + .5 * sin(per / total * TAU * 2. - t * 1.2));
      float flicker = .9 + .1 * sin(t * 9. + seed) * step(.8, noise(vec2(t * 2., seed)));
      return (c * glow * .9 + (c * .4 + .6) * core) * flicker;`,
  },
  {
    id: 'runner',
    name: 'Lauflicht',
    group: 'light',
    colors: ['#ffd23c', '#ff4d00'],
    glsl: `
      float n = max(1., floor(total / (320. * S)));
      float x = fract(per / total * n - t * .35);
      float band = exp(-pow((d - 9. * S) / (6. * S), 2.));
      float halo = exp(-d / (30. * S));
      return mix(c2, c1, x) * pow(x, 4.) * (band + halo * .35) + vec3(1.) * band * smoothstep(.96, 1., x);`,
  },
  {
    id: 'rain',
    name: 'Regen',
    group: 'nature',
    colors: ['#7fc8ff', '#123a7a'],
    glsl: `
      vec3 col = c2 * .16 * (1. - uv.y);
      for (float i = 0.; i < 3.; i++) {
        float cw = 16. + i * 9.;
        float id = floor(q.x / cw) + i * 71.;
        float h = hash(id + floor(seed));
        float fall = fract(q.y / (260. + 90. * i) - t * (.9 + .5 * h) + h * 7.);
        float x = abs(fract(q.x / cw) - .5) * cw;
        col += c1 * smoothstep(1.6, .2, x) * pow(fall, 7.) * (.9 - i * .2);
      }
      float cell = floor(q.x / 70.);
      float ph = t * 1.3 + hash(cell + seed);
      vec2 o = vec2((fract(q.x / 70.) - .5) * 70. + (hash(cell + floor(ph)) - .5) * 24., (sz.y - q.y - 4.) * 2.6);
      float r = fract(ph) * 30.;
      col += c1 * smoothstep(3., 0., abs(length(o) - r)) * (1. - fract(ph));
      return col;`,
  },
  {
    id: 'fire',
    name: 'Feuer',
    group: 'nature',
    colors: ['#ffb300', '#e01800'],
    glsl: `
      float y = (sz.y - q.y) / min(sz.y, 420.);
      vec2 p = q / 90.;
      float n = fbm(vec2(p.x, p.y + t * 2.2) + fbm(p * .7 + vec2(0., t)) * 1.2);
      float f = clamp(n * 1.9 - y * 1.05 + .12, 0., 1.);
      vec3 col = mix(vec3(0.), c2, smoothstep(.12, .45, f));
      col = mix(col, c1, smoothstep(.4, .75, f));
      return mix(col, vec3(1., .96, .8), smoothstep(.78, 1., f));`,
  },
  {
    id: 'aquarium',
    name: 'Aquarium',
    group: 'life',
    colors: ['#ff8a3c', '#0a6fb8'],
    glsl: `
      vec3 col = c2 * mix(.75, .22, uv.y);
      vec2 p = q / 70.;
      float ca = 0.;
      for (float i = 1.; i < 4.; i++) {
        p += vec2(sin(p.y * 1.3 + t * .6 * i), cos(p.x * 1.2 - t * .5)) * .6;
        ca += abs(sin(p.x) * sin(p.y));
      }
      col += c2 * pow(1. - ca / 3., 5.) * 3. * (1. - uv.y * .7);
      for (float i = 0.; i < 6.; i++) {
        float h = hash(i + floor(seed) + 3.);
        float L = 22. + 22. * hash(i * 5. + 1.);
        float dir = h > .5 ? 1. : -1.;
        float run = sz.x + L * 6.;
        float x = mod(t * (30. + 40. * h) + h * run * 3., run) - L * 3.;
        if (dir < 0.) x = sz.x - x;
        float y = sz.y * (.14 + .7 * fract(h * 7.3 + i * .17)) + sin(t * 1.4 + i * 2.) * 10.;
        vec2 f = (q - vec2(x, y)) * vec2(dir, 1.) / L;
        float wag = sin(t * 9. + i) * .22;
        float body = length(f * vec2(1., 1.9)) - 1.;
        vec2 g = f + vec2(1.35, 0.);
        g.y -= wag * (.5 - g.x);
        float tail = max(abs(g.y) - (.12 + max(0., .35 - g.x) * .75), abs(g.x) - .48);
        float m = smoothstep(.06, -.06, min(body, tail));
        vec3 fc = mix(c1, vec3(1.), step(.55, sin(f.x * 7. + 1.)) * .55);
        fc = mix(fc, vec3(0.), smoothstep(.15, .1, length(f - vec2(.55, -.12))));
        col = mix(col, fc, m);
      }
      vec2 bp = vec2(q.x, q.y + t * 60.) / 54.;
      vec2 bi = floor(bp);
      float bh = hash(bi.x * 13.1 + bi.y * 7.7);
      float b = length(fract(bp) - .5 - vec2(sin(t * 2. + bh * 9.) * .15, 0.));
      col += vec3(.7, .9, 1.) * smoothstep(.035, 0., abs(b - .06 - bh * .1)) * step(.86, bh);
      return col;`,
  },
  {
    id: 'vines',
    name: 'Ranken',
    group: 'nature',
    colors: ['#58e04a', '#ff5fa8'],
    glsl: `
      vec3 col = vec3(0.);
      float gap = 95.;
      float cycle = mod(t * .09 + hash(floor(seed)) * .15, 1.);
      float grow = smoothstep(0., .5, cycle) * (1. - smoothstep(.93, 1., cycle));
      float base = floor(q.x / gap);
      for (float k = -1.; k <= 1.; k++) {
        float id = base + k;
        float h = hash(id + floor(seed));
        float up = sz.y - q.y;
        float len = sz.y * (.55 + .5 * h) * grow;
        float sway = sin(t * .8 + up / 90. + h * 9.) * 5. * up / sz.y;
        float cx = (id + .5 + (h - .5) * .5) * gap + sin(up / 38. + h * 20.) * 13. + sway;
        float on = smoothstep(len, len - 12., up);
        float stem = abs(q.x - cx) - 3.4 * (1. - .5 * up / max(sz.y, 1.));
        col = mix(col, c1 * .55, smoothstep(1.2, -1.2, stem) * on);
        for (float j = -1.; j <= 1.; j++) {
          float li = floor(up / 34.) + j;
          if (li < 0.) continue;
          float ly = (li + .5) * 34.;
          float lx = (id + .5 + (h - .5) * .5) * gap + sin(ly / 38. + h * 20.) * 13. + sway;
          float side = mod(li, 2.) * 2. - 1.;
          float open = smoothstep(0., 60., len - ly);
          vec2 l = vec2((q.x - lx) * side, up - ly);
          l = rot(.5) * l;
          float r = 24. * open + .001;
          float leaf = abs(l.y) - 9. * open * sqrt(max(0., 1. - pow(l.x / r * 2. - 1., 2.)));
          float in1 = step(0., l.x) * step(l.x, r) * smoothstep(1.2, -1.2, leaf) * step(.02, open);
          col = mix(col, c1 * (.65 + .5 * l.x / r) * (1. - .35 * smoothstep(1.5, 0., abs(l.y))), in1);
          if (hash(li * 3.7 + id) > .78) {
            vec2 b = vec2(q.x - lx, up - ly);
            float a = atan(b.y, b.x) + sin(t + li) * .2;
            float pr = 13. * open * (.65 + .35 * cos(a * 5.));
            col = mix(col, c2, smoothstep(1., -1., length(b) - pr) * step(.02, open));
            col = mix(col, vec3(1., .9, .4), smoothstep(1., -1., length(b) - 3.5 * open) * step(.02, open));
          }
        }
      }
      return col;`,
  },
  {
    id: 'kaleido',
    name: 'Kaleidoskop',
    group: 'pattern',
    colors: ['#ff3d81', '#3df0ff'],
    glsl: `
      vec2 p = (q - sz * .5) / 190.;
      float a = atan(p.y, p.x) + t * .12;
      float r = length(p);
      float seg = TAU / 8.;
      a = abs(mod(a, seg) - seg * .5);
      p = r * vec2(cos(a), sin(a));
      vec3 col = vec3(0.);
      for (float i = 0.; i < 4.; i++) {
        p = abs(p * 1.35) - vec2(.52 + .1 * sin(t * .4), .28);
        p = rot(.55 + t * .07) * p;
        float l = abs(sin(length(p) * 6. - t * 1.5 + i)) / 6.;
        col += mix(c1, c2, .5 + .5 * sin(r * 4. - t + i * 1.7)) * pow(.022 / max(l, .004), 1.15);
      }
      return min(col * .8, vec3(1.15));`,
  },
  {
    id: 'waves',
    name: 'Wellen',
    group: 'pattern',
    colors: ['#00ffb3', '#5a2bff'],
    glsl: `
      vec3 col = vec3(0.);
      for (float i = 0.; i < 9.; i++) {
        float f = i / 8.;
        float y = sz.y * (.12 + .76 * f);
        y += sin(q.x / 120. + t * 1.1 + i * .55) * 24. + sin(q.x / 47. - t * .8 + i * 1.3) * 9.;
        float e = abs(q.y - y);
        col += mix(c1, c2, f) * (exp(-e / 2.) + exp(-e / 16.) * .3);
      }
      return col;`,
  },
  {
    id: 'space',
    name: 'Fenster ins All',
    group: 'space',
    colors: ['#b48cff', '#1b2a8f'],
    glsl: `
      vec2 p = (q - sz * .5) / 260.;
      float n = fbm(p * 1.6 + vec2(t * .03, seed));
      vec3 col = c2 * pow(n, 2.) * 1.3 + c1 * pow(fbm(p * 2.3 - t * .02 + 9.), 4.) * 1.6;
      for (float i = 0.; i < 5.; i++) {
        float z = fract(i / 5. + t * .06);
        vec2 g = p * mix(9., .8, z) + i * 17.3;
        vec2 id = floor(g);
        float h = hash(id.x * 12.7 + id.y * 78.1);
        vec2 o = fract(g) - .5 - (vec2(h, fract(h * 31.)) - .5) * .7;
        float fade = smoothstep(0., .25, z) * smoothstep(1., .8, z);
        col += mix(vec3(1.), c1, fract(h * 9.)) * step(.55, h) * fade * .0035 / (dot(o, o) + .0012) * smoothstep(.5, .1, length(o));
      }
      float frame = smoothstep(16., 6., d);
      return mix(col, vec3(0.), frame);`,
  },
  {
    id: 'bricks',
    name: 'Wand bröckelt',
    group: 'space',
    colors: ['#b5532f', '#ffd66b'],
    glsl: `
      vec2 b = vec2(74., 34.);
      vec2 g = q / b;
      g.x += mod(floor(g.y), 2.) * .5;
      vec2 id = floor(g);
      float h = hash(id.x * 3.1 + id.y * 17.7 + floor(seed));
      float gone = smoothstep(.15, .75, sin(t * .45 + fbm(id * .23 + seed) * 11.) + h * .35);
      vec2 f = fract(g) - .5;
      f.y -= gone * gone * .9;
      f = rot(gone * (h - .5) * 1.6) * f;
      vec2 e = abs(f) * b - b * .5 * (1. - gone * .45) + 2.5;
      float m = smoothstep(1., -1., max(e.x, e.y)) * (1. - smoothstep(.85, 1., gone));
      vec3 behind = c2 * (.25 + .9 * pow(fbm(q / 80. + vec2(t * .3, -t * .2)), 1.5));
      vec3 brick = c1 * (.45 + .4 * h) * (.75 + .5 * noise(q / 6.)) * (1. - f.y * .35);
      float mortar = 1. - smoothstep(.0, .3, gone);
      return mix(mix(behind, c1 * .13, mortar), brick, m);`,
  },
  {
    id: 'critters',
    name: 'Kleine Wesen',
    group: 'life',
    colors: ['#ffcf4a', '#4affc3'],
    glsl: `
      vec3 col = vec3(0.);
      float R = min(30., sz.y * .3);
      for (float i = 0.; i < 6.; i++) {
        if (i * R * 5. > sz.x) break;
        float h = hash(i * 4.3 + floor(seed) + 1.);
        float span = max(1., sz.x - R * 2.6);
        float w = t * (22. + 30. * h) / span + h * 5.;
        float tri = abs(fract(w * .5) * 2. - 1.);
        float dir = fract(w * .5) < .5 ? -1. : 1.;
        float rest = step(.72, noise(vec2(t * .25, i * 9. + seed)));
        float hop = abs(sin(t * (4. + h * 2.) + i)) * R * .55 * (1. - rest);
        float r = R * (.65 + .35 * hash(i + 8.));
        vec2 c = vec2(R * 1.3 + tri * span, sz.y - r * 1.15 - hop);
        vec2 p = (q - c) / r;
        p.y *= 1. + .12 * sin(t * 8. + i) * (1. - rest);
        vec3 bc = mix(c1, c2, fract(h * 7.));
        float legs = min(length(vec2(p.x - .35, max(0., abs(p.y - 1.) - .12))), length(vec2(p.x + .35, max(0., abs(p.y - 1.) - .12)))) - .1;
        float ears = min(length((p - vec2(.45, -.95)) * vec2(1.6, 1.)), length((p + vec2(.45, .95)) * vec2(1.6, 1.))) - .32;
        float body = min(min(length(p) - 1., legs), ears);
        col = mix(col, bc * (.95 - .3 * p.y), smoothstep(.06, -.06, body));
        vec2 e = vec2(abs(p.x - dir * .2) - .3, p.y + .15);
        float blink = step(.04, fract(t * .23 + h));
        e.y /= mix(.12, 1., blink);
        col = mix(col, vec3(1.), smoothstep(.05, -.05, length(e) - .24) * step(length(p), 1.));
        vec2 pu = vec2(p.x - dir * .28, p.y + .15);
        pu.x = abs(pu.x + dir * .08) - .3;
        col = mix(col, vec3(.05), smoothstep(.05, -.05, length(pu) - .12) * blink * step(length(p), 1.));
        float mouth = abs(length(p - vec2(dir * .2, .22)) - .2) - .035;
        col = mix(col, vec3(.1), smoothstep(.04, -.04, mouth) * step(.24, p.y));
      }
      return col;`,
  },
  {
    id: 'sparks',
    name: 'Funkenregen',
    group: 'light',
    colors: ['#ffe9a0', '#ff7a1a'],
    glsl: `
      vec3 col = c2 * exp(-q.y / 5.) * (1. + .5 * noise(vec2(q.x / 20., t * 8.)));
      float H = min(sz.y, 420.);
      for (float i = 0.; i < 4.; i++) {
        float cw = 30. + i * 7.;
        float id = floor(q.x / cw);
        float h = hash(id * 1.7 + i * 31. + floor(seed));
        float ph = t * (.45 + .4 * h) + h * 11.;
        float k = fract(ph);
        float h2 = hash(id + floor(ph) * 3.3 + i);
        vec2 c = vec2((id + .25 + .5 * h2) * cw + (h2 - .5) * 14. * k, k * k * H);
        vec2 p = q - c;
        p.y *= p.y < 0. ? .22 : 1.;
        float tw = .6 + .4 * sin(t * 30. + h * 40.);
        col += mix(c1, c2, k) * (1. - k) * tw * 5. / (dot(p, p) * .5 + 4.) * smoothstep(cw * .5, cw * .2, abs(p.x));
      }
      return col;`,
  },
];

const TOOLS: Effect[] = [
  {
    id: 'solid',
    name: 'Vollfarbe',
    group: 'tool',
    colors: ['#ffffff', '#ffffff'],
    tool: true,
    glsl: `return c1;`,
  },
  {
    id: 'grid',
    name: 'Testraster',
    group: 'tool',
    colors: ['#ffffff', '#00d0ff'],
    tool: true,
    glsl: `
      vec2 g = abs(fract(uv * 8. - .5) - .5) * uSz / 8.;
      float l = smoothstep(2., .8, min(g.x, g.y));
      float x = smoothstep(3., 1., abs(uv.x - uv.y) * min(uSz.x, uSz.y) * .7) + smoothstep(3., 1., abs(uv.x + uv.y - 1.) * min(uSz.x, uSz.y) * .7);
      return c1 * l * .8 + c2 * min(x, 1.) * .8 + c1 * smoothstep(7., 5., d);`,
  },
];

export const EFFECTS: Effect[] = [...FIRST, ...MORE, ...TOOLS];
/** Was sich zufällig verteilen lässt, also ohne eigene Inhalte und ohne Hilfsmittel. */
export const ANIMATIONS = EFFECTS.filter((e) => !e.tool && !e.source);


export const effectById = (id: string): Effect => EFFECTS.find((e) => e.id === id) ?? EFFECTS[0];

export interface Mood {
  name: string;
  effects: string[];
  palettes: [string, string][];
}

export const MOODS: Mood[] = [
  {
    name: 'Dschungel',
    effects: ['vines', 'rain', 'critters', 'aquarium', 'vines'],
    palettes: [['#58e04a', '#ff5fa8'], ['#7fffd0', '#0f5a3c'], ['#ffcf4a', '#7dff5a'], ['#ff8a3c', '#0a8f8f']],
  },
  {
    name: 'Neonstadt',
    effects: ['neon', 'runner', 'kaleido', 'waves', 'neon'],
    palettes: [['#ff2bd6', '#22e0ff'], ['#ffe14a', '#ff2b6b'], ['#22e0ff', '#7a2bff'], ['#39ff88', '#ff2bd6']],
  },
  {
    name: 'Weltall',
    effects: ['space', 'space', 'waves', 'neon', 'critters'],
    palettes: [['#b48cff', '#1b2a8f'], ['#7fd4ff', '#5a1b8f'], ['#ffffff', '#4a6bff'], ['#8affc9', '#b48cff']],
  },
  {
    name: 'Vulkan',
    effects: ['fire', 'sparks', 'bricks', 'fire', 'runner'],
    palettes: [['#ffb300', '#e01800'], ['#ffe9a0', '#ff7a1a'], ['#8f3a22', '#ff9a2b'], ['#ffd23c', '#ff3000']],
  },
  {
    name: 'Tiefsee',
    effects: ['water', 'jelly', 'aquarium', 'water', 'eyes'],
    palettes: [['#8ff4ff', '#0b5fa8'], ['#ff7ad9', '#4a6bff'], ['#ff8a3c', '#0a6fb8'], ['#7dffea', '#123a9a']],
  },
  {
    name: 'Winternacht',
    effects: ['snow', 'aurora', 'snow', 'breathe', 'aurora'],
    palettes: [['#ffffff', '#5f8fd0'], ['#3dffb0', '#7a4bff'], ['#e6f4ff', '#3a6ab8'], ['#ffcf8a', '#a8481f']],
  },
  {
    name: 'Party',
    effects: ['bars', 'floor', 'laser', 'rings', 'disco', 'scope'],
    palettes: [['#ff2bd6', '#22e0ff'], ['#ffe14a', '#ff2b6b'], ['#39ff88', '#7a2bff'], ['#ff8a3c', '#3dff9a']],
  },
  {
    name: 'Spuk',
    effects: ['ghosts', 'eyes', 'storm', 'lightning', 'portal'],
    palettes: [['#e6f4ff', '#6a4bff'], ['#ffd83c', '#ff3b1f'], ['#cfe4ff', '#5a5bff'], ['#8affc9', '#3a1f7a']],
  },
  {
    name: 'Silvester',
    effects: ['fireworks', 'fireworks', 'sparks', 'disco', 'runner'],
    palettes: [['#ffd23c', '#ff3d81'], ['#7fd4ff', '#ffffff'], ['#ffe9a0', '#ff7a1a'], ['#39ff88', '#ffd23c']],
  },
  {
    name: 'Kaminabend',
    effects: ['fire', 'breathe', 'fireflies', 'lavalamp', 'leaves'],
    palettes: [['#ffb36b', '#b3307a'], ['#ffb300', '#e01800'], ['#e8ff5a', '#2f7a3a'], ['#ff8a1f', '#c4261d']],
  },
];
