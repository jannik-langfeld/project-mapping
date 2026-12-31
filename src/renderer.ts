import { effectById, type Effect } from './effects';
import { bounds } from './geometry';
import { WHOLE, type View } from './map/edit';
import { MAX_SEGMENTS, shapeOf, VIRTUAL_HEIGHT, type Layer, type Look, type Shape, type Surface } from './model';
import { MUSIC } from './show/look';
import type { MediaPool } from './show/media';
import { TRANSITIONS, type Lit, type Picture } from './show/program';
import { BANDS, idleSound, type Sound } from './show/sound';
import { drawText, fill } from './show/text';

const VERTEX = `#version 300 es
in vec2 pos;
void main() { gl_Position = vec4(pos, 0., 1.); }`;

/** Mischt beim Szenenwechsel das alte Bild (`uTex`) mit dem neuen (`uNext`). `uKind` ist die Nummer in `TRANSITIONS`. */
const MIX: Effect = {
  id: '*mix', name: '', group: 'tool', colors: ['#ffffff', '#ffffff'],
  glsl: `
    vec2 at = gl_FragCoord.xy / uCanvas;
    vec3 a = texture(uTex, at).rgb, b = texture(uNext, at).rgb;
    float p = uDone, m = p;
    if (uKind == 2) m = smoothstep(0., .06, p * 1.06 - uv.x);
    else if (uKind == 3) m = smoothstep(0., .06, p * 1.06 - 1. + uv.y);
    else if (uKind == 4) m = smoothstep(0., .06, p * .8 - length((uv - .5) * uSz) / length(uSz));
    else if (uKind == 5) m = smoothstep(0., .08, p * 1.08 - fbm(q / 26. + seed) * .7 - hash2(floor(q / 5.) + 9.) * .3);
    else if (uKind == 6) m = step(fract(uv.y * 7.), p);
    else if (uKind == 7) return mix(a, b, step(.3, p)) + vec3(1.) * (p < .3 ? smoothstep(.1, .3, p) : pow(1. - (p - .3) / .7, 2.));
    return mix(a, b, m);`,
};

const fragment = (e: Effect): string => `#version 300 es
precision highp float;
uniform vec2 uCanvas, uVirtual, uSz;
uniform vec4 uEdges[${MAX_SEGMENTS}];
uniform vec3 uView;
uniform int uN;
uniform mat3 uToUv;
uniform vec3 uC1, uC2;
uniform float uT, uScale, uIntensity, uSeed;
uniform float uOpacity, uMusic, uBass, uBeat, uBeats, uDrive, uBands[${BANDS}], uDone;
uniform int uBlend, uKind;
uniform sampler2D uTex, uNext;
uniform vec2 uTexSize;
out vec4 frag;
float alpha;
#define TAU 6.2831853
vec2 uv, q, sz;
float d, per, total, t, S, seed;
vec3 c1, c2;
float hash(float n) { n = fract(n * .1031); n *= n + 33.33; n *= n + n; return fract(n); }
float hash2(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.03 + 7.) * .3 + noise(p * 4.1 + 3.) * .2; }
float band(float x) {
  x = clamp(x, 0., 1.) * ${BANDS - 1}.;
  int i = int(x);
  return mix(uBands[i], uBands[min(i + 1, ${BANDS - 1})], fract(x));
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 fx() {
${e.glsl}
}
void main() {
  vec2 px = (vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uCanvas / uView.z + uView.xy) * uVirtual;
  float best = 1e9;
  bool inside = false;
  total = 0.;
  for (int i = 0; i < uN; i++) {
    vec2 a = uEdges[i].xy, b = uEdges[i].zw, pa = px - a, ba = b - a;
    float len = length(ba), h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
    float dist = length(pa - ba * h);
    if (dist < best) { best = dist; per = total + h * len; }
    total += len;
    if ((a.y > px.y) != (b.y > px.y) && px.x < ba.x * (px.y - a.y) / ba.y + a.x) inside = !inside;
  }
  d = inside ? best : -best;
  float soft = uVirtual.y / uCanvas.y / uView.z;
  float mask = smoothstep(-.5 * soft, .5 * soft, d);
  if (mask <= 0.) discard;
  vec3 h = uToUv * vec3(px, 1.);
  uv = h.xy / h.z;
  S = uScale;
  sz = uSz / S;
  q = ((uv - .5) * (1. - .05 * uBeat * uMusic) + .5) * sz;
  t = uT + uDrive * uMusic * 2.;
  seed = uSeed;
  c1 = uC1;
  c2 = uC2;
  d = max(d, 0.);
  alpha = -1.;
  vec3 c = fx();
  c = clamp(c * uIntensity * mix(1., .4 + .7 * uBass + .55 * uBeat, uMusic), 0., 1.);
  // Schablonen wirken auch auf dem weichen Rand ganz, sonst bliebe dort eine dünne Linie stehen.
  float k = uBlend > 2 ? uOpacity : mask * uOpacity;
  // Grundbild deckt immer. Animationen als Ebene decken nur, wo sie leuchten, Bilder und Schrift nach ihrer Deckkraft.
  if (uBlend == 0) frag = vec4(c * k, k);
  else if (uBlend == 1) frag = vec4(c * k, 0.);
  else if (uBlend == 2) { float a = alpha < 0. ? min(1., max(c.r, max(c.g, c.b)) * 1.6) : alpha; frag = vec4(min(c, vec3(a)) * k, a * k); }
  else if (uBlend == 3) frag = vec4(mix(vec3(1.), c, k), 1.);
  else frag = vec4(1. - c * k, 1.);
}`;
const BLEND_CODE = { add: 1, over: 2, mask: 3, cut: 4 } as const;

