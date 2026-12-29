import type { Effect } from '../effects';

/** Die große Auswahl. Regeln für den `glsl`-Rumpf stehen am Interface `Effect`. */
export const MORE: Effect[] = [
  // ---------- Licht ----------
  {
    id: 'laser',
    name: 'Laserfächer',
    group: 'light',
    colors: ['#39ff88', '#22a0ff'],
    glsl: `
      vec3 col = vec3(0.);
      for (float i = 0.; i < 2.; i++) {
        vec2 p = q - vec2(sz.x * (.2 + .6 * i), sz.y + 20.);
        float a = atan(p.x, -p.y) + sin(t * .7 + i * 2.) * .5;
        float fan = abs(fract(a * 5.) - .5) / 5. * length(p);
        float haze = .55 + .6 * fbm(q / 90. + vec2(t * .4, i * 9.));
        col += mix(c1, c2, i) * (exp(-fan / 1.6) + exp(-fan / 14.) * .3) * haze * step(abs(a), 1.15);
      }
      return col;`,
  },
  {
    id: 'lightning',
    name: 'Blitze',
    group: 'light',
    colors: ['#cfe4ff', '#5a5bff'],
    glsl: `
      vec3 col = c2 * .06 * fbm(q / 130. + t * .2);
      for (float i = 0.; i < 3.; i++) {
        float ph = t * .9 + i * .37;
        float n = floor(ph) + i * 19. + floor(seed);
        float life = fract(ph);
        float show = step(.2, hash(n)) * exp(-life * 3.2) * (.65 + .35 * sin(life * 70.));
        float x = sz.x * (.15 + .7 * hash(n + 3.));
        x += (fbm(vec2(q.y / 70., n)) - .5) * 190. + (noise(vec2(q.y / 11., n)) - .5) * 22.;
        float e = abs(q.x - x);
        float side = abs(q.x - x - (q.y - sz.y * .4) * (hash(n + 7.) - .5) * 1.6 - (noise(vec2(q.y / 15., n + 5.)) - .5) * 26.);
        col += (mix(c1, vec3(1.), .5) * exp(-e / 2.2) + c2 * exp(-e / 34.) * .8) * show;
        col += c1 * exp(-side / 1.6) * show * step(sz.y * .4, q.y) * smoothstep(sz.y, sz.y * .5, q.y);
        col += c2 * show * .12;
      }
      return col;`,
  },
  {
    id: 'disco',
    name: 'Discokugel',
    group: 'light',
    colors: ['#ff4fd8', '#4fd8ff'],
    glsl: `
      vec3 col = vec3(0.);
      for (float i = 0.; i < 2.; i++) {
        vec2 p = rot(.25 + i * .5) * (q - sz * .5) / (74. + i * 34.) + vec2(t * (.45 - i * .8), i * 7.);
        vec2 id = floor(p);
        float h = hash2(id + i * 31. + 100.);
        vec2 f = fract(p) - .5;
        float spot = smoothstep(.34, .16, length(f * vec2(1., 1.25)));
        vec3 c = h < .4 ? c1 : h < .8 ? c2 : vec3(1.);
        col += c * spot * step(.25, h) * (.55 + .45 * sin(t * 3. + h * 40.));
      }
      return col;`,
  },
  {
    id: 'breathe',
    name: 'Atmendes Licht',
    group: 'light',
    colors: ['#ffb36b', '#b3307a'],
    glsl: `
      float b = .5 + .5 * sin(t * .9 + seed);
      float edge = exp(-d / (30. + 90. * b));
      vec3 c = mix(c2, c1, smoothstep(0., 1., uv.y + .3 * sin(t * .4 + uv.x * 3.)));
      return c * (.18 + .5 * b * (1. - edge) + edge * (.9 - .4 * b));`,
  },
  {
    id: 'spots',
    name: 'Suchscheinwerfer',
    group: 'light',
    colors: ['#fff3c4', '#7ad0ff'],
    glsl: `
      vec3 col = vec3(0.);
      float r = min(sz.x, sz.y) * .3 + 14.;
      for (float i = 0.; i < 3.; i++) {
        float h = hash(i + floor(seed));
        vec2 c = sz * (.5 + .42 * vec2(sin(t * (.5 + .3 * h) + i * 2.1), sin(t * (.7 - .2 * h) + i * 4.)));
        float l = length(q - c);
        col += mix(c1, c2, i * .5) * (smoothstep(r, r * .8, l) * (.6 + .3 * noise(q / 40. + i)) + exp(-max(0., l - r) / 22.) * .2);
      }
      return col;`,
  },
  // ---------- Natur ----------
  {
    id: 'snow',
    name: 'Schneefall',
    group: 'nature',
    colors: ['#ffffff', '#5f8fd0'],
    glsl: `
      vec3 col = c2 * .12 * uv.y;
      for (float i = 0.; i < 5.; i++) {
        float cell = 44. + i * 16.;
        vec2 p = q + vec2(sin(t * .5 + i + q.y / 120.) * 14., -t * (26. + i * 15.));
        vec2 id = floor(p / cell);
        float h = hash2(id + i * 17. + floor(seed) + 200.);
        vec2 o = vec2(h, fract(h * 57.)) * .6 + .2;
        float r = 1.6 + i * .8;
        col += mix(c2, c1, .4 + i * .15) * smoothstep(r + 2., r * .3, length((fract(p / cell) - o) * cell)) * step(.25, h);
      }
      float pile = sz.y - 10. - 12. * noise(vec2(q.x / 50., seed)) - 4. * noise(vec2(q.x / 9., 2.));
      return mix(col, c1 * (.75 + .25 * noise(q / 5.)), smoothstep(-1., 1.5, q.y - pile));`,
  },
  {
    id: 'lavalamp',
    name: 'Lavalampe',
    group: 'nature',
    colors: ['#ff7a1a', '#c2187a'],
    glsl: `
      float m = 0.;
      for (float i = 0.; i < 8.; i++) {
        float h = hash(i * 3.1 + floor(seed));
        vec2 c = sz * vec2(.12 + .76 * hash(i + 5.), .5 + .56 * sin(t * (.18 + .22 * h) + h * 20.));
        c.x += sin(t * .3 + i) * 16.;
        float r = 24. + 34. * h;
        vec2 p = q - c;
        m += r * r / (dot(p, p) + 60.);
      }
      float body = smoothstep(.95, 1.08, m);
      vec3 wax = mix(c1, c2, clamp(uv.y + .25 * (1. - m * .4), 0., 1.)) * (.75 + .35 * smoothstep(1., 2.4, m));
      return mix(c2 * .1 + c1 * .16 * smoothstep(.3, 1., m), wax, body);`,
  },
  {
    id: 'aurora',
    name: 'Polarlicht',
    group: 'nature',
    colors: ['#3dffb0', '#7a4bff'],
    glsl: `
      vec3 col = vec3(0.);
      for (float i = 0.; i < 4.; i++) {
        float x = q.x / 260. + i * 3.7;
        float y = .62 - i * .1 + .2 * (fbm(vec2(x + t * .08, t * .1 + i)) - .5) + .07 * sin(x * 3. + t * .4);
        float up = y - uv.y;
        float rays = .45 + .75 * noise(vec2(q.x / 13. + sin(t * .3 + i) * 6., t * .5 + i * 7.));
        float glow = smoothstep(-.025, .03, up) * exp(-max(up, 0.) * (4.5 + i));
        col += mix(c1, c2, clamp(up * 2.6 + i * .08, 0., 1.)) * glow * rays * .75;
      }
      vec2 g = q / 38.;
      float h = hash2(floor(g) + 40.);
      col += vec3(1.) * step(.8, h) * smoothstep(.07, .0, length(fract(g) - .5 - (vec2(h, fract(h * 9.)) - .5) * .6)) * (.4 + .4 * sin(t * 2. + h * 90.));
      return col;`,
  },
  {
    id: 'storm',
    name: 'Gewitterwolken',
    group: 'nature',
    colors: ['#dfe8ff', '#4a5a86'],
    glsl: `
      vec2 p = q / 170.;
      float n = fbm(p + vec2(t * .12, 0.) + fbm(p * 1.7 - t * .05) * .8);
      float strike = floor(t * .8);
      float k = fract(t * .8);
      float flash = step(.5, hash(strike + floor(seed))) * exp(-k * 6.) * (.5 + .5 * step(.4, fract(k * 9.)));
      vec2 at = sz * vec2(hash(strike + 3.), .35 * hash(strike + 8.) + .1);
      float near = exp(-length(q - at) / 150.);
      return c2 * smoothstep(.3, .85, n) * .55 + c1 * flash * near * smoothstep(.2, .75, n) * 1.8 + c1 * flash * .07;`,
  },
  {
    id: 'leaves',
    name: 'Blätterfall',
    group: 'nature',
    colors: ['#ff8a1f', '#c4261d'],
    glsl: `
      vec3 col = vec3(0.);
      for (float i = 0.; i < 4.; i++) {
        float cell = 84. + i * 18.;
        vec2 p = q + vec2(i * 37., -t * (34. + 12. * i));
        vec2 id = floor(p / cell);
        float h = hash2(id + i * 13. + floor(seed) + 300.);
        if (h < .35) continue;
        vec2 f = (fract(p / cell) - .5) * cell;
        f.x -= sin(t * 1.4 + h * 30.) * cell * .16;
        f = rot(sin(t * 1.2 + h * 20.) * 1.4 + h * 6.) * f;
        f.y /= .35 + .65 * abs(cos(t * 1.7 + h * 50.));
        float L = 13. + 7. * fract(h * 7.);
        float leaf = abs(f.y) - L * .5 * sqrt(max(0., 1. - pow(f.x / L, 2.))) * (1. - .35 * f.x / L);
        vec3 c = mix(c1, c2, fract(h * 11.)) * (.75 + .25 * smoothstep(0., 2., abs(f.y)));
        col = mix(col, c, smoothstep(1.2, -.6, leaf) * step(abs(f.x), L));
      }
      return col;`,
  },
  {
    id: 'fireworks',
    name: 'Feuerwerk',
    group: 'nature',
    colors: ['#ffd23c', '#ff3d81'],
    glsl: `
      vec3 col = vec3(0.);
      float R = min(sz.x, sz.y) * .55 + 30.;
      for (float i = 0.; i < 4.; i++) {
        float ph = t * .42 + i * .27;
        float n = floor(ph) * 7.3 + i * 31. + floor(seed);
        float k = fract(ph);
        vec2 c = sz * vec2(.15 + .7 * hash(n), .18 + .35 * hash(n + 2.));
        vec3 tint = hash(n + 5.) < .5 ? mix(c1, c2, hash(n + 6.)) : hash(n + 7.) < .5 ? c1 : c2;
        if (k < .25) {
          float y = mix(sz.y, c.y, 1. - pow(1. - k / .25, 2.));
          vec2 p = q - vec2(c.x + sin(q.y / 14.) * 1.5, y);
          col += c1 * exp(-abs(p.x) / 1.6) * step(0., p.y) * exp(-p.y / 26.);
        } else {
          float b = (k - .25) / .75;
          float grow = 1. - pow(1. - b, 3.);
          vec2 p = q - c - vec2(0., b * b * R * .35);
          float a = atan(p.y, p.x) / TAU + .5;
          for (float j = 0.; j < 2.; j++) {
            float count = 26. - j * 9.;
            float id = floor(a * count);
            float len = R * grow * (1. - j * .42) * (.82 + .18 * hash(id + n + j));
            float l = length(p);
            float off = (fract(a * count) - .5) / count * TAU * l;
            float trail = smoothstep(len - R * .3 * (1. - b), len, l) * step(l, len + 2.);
            float tw = .5 + .5 * sin(t * 34. + id * 9.);
            col += mix(vec3(1.), tint, smoothstep(0., .25, b)) * exp(-off * off / 5.) * trail * (1. - b) * mix(1., tw, b) * 1.5;
          }
          col += tint * exp(-length(p) / (R * .5)) * exp(-b * 9.) * .8;
        }
      }
      return col;`,
  },
  {
    id: 'fireflies',
    name: 'Glühwürmchen',
    group: 'nature',
    colors: ['#e8ff5a', '#2f7a3a'],
    glsl: `
      float grass = 0.;
      for (float i = 0.; i < 2.; i++) {
        float x = q.x / (9. + i * 5.);
        float h = hash(floor(x) + i * 50.);
        float bend = sin(t * .8 + h * 6.) * 3. * (sz.y - q.y) / 60.;
        float top = 22. + 46. * h;
        float up = sz.y - q.y;
        grass = max(grass, smoothstep(.5, .1, abs(fract(x + bend * .1) - .5) / max(.05, 1. - up / top)) * step(up, top) * (.3 + .3 * i));
      }
      vec3 col = c2 * grass;
      for (float i = 0.; i < 14.; i++) {
        float h = hash(i * 2.7 + floor(seed));
        vec2 c = sz * (.5 + .46 * vec2(sin(t * (.13 + .2 * h) + i * 1.9), sin(t * (.17 + .12 * h) + i * 3.3)));
        c += vec2(sin(t * 1.3 + i), cos(t * 1.7 + i * 2.)) * 10.;
        float on = pow(.5 + .5 * sin(t * (.8 + h) + i * 5.), 3.);
        float l = length(q - c);
        col += c1 * on * (exp(-l / 13.) * .8 + smoothstep(3.2, 1., l));
      }
      return col;`,
  },
  {
    id: 'water',
    name: 'Wasserlicht',
    group: 'nature',
    colors: ['#8ff4ff', '#0b5fa8'],
    glsl: `
      vec2 p = mod(q / 80., TAU) - 250.;
      vec2 i = p;
      float c = 1.;
      for (float n = 1.; n < 5.; n++) {
        float w = t * .7 * (1. - 3.5 / n) + seed;
        i = p + vec2(cos(w - i.x) + sin(w + i.y), sin(w - i.y) + cos(w + i.x));
        c += 1. / length(vec2(p.x / (sin(i.x + w) / .005), p.y / (cos(i.y + w) / .005)));
      }
      c = 1.17 - pow(c / 4., 1.4);
      float l = pow(abs(c), 8.);
      return c2 * .4 + mix(c2, c1, clamp(l * 1.6, 0., 1.)) * min(l * 1.8, 1.4);`,
  },
  // ---------- Muster ----------
  {
    id: 'hex',
    name: 'Waben',
    group: 'pattern',
    colors: ['#22e0ff', '#ff2bd6'],
    glsl: `
      vec2 p = q / 34.;
      vec2 r = vec2(1., 1.7320508);
      vec2 a = mod(p, r) - r * .5, b = mod(p - r * .5, r) - r * .5;
      vec2 g = dot(a, a) < dot(b, b) ? a : b;
      vec2 id = p - g;
      vec2 ab = abs(g);
      float e = .5 - max(dot(ab, normalize(r)), ab.x);
      float dist = length(id * 34. - sz * .5);
      float wave = pow(.5 + .5 * sin(dist / 55. - t * 2.2), 6.);
      float h = hash2(id * 3.1 + 60.);
      float blink = pow(.5 + .5 * sin(t * (.5 + h) + h * 50.), 14.);
      vec3 c = mix(c1, c2, .5 + .5 * sin(dist / 130. - t * .6));
      return c * (smoothstep(.07, .02, e) * (.25 + wave) + smoothstep(.06, .14, e) * (wave * .55 + blink * .7));`,
  },
  {
    id: 'maze',
    name: 'Lichtbahnen',
    group: 'pattern',
    colors: ['#ff9a3c', '#5a3cff'],
    glsl: `
      vec2 p = q / 58.;
      vec2 id = floor(p), f = fract(p);
      float h = hash2(id + floor(seed) + 10.);
      if (h > .5) f.x = 1. - f.x;
      vec2 c = length(f) < length(f - 1.) ? f : f - 1.;
      float l = abs(length(c) - .5);
      float dir = mod(id.x + id.y, 2.) * 2. - 1.;
      float a = atan(c.y, c.x) / TAU * 4. * dir * (h > .5 ? -1. : 1.);
      float run = pow(.5 + .5 * cos((a - t * .7) * TAU), 5.);
      vec3 col = c2 * smoothstep(.16, .13, l) * .4 + c2 * smoothstep(.03, .0, abs(l - .15));
      return col + c1 * run * (smoothstep(.09, .03, l) + exp(-l * 11.) * .35);`,
  },
  {
    id: 'opart',
    name: 'Op-Art',
    group: 'pattern',
    colors: ['#ffffff', '#101010'],
    glsl: `
      vec2 p = (q - sz * .5) / 150.;
      float bulge = 0.;
      for (float i = 0.; i < 3.; i++) {
        vec2 c = .8 * vec2(sin(t * .5 + i * 2.1), cos(t * .4 + i * 2.7)) * sz / 300.;
        vec2 o = p - c;
        float k = exp(-dot(o, o) * 2.2);
        p -= o * k * .55;
        bulge += k;
      }
      vec2 g = p * 5.;
      float w = .08 * S;
      vec2 s = smoothstep(-w, w, sin(g * 3.14159));
      float v = s.x + s.y - 2. * s.x * s.y;
      return mix(c2, c1, v) * (.7 + .5 * bulge);`,
  },
  {
    id: 'matrix',
    name: 'Zeichenregen',
    group: 'pattern',
    colors: ['#b6ffb0', '#0fae3a'],
    glsl: `
      vec2 cell = vec2(15., 21.);
      vec2 id = floor(q / cell);
      vec2 f = fract(q / cell);
      float h = hash(id.x + floor(seed));
      float len = 13. + 18. * h;
      float fall = mod(t * (5. + 9. * h) + h * 90. - id.y, len) / len;
      float shift = floor(t * 4. * hash2(id + 20.) + h * 9.);
      vec2 dot5 = floor(f * vec2(6., 8.));
      float on = step(.48, hash2(dot5 + id * 7. + shift * 3. + 30.)) * step(dot5.x, 4.) * step(dot5.y, 6.);
      vec2 g = abs(fract(f * vec2(6., 8.)) - .5);
      on *= smoothstep(.52, .36, max(g.x, g.y));
      return on * (mix(c2, c1, exp(-fall * 16.)) * exp(-fall * 3.6) + vec3(.8) * exp(-fall * 45.));`,
  },
  {
    id: 'glass',
    name: 'Buntglas',
    group: 'pattern',
    colors: ['#ff5a3c', '#3c6bff'],
    glsl: `
      vec2 p = q / 78.;
      vec2 n = floor(p), f = fract(p);
      vec2 mg, mr;
      float md = 9.;
      for (float y = -1.; y <= 1.; y++) for (float x = -1.; x <= 1.; x++) {
        vec2 g = vec2(x, y);
        float h = hash2(n + g + floor(seed) + 50.);
        vec2 r = g + .5 + .38 * sin(t * .35 + TAU * vec2(h, fract(h * 17.))) - f;
        float l = dot(r, r);
        if (l < md) { md = l; mr = r; mg = g; }
      }
      float e = 9.;
      for (float y = -2.; y <= 2.; y++) for (float x = -2.; x <= 2.; x++) {
        vec2 g = mg + vec2(x, y);
        float h = hash2(n + g + floor(seed) + 50.);
        vec2 r = g + .5 + .38 * sin(t * .35 + TAU * vec2(h, fract(h * 17.))) - f;
        if (dot(mr - r, mr - r) > .0001) e = min(e, dot(.5 * (mr + r), normalize(r - mr)));
      }
      float id = hash2(n + mg + 80.);
      vec3 c = mix(c1, c2, id);
      c = mix(c, c.gbr, step(.72, id) * .7);
      float sun = .55 + .5 * sin(dot(q, vec2(.012, .009)) - t * .8 + id * 2.);
      return c * smoothstep(.02, .06, e) * (sun + .2 * noise(q / 14.));`,
  },
  {
    id: 'glitch',
    name: 'Bildstörung',
    group: 'pattern',
    colors: ['#ff2b6b', '#22e0ff'],
    glsl: `
      float k = floor(t * 9.);
      float row = floor(q.y / (10. + 30. * hash(k)));
      float hit = step(.78, hash(row + k * 3.3));
      float x = q.x + hit * (hash(row + k) - .5) * 150.;
      vec3 col;
      for (int i = 0; i < 3; i++) {
        float o = x + float(i - 1) * (3. + hit * 12.);
        float bars = step(.55, noise(vec2(o / 46. + floor(t * 1.5) * 5., floor(q.y / 64.) + floor(t * 2.) * 3.)));
        col[i] = bars * (.35 + .65 * hash2(vec2(floor(o / 6.), row) + 70.));
      }
      col = c1 * col.r + c2 * col.b + vec3(.3) * col.g * hit;
      col *= .72 + .28 * sin(q.y * 1.6);
      return col + .1 * hash2(floor(q / 2.) + k);`,
  },
  // ---------- Wesen ----------
  {
    id: 'eyes',
    name: 'Augen im Dunkeln',
    group: 'life',
    colors: ['#ffd83c', '#ff3b1f'],
    glsl: `
      vec2 cell = vec2(118., 74.);
      vec2 g = q / cell;
      g.x += mod(floor(g.y), 2.) * .5;
      vec2 id = floor(g);
      float h = hash2(id + floor(seed) + 90.);
      if (h < .32) return vec3(0.);
      vec2 p = (fract(g) - .5) * cell;
      float r = 9. + 7. * fract(h * 13.);
      p -= vec2(h - .6, fract(h * 5.) - .5) * 18.;
      float side = sign(p.x);
      p.x = abs(p.x) - r * 1.35;
      float shut = smoothstep(0., .05, abs(fract(t * .16 + h * 3.) - .5) - .012);
      float awake = smoothstep(.1, .2, fract(t * .045 + h * 7.)) * smoothstep(1., .9, fract(t * .045 + h * 7.));
      float open = shut * awake;
      float lid = length(vec2(p.x, p.y / max(.05, open))) - r;
      vec2 look = vec2(sin(floor(t * .7 + h * 9.) * 2.4), cos(floor(t * .7 + h * 9.) * 3.1) * .5) * r * .42;
      look.x *= side;
      float pupil = length((p - look) * vec2(2.1, 1.)) - r * .6;
      vec3 iris = mix(c1, c2, smoothstep(.2, 1., length(p - look) / r));
      return iris * smoothstep(1., -1., lid) * smoothstep(-1., 1.2, pupil) * step(.06, open) + iris * exp(-max(lid, 0.) / 8.) * .18 * open;`,
  },
  {
    id: 'jelly',
    name: 'Quallen',
    group: 'life',
    colors: ['#ff7ad9', '#4a6bff'],
    glsl: `
      vec3 col = c2 * .13 * (1. - uv.y * .6);
      for (float i = 0.; i < 5.; i++) {
        float h = hash(i * 5.7 + floor(seed));
        float r = 24. + 26. * h;
        float beat = sin(t * (1.6 + h) + i * 2.);
        float run = sz.y + r * 7.;
        vec2 c = vec2(sz.x * (.1 + .8 * hash(i + 11.)) + sin(t * .3 + i) * 24., run - r * 5. - mod(t * (14. + 14. * h) + h * run * 5., run) - beat * 6.);
        vec2 p = (q - c) / r;
        vec3 tint = mix(c1, c2, h * .6);
        vec2 b = p * vec2(1. - .13 * beat, 1.15);
        float l = length(b);
        float bell = smoothstep(1.04, .98, l) * step(p.y, .12 + .06 * sin(p.x * 14.));
        col += tint * bell * (.28 + .75 * pow(l, 5.) + .3 * smoothstep(.45, .2, length(b + vec2(0., .25))));
        if (p.y > .05 && p.y < 4.) {
          for (float j = -2.; j <= 2.; j++) {
            float x = j * .32 * (1. - .1 * beat) + sin(p.y * 2.6 - t * 2.4 + j) * .11 * p.y;
            col += tint * exp(-abs(p.x - x) * r / 1.5) * smoothstep(4., .2, p.y) * .55;
          }
        }
      }
      return col;`,
  },
  {
    id: 'ghosts',
    name: 'Geister',
    group: 'life',
    colors: ['#e6f4ff', '#6a4bff'],
    glsl: `
      vec3 col = c2 * .22 * pow(fbm(q / 120. + vec2(t * .15, 0.)), 2.);
      for (float i = 0.; i < 4.; i++) {
        float h = hash(i * 9.1 + floor(seed));
        float r = 22. + 20. * h;
        float dir = h > .5 ? 1. : -1.;
        float run = sz.x + r * 8.;
        float x = mod(t * (16. + 22. * h) + h * run * 3., run) - r * 4.;
        if (dir < 0.) x = sz.x - x;
        vec2 p = (q - vec2(x, sz.y * (.25 + .5 * hash(i + 2.)) + sin(t * 1.1 + i * 2.) * 13.)) / r;
        float hem = 1.25 + .16 * sin(p.x * 9. + t * 5. + i);
        float body = p.y < 0. ? length(p) - 1. : max(abs(p.x) - 1. - .1 * p.y, p.y - hem);
        float eyes = min(length((p - vec2(dir * .25 - .3, -.15)) * vec2(1.4, 1.)), length((p - vec2(dir * .25 + .3, -.15)) * vec2(1.4, 1.))) - .2;
        float mouth = length((p - vec2(dir * .25, .35)) * vec2(1.3, 1. - .3 * sin(t * 2. + i))) - .15;
        float fade = .45 + .4 * sin(t * .5 + h * 20.);
        vec3 c = mix(c1, c2, clamp(p.y * .5 + .2, 0., 1.)) * smoothstep(.0, .08, min(eyes, mouth));
        col = mix(col, c, smoothstep(.05, -.05, body) * fade);
        col += c2 * exp(-max(body, 0.) * 5.) * .22 * fade;
      }
      return col;`,
  },
  {
    id: 'butterflies',
    name: 'Schmetterlinge',
    group: 'life',
    colors: ['#ff8ad0', '#3cc8ff'],
    glsl: `
      vec3 col = vec3(0.);
      for (float i = 0.; i < 8.; i++) {
        float h = hash(i * 3.3 + floor(seed));
        float w = t * (.22 + .16 * h);
        vec2 c = sz * (.5 + .44 * vec2(sin(w + i * 2.4), sin(w * 1.3 + i * 1.1)));
        c += vec2(sin(t * 2.3 + i), sin(t * 4.1 + i * 3.)) * 8.;
        vec2 v = vec2(cos(w + i * 2.4), cos(w * 1.3 + i * 1.1) * 1.3);
        float R = 17. + 12. * h;
        vec2 p = rot(-atan(v.x, -v.y) * .6) * (q - c) / R;
        float flap = .3 + .7 * abs(sin(t * 7. + i * 2.));
        vec2 m = vec2(abs(p.x) / flap, p.y);
        vec2 a = m - vec2(.6, -.42), b = m - vec2(.42, .4);
        float up = (length(vec2(dot(a, vec2(.8, -.6)) / .74, dot(a, vec2(.6, .8)) / .46)) - 1.) * .46;
        float low = (length(vec2(dot(b, vec2(.7, .71)) / .54, dot(b, vec2(.71, -.7)) / .38)) - 1.) * .38;
        float wing = min(up, low);
        vec3 c0 = mix(c1, c2, fract(h * 7.));
        vec3 tint = c0 * (.65 + .4 * smoothstep(-.4, 0., wing)) + vec3(.6) * smoothstep(.13, .08, length(m - vec2(.95, -.65)));
        tint *= .35 + .65 * smoothstep(-.02, -.12, wing);
        col = mix(col, tint, smoothstep(.06, -.04, wing));
        col = mix(col, vec3(.9), smoothstep(.1, .04, length(vec2(p.x * 1.6, max(0., abs(p.y) - .42)))));
      }
      return col;`,
  },
  // ---------- Räume ----------
  {
    id: 'tunnel',
    name: 'Tunnel',
    group: 'space',
    colors: ['#22e0ff', '#7a2bff'],
    glsl: `
      vec2 p = abs(uv - .5) * 2.;
      float r = max(p.x, p.y) + .0001;
      float z = 1. / r;
      bool side = p.x > p.y;
      float along = z * 2.2 + t * 1.5;
      float u = (side ? (uv.y - .5) : (uv.x - .5)) * 2. / r;
      float ring = smoothstep(.44, .5, abs(fract(along) - .5));
      float rail = smoothstep(.42, .5, abs(fract(u * 2.) - .5));
      float lamp = step(.86, hash2(vec2(floor(along), floor(u * 2.) + (side ? 9. : 0.)) + 40.));
      vec3 c = mix(c2, c1, r);
      return (c * (ring + rail * .55) + c1 * lamp * .65 + c * .07) * smoothstep(.02, .55, r);`,
  },
  {
    id: 'cubes',
    name: 'Würfelwand',
    group: 'space',
    colors: ['#ff8a3c', '#3c4bff'],
    glsl: `
      float g = 62.;
      vec3 col = vec3(0.);
      vec2 lean = vec2(.42, -.3);
      for (float k = 0.; k < 16.; k++) {
        float z = 1. - k / 16.;
        vec2 p = q - lean * z * 38.;
        vec2 id = floor(p / g);
        float h = .5 + .5 * sin(t * .9 + hash2(id + 60.) * 7. + (id.x + id.y) * .55);
        vec2 f = abs(fract(p / g) - .5);
        float in1 = step(max(f.x, f.y), .43);
        if (in1 > .5 && z <= h) {
          bool top = h - z < .064;
          vec3 c = mix(c2, c1, h);
          float edge = smoothstep(.4, .43, max(f.x, f.y));
          col = top ? c * (.6 + .5 * h) + vec3(.5) * edge : c * .32 * (.3 + z);
          break;
        }
      }
      return col;`,
  },
  {
    id: 'warp',
    name: 'Hyperraum',
    group: 'space',
    colors: ['#ffffff', '#4a7bff'],
    glsl: `
      vec2 p = q - sz * .5;
      float a = atan(p.y, p.x);
      float r = length(p) / 240. + .02;
      vec3 col = c2 * .12 / (r * 6. + .4);
      for (float i = 0.; i < 3.; i++) {
        float n = 110. + i * 60.;
        float id = floor(a / TAU * n);
        float h = hash(id + i * 101. + floor(seed) + 200.);
        float off = abs(fract(a / TAU * n) - .5) / n * TAU * r * 240.;
        float z = fract(h * 13. - t * (.35 + .5 * h));
        float at = .06 / (z + .03);
        float len = at * .35;
        float s = smoothstep(at + len, at, r) * smoothstep(at - .02, at, r);
        col += mix(c2, c1, h) * s * exp(-off * off / (1. + r)) * step(.2, h) * min(1.3, at * 3. + .25);
      }
      return col;`,
  },
  {
    id: 'gears',
    name: 'Uhrwerk',
    group: 'space',
    colors: ['#ffc15a', '#8a4a1c'],
    glsl: `
      vec3 col = c2 * .05;
      for (float k = 0.; k < 2.; k++) {
        float g = 128. - k * 34.;
        vec2 p = q + k * vec2(47., 31.);
        vec2 id = floor(p / g);
        vec2 f = (fract(p / g) - .5) * g;
        float spin = mod(id.x + id.y, 2.) * 2. - 1.;
        float a = atan(f.y, f.x) + spin * t * .5 + (spin > 0. ? 0. : TAU / 24.);
        float l = length(f);
        float R = g * .5 - 3.;
        float tooth = R - 9. * smoothstep(-.35, .35, -cos(a * 12.));
        float body = l - tooth;
        float holes = length(vec2(mod(a, TAU / 5.) - TAU / 10., (l - R * .52) / (R * .52)) * R * .52) - R * .2;
        float hub = l - R * .15;
        float shape = max(max(body, -holes), -hub);
        float h = hash2(id + k * 7. + 40.);
        vec3 metal = mix(c2, c1, .35 + .4 * h) * (.5 + .35 * sin(a * 2. - spin * t + l * .1)) * (k > .5 ? 1. : .45);
        float rim = smoothstep(2.4, 0., abs(shape));
        col = mix(col, metal + c1 * rim * .6, smoothstep(1., -1., shape));
      }
      return col;`,
  },
  {
    id: 'portal',
    name: 'Strudelportal',
    group: 'space',
    colors: ['#ff8a1f', '#7a1fff'],
    glsl: `
      vec2 p = (uv - .5) * 2.;
      float r = length(p);
      float a = atan(p.y, p.x);
      float swirl = a + 2.6 / (r + .25) - t * 1.3;
      float n = fbm(vec2(cos(swirl), sin(swirl)) * 2.2 + vec2(r * 3. + t * .8, seed));
      float arms = pow(.5 + .5 * sin(swirl * 3. + n * 5.), 2.);
      float rim = exp(-abs(r - .86 - .05 * n) * 22.);
      vec3 col = mix(c2, c1, arms) * (arms * .8 + n * .35) * smoothstep(.92, .7, r) * smoothstep(.0, .35, r);
      return col + mix(c1, vec3(1.), .35) * rim * (.7 + .6 * n) + c2 * smoothstep(1.4, .85, r) * .12;`,
  },
  // ---------- Musik ----------
  {
    id: 'bars',
    name: 'Equalizer',
    group: 'music',
    colors: ['#3dff9a', '#ff2b6b'],
    glsl: `
      float n = clamp(floor(sz.x / 26.), 4., 32.);
      float x = uv.x * n;
      float v = band((floor(x) + .5) / n);
      float up = 1. - uv.y;
      float rows = max(4., floor(sz.y / 13.));
      float on = step(floor(up * rows) / rows, v * .96);
      float seg = step(.16, fract(up * rows)) * smoothstep(.5, .42, abs(fract(x) - .5));
      float cap = smoothstep(.5 / rows, .25 / rows, abs(up - v - 1. / rows)) * smoothstep(.5, .42, abs(fract(x) - .5));
      return mix(c1, c2, up) * (on * seg + .05 * seg) + vec3(.9) * cap;`,
  },
  {
    id: 'rings',
    name: 'Klangringe',
    group: 'music',
    colors: ['#ff2bd6', '#22e0ff'],
    glsl: `
      vec2 p = q - sz * .5;
      float R = min(sz.x, sz.y) * .5;
      float a = abs(atan(p.x, -p.y)) / TAU * 2.;
      float l = length(p);
      vec3 col = vec3(0.);
      for (float i = 0.; i < 4.; i++) {
        float v = band(abs(fract(a * .4 + i * .13) * 2. - 1.));
        float r = R * (.24 + i * .17) + v * R * .22;
        float e = abs(l - r);
        col += mix(c1, c2, i / 3.) * (exp(-e / 2.) + exp(-e / 16.) * .4) * (.45 + v);
      }
      return col + c1 * exp(-l / (R * (.12 + .25 * uBass))) * (.4 + uBeat);`,
  },
  {
    id: 'scope',
    name: 'Klangwelle',
    group: 'music',
    colors: ['#7dffea', '#5a5bff'],
    glsl: `
      vec3 col = vec3(0.);
      float env = sin(uv.x * 3.14159);
      for (float i = 0.; i < 5.; i++) {
        float v = band(fract(.08 + i * .19));
        float y = sin(uv.x * (9. + i * 7.) + t * (2. + i) + i * 2.) * v * env * sz.y * .42;
        float e = abs(q.y - sz.y * .5 - y);
        col += mix(c1, c2, i / 4.) * (exp(-e / 1.8) + exp(-e / 15.) * .35);
      }
      return col;`,
  },
  {
    id: 'floor',
    name: 'Tanzfläche',
    group: 'music',
    colors: ['#ff2bd6', '#ffe14a'],
    glsl: `
      vec2 n = max(vec2(1.), floor(sz / 62.));
      vec2 g = uv * n;
      vec2 id = floor(g);
      vec2 f = abs(fract(g) - .5);
      float h = hash2(id + floor(uBeats) * 3.7 + 20.);
      float v = band(fract(h * 7.3));
      vec3 c = h < .33 ? c1 : h < .66 ? c2 : mix(c1.brg, c2, .3);
      float tile = smoothstep(.47, .42, max(f.x, f.y));
      return c * tile * (.12 + v * .8 + uBeat * step(.5, h) * .5) * (1.15 - .7 * length(f));`,
  },
  // ---------- Eigenes ----------
  {
    id: 'media',
    name: 'Bild oder Video',
    group: 'own',
    colors: ['#ffffff', '#ffffff'],
    source: 'media',
    glsl: `
      if (uTexSize.x < 1.) return vec3(0.);
      float box = uSz.x / uSz.y, pic = uTexSize.x / uTexSize.y;
      vec2 k = box > pic ? vec2(1., pic / box) : vec2(box / pic, 1.);
      vec2 p = (uv - .5) * k / S + .5;
      p.x += (uMusic * uBeat) * .004;
      vec4 c = texture(uTex, p);
      vec2 in1 = step(vec2(0.), p) * step(p, vec2(1.));
      alpha = c.a * in1.x * in1.y;
      return c.rgb * c1 * in1.x * in1.y;`,
  },
  {
    id: 'text',
    name: 'Schrift',
    group: 'own',
    colors: ['#ffffff', '#22e0ff'],
    source: 'text',
    glsl: `
      if (uTexSize.x < 1.) return vec3(0.);
      float fit = min(uSz.x * .92 / uTexSize.x, uSz.y * .92 / uTexSize.y) * S;
      vec2 p = (uv - .5) * uSz / (uTexSize * fit) + .5;
      p.y += sin(t * 1.4 + uv.x * 5.) * .012;
      vec2 in1 = step(vec2(0.), p) * step(p, vec2(1.));
      vec4 c = texture(uTex, p) * in1.x * in1.y;
      alpha = min(1., c.g + c.r * .5);
      float shine = exp(-pow((fract(uv.x * .5 + uv.y * .15 - t * .12) - .5) * 14., 2.));
      return mix(c1, c2, uv.y) * c.g + vec3(.5) * c.g * shine + c2 * c.r * .5 * (1. - c.g);`,
  },
  {
    id: 'ticker',
    name: 'Laufschrift',
    group: 'own',
    colors: ['#ffd23c', '#ff4d00'],
    source: 'text',
    glsl: `
      if (uTexSize.x < 1.) return vec3(0.);
      float h = uSz.y * .8 * min(S, 1.25);
      float w = h * uTexSize.x / uTexSize.y;
      float run = max(w + h, uSz.x + h * .5);
      vec2 p = vec2(mod(uv.x * uSz.x + t * 150., run) / w, (uv.y - .5) * uSz.y / h + .5);
      vec2 in1 = step(vec2(0.), p) * step(p, vec2(1.));
      vec4 c = texture(uTex, p) * in1.x * in1.y;
      alpha = min(1., c.g + c.r * .5);
      return mix(c1, c2, p.y) * c.g + c2 * c.r * .5 * (1. - c.g);`,
  },
];