interface Program {
  handle: WebGLProgram;
  ready: boolean;
  at: (name: string) => WebGLUniformLocation | null;
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

interface Texture {
  handle: WebGLTexture;
  width: number;
  height: number;
  stamp: string;
  used: number;
}
interface Target {
  frame: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

export class Renderer {
  private gl: WebGL2RenderingContext;
  private programs = new Map<string, Program>();
  private textures = new Map<string, Texture>();
  private targets: Target[] = [];
  /** Zuletzt gezeigtes Aussehen je Fläche; überbrückt die Zeit, bis eine neue Animation übersetzt ist. */
  private last = new Map<string, Look>();
  private parallel: { COMPLETION_STATUS_KHR: number } | null = null;
  private frame = 0;
  private sound: Sound = idleSound(0);
  private live = false;
  /** Gezeigter Ausschnitt; nur die Vorschau vergrößert. */
  view: View = WHOLE;

  constructor(readonly canvas: HTMLCanvasElement, private media: MediaPool | null = null) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Dein Browser unterstützt kein WebGL 2. Bitte nimm Chrome oder Edge.');
    this.gl = gl;
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.setup());
  }

  private setup(): void {
    const gl = this.gl;
    this.programs.clear();
    this.textures.clear();
    this.targets = [];
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
  }

  /** Stößt das Übersetzen an, ohne darauf zu warten. Mit fast 50 Animationen stünde das Bild sonst still. */
  private program(effect: Effect): Program {
    const cached = this.programs.get(effect.id);
    if (cached) return cached;
    const gl = this.gl;
    const handle = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, fragment(effect)],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
    }
    gl.bindAttribLocation(handle, 0, 'pos');
    gl.linkProgram(handle);
    const locations = new Map<string, WebGLUniformLocation | null>();
    const program: Program = {
      handle,
      ready: false,
      at: (name) => {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(handle, name));
        return locations.get(name)!;
      },
    };
    this.programs.set(effect.id, program);
    return program;
  }

  private ready(effect: Effect): boolean {
    const gl = this.gl;
    const p = this.program(effect);
    if (p.ready) return true;
    if (this.parallel && !gl.getProgramParameter(p.handle, this.parallel.COMPLETION_STATUS_KHR)) return false;
    p.ready = true;
    if (!gl.getProgramParameter(p.handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = (gl.getAttachedShaders(p.handle) ?? []).map((s) => gl.getShaderInfoLog(s)).join('');
      console.error(`Shader „${effect.id}“: ${logs || gl.getProgramInfoLog(p.handle)}`);
    }
    return true;
  }

  /** Übersetzt vorab, was gleich gebraucht wird. */
  prepare(ids: Iterable<string>): void {
    this.program(MIX);
    for (const id of ids) this.program(effectById(id));
  }

  private upload(key: string, stamp: string, width: number, height: number, source: TexImageSource): Texture {
    const gl = this.gl;
    let t = this.textures.get(key);
    if (!t) {
      t = { handle: gl.createTexture(), width, height, stamp: '', used: 0 };
      this.textures.set(key, t);
      gl.bindTexture(gl.TEXTURE_2D, t.handle);
      for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    if (t.stamp !== stamp) {
      gl.bindTexture(gl.TEXTURE_2D, t.handle);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      Object.assign(t, { stamp, width, height });
    }
    t.used = this.frame;
    return t;
  }

  private textureOf(look: Look, effect: Effect): Texture | null {
    if (effect.source === 'text') {
      const text = fill(look.text ?? '', new Date()).trim();
      if (!text) return null;
      const key = `text ${look.font ?? 0} ${text}`;
      const known = this.textures.get(key);
      if (known) { known.used = this.frame; return known; }
      const c = drawText(text, look.font ?? 0);
      return this.upload(key, 'fertig', c.width, c.height, c);
    }
    const now = look.media ? this.media?.frame(look.media, look.speed) : null;
    return now ? this.upload(`media ${look.media}`, now.stamp, now.width, now.height, now.source) : null;
  }

  /** Räumt Texte und Bilder weg, die länger nicht zu sehen waren. */
  private sweep(): void {
    for (const [key, t] of this.textures) {
      if (this.frame - t.used < (key.startsWith('text') ? 120 : 1800)) continue;
      this.gl.deleteTexture(t.handle);
      this.textures.delete(key);
    }
  }

  private target(index: number): Target {
    const gl = this.gl;
    const { width, height } = this.canvas;
    let t = this.targets[index];
    if (t && t.width === width && t.height === height) return t;
    if (t) { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.frame); }
    t = { frame: gl.createFramebuffer(), texture: gl.createTexture(), width, height };
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
    this.targets[index] = t;
    return t;
  }

  draw(surfaces: Surface[], aspect: number, seconds: number, sound: Sound | null = null): void {
    this.show({ now: surfaces.map((surface) => ({ surface, opacity: 1 })), change: null }, aspect, seconds, sound);
  }

  show(picture: Picture, aspect: number, seconds: number, sound: Sound | null = null): void {
    const gl = this.gl;
    this.frame++;
    this.live = sound !== null;
    this.sound = sound ?? idleSound(seconds);
    const { change } = picture;
    if (!change || !this.ready(MIX)) {
      this.scene(null, picture.now, aspect, seconds);
    } else {
      const [before, after] = [this.target(0), this.target(1)];
      this.scene(before.frame, change.before, aspect, seconds);
      this.scene(after.frame, picture.now, aspect, seconds);
      this.clear(null);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const kind = TRANSITIONS.findIndex((t) => t.id === change.transition);
      const p = this.program(MIX);
      for (const { surface } of picture.now) {
        const shape = shapeOf(surface, aspect);
        const old = change.before.find((b) => b.surface.id === surface.id)?.surface;
        if (!shape || (!surface.visible && !old?.visible)) continue;
        this.place(p, shape, aspect);
        gl.uniform1i(p.at('uKind'), kind);
        gl.uniform1f(p.at('uDone'), change.done.get(surface.id) ?? 1);
        gl.uniform1f(p.at('uSeed'), surface.seed);
        gl.uniform1f(p.at('uScale'), 1);
        gl.uniform1f(p.at('uIntensity'), 1);
        gl.uniform1f(p.at('uOpacity'), 1);
        gl.uniform1f(p.at('uMusic'), 0);
        gl.uniform1i(p.at('uBlend'), 0);
        gl.uniform1i(p.at('uNext'), 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, after.texture);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, before.texture);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      // Sonst wäre das Ziel im nächsten Bild zugleich als Quelle gebunden.
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    if (this.frame % 60 === 0) this.sweep();
  }

  private clear(frame: WebGLFramebuffer | null): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
  }

  /** Wählt das Programm und legt fest, wo gezeichnet wird. */
  private place(p: Program, shape: Shape, aspect: number): void {
    const gl = this.gl;
    const { width, height } = this.canvas;
    const { view } = this;
    const k = (height / VIRTUAL_HEIGHT) * view.k;
    const kx = (width / (VIRTUAL_HEIGHT * aspect)) * view.k;
    const b = bounds(shape.outline);
    gl.scissor(Math.floor(b.x * kx - view.x * view.k * width) - 2, Math.floor(height - (b.y + b.h) * k + view.y * view.k * height) - 2, Math.ceil(b.w * kx) + 4, Math.ceil(b.h * k) + 4);
    gl.useProgram(p.handle);
    gl.uniform2f(p.at('uCanvas'), width, height);
    gl.uniform2f(p.at('uVirtual'), VIRTUAL_HEIGHT * aspect, VIRTUAL_HEIGHT);
    gl.uniform2f(p.at('uSz'), shape.size.x, shape.size.y);
    const edges = [shape.outline, ...shape.holes].flatMap((ring) => ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return [a.x, a.y, b.x, b.y]; }));
    gl.uniform4fv(p.at('uEdges'), edges);
    gl.uniform1i(p.at('uN'), edges.length / 4);
    gl.uniform3f(p.at('uView'), view.x, view.y, view.k);
    gl.uniformMatrix3fv(p.at('uToUv'), true, shape.toUv);
  }

  private scene(frame: WebGLFramebuffer | null, lit: Lit[], aspect: number, seconds: number): void {
    const gl = this.gl;
    this.clear(frame);
    for (const { surface: s, opacity } of lit) {
      if (!s.visible || opacity <= 0) continue;
      const shape = shapeOf(s, aspect);
      if (!shape) continue;
      [s, ...(s.layers ?? [])].forEach((wanted: Look | Layer, i) => {
        const layer = i ? (wanted as Layer) : null;
        if (layer?.hidden) return;
        let look: Look = wanted;
        const key = `${s.id} ${i}`;
        if (this.ready(effectById(look.effect))) this.last.set(key, look);
        else {
          const old = this.last.get(key);
          if (!old) return;
          look = old;
        }
        const effect = effectById(look.effect);
        const p = this.program(effect);
        const texture = effect.source ? this.textureOf(look, effect) : null;
        this.place(p, shape, aspect);
        if (!layer || layer.blend === 'over') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        else if (layer.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
        else gl.blendFunc(gl.DST_COLOR, gl.ZERO);
        // Musikanimationen zeigen die Musik schon selbst.
        const music = this.live ? (look.music ?? MUSIC) * (effect.group === 'music' ? 0.3 : effect.tool ? 0 : 1) : 0;
        gl.uniform1i(p.at('uBlend'), layer ? BLEND_CODE[layer.blend] : 0);
        gl.uniform1f(p.at('uOpacity'), opacity);
        gl.uniform3fv(p.at('uC1'), rgb(look.color1));
        gl.uniform3fv(p.at('uC2'), rgb(look.color2));
        gl.uniform1f(p.at('uT'), seconds * look.speed);
        gl.uniform1f(p.at('uScale'), look.scale);
        gl.uniform1f(p.at('uIntensity'), look.intensity);
        gl.uniform1f(p.at('uSeed'), s.seed);
        gl.uniform1f(p.at('uMusic'), music);
        gl.uniform1f(p.at('uBass'), this.sound.bass);
        gl.uniform1f(p.at('uBeat'), this.sound.beat);
        gl.uniform1f(p.at('uBeats'), this.sound.beats % 1000);
        gl.uniform1f(p.at('uDrive'), this.sound.drive % 3600);
        gl.uniform1fv(p.at('uBands'), this.sound.bands);
        if (effect.source) {
          gl.uniform2f(p.at('uTexSize'), texture?.width ?? 0, texture?.height ?? 0);
          gl.bindTexture(gl.TEXTURE_2D, texture?.handle ?? null);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
    }
  }
}

/** Blendet Flächen samt Ebenen ab, zum Beispiel im Spiel. */
export const dim = (surfaces: Surface[], k: number): Surface[] =>
  surfaces.map((s) => ({ ...s, intensity: s.intensity * k, ...(s.layers ? { layers: s.layers.map((l) => (l.blend === 'add' || l.blend === 'over' ? { ...l, intensity: l.intensity * k } : l)) } : {}) }));

const started = new Date().setHours(0, 0, 0, 0);
/** Gemeinsame Uhr: Vorschau und Beamerfenster zeigen dasselbe Bild. */
export const clock = (): number => ((performance.timeOrigin + performance.now() - started) / 1000) % 7200;
