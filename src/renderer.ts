import { EFFECTS, effectById, type Effect } from './effects';
import { bounds } from './geometry';
import { MAX_POINTS, shapeOf, VIRTUAL_HEIGHT, type Surface } from './model';

const VERTEX = `#version 300 es
in vec2 pos;
void main() { gl_Position = vec4(pos, 0., 1.); }`;

const fragment = (e: Effect): string => `#version 300 es
precision highp float;
uniform vec2 uCanvas, uVirtual, uSz;
uniform vec2 uPts[${MAX_POINTS}];
uniform int uN;
uniform mat3 uToUv;
uniform vec3 uC1, uC2;
uniform float uT, uScale, uIntensity, uSeed;
out vec4 frag;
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
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 fx() {
${e.glsl}
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uCanvas * uVirtual;
  float best = 1e9;
  bool inside = false;
  total = 0.;
  for (int i = 0; i < uN; i++) {
    vec2 a = uPts[i], b = uPts[(i + 1) % uN], pa = px - a, ba = b - a;
    float len = length(ba), h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
    float dist = length(pa - ba * h);
    if (dist < best) { best = dist; per = total + h * len; }
    total += len;
    if ((a.y > px.y) != (b.y > px.y) && px.x < ba.x * (px.y - a.y) / ba.y + a.x) inside = !inside;
  }
  d = inside ? best : -best;
  float soft = uVirtual.y / uCanvas.y;
  float mask = smoothstep(-.5 * soft, .5 * soft, d);
  if (mask <= 0.) discard;
  vec3 h = uToUv * vec3(px, 1.);
  uv = h.xy / h.z;
  S = uScale;
  sz = uSz / S;
  q = uv * sz;
  t = uT;
  seed = uSeed;
  c1 = uC1;
  c2 = uC2;
  d = max(d, 0.);
  frag = vec4(clamp(fx() * uIntensity, 0., 1.) * mask, mask);
}`;

interface Program {
  handle: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export class Renderer {
  private gl: WebGL2RenderingContext;
  private programs = new Map<string, Program>();

  constructor(readonly canvas: HTMLCanvasElement) {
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
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 1);
  }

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
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        console.error(`Shader „${effect.id}“: ${gl.getShaderInfoLog(shader)}`);
      }
    }
    gl.bindAttribLocation(handle, 0, 'pos');
    gl.linkProgram(handle);
    const locations = new Map<string, WebGLUniformLocation | null>();
    const program: Program = {
      handle,
      at: (name) => {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(handle, name));
        return locations.get(name)!;
      },
    };
    this.programs.set(effect.id, program);
    return program;
  }

  /** Lädt alle Shader vorab, damit der erste Effektwechsel nicht ruckelt. */
  warmUp(): void {
    EFFECTS.forEach((e) => this.program(e));
  }

  draw(surfaces: Surface[], aspect: number, seconds: number): void {
    const gl = this.gl;
    const { width, height } = this.canvas;
    gl.viewport(0, 0, width, height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    const k = height / VIRTUAL_HEIGHT;
    for (const s of surfaces) {
      if (!s.visible) continue;
      const shape = shapeOf(s, aspect);
      if (!shape) continue;
      const b = bounds(shape.outline);
      const kx = width / (VIRTUAL_HEIGHT * aspect);
      const w = Math.ceil(b.w * kx) + 4;
      const h = Math.ceil(b.h * k) + 4;
      gl.scissor(Math.floor(b.x * kx) - 2, Math.floor(height - (b.y + b.h) * k) - 2, w, h);
      const p = this.program(effectById(s.effect));
      gl.useProgram(p.handle);
      gl.uniform2f(p.at('uCanvas'), width, height);
      gl.uniform2f(p.at('uVirtual'), VIRTUAL_HEIGHT * aspect, VIRTUAL_HEIGHT);
      gl.uniform2f(p.at('uSz'), shape.size.x, shape.size.y);
      gl.uniform2fv(p.at('uPts'), shape.outline.flatMap((v) => [v.x, v.y]));
      gl.uniform1i(p.at('uN'), shape.outline.length);
      gl.uniformMatrix3fv(p.at('uToUv'), true, shape.toUv);
      gl.uniform3fv(p.at('uC1'), rgb(s.color1));
      gl.uniform3fv(p.at('uC2'), rgb(s.color2));
      gl.uniform1f(p.at('uT'), seconds * s.speed);
      gl.uniform1f(p.at('uScale'), s.scale);
      gl.uniform1f(p.at('uIntensity'), s.intensity);
      gl.uniform1f(p.at('uSeed'), s.seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
}

const started = new Date().setHours(0, 0, 0, 0);
/** Gemeinsame Uhr: Vorschau und Beamerfenster zeigen dasselbe Bild. */
export const clock = (): number => ((performance.timeOrigin + performance.now() - started) / 1000) % 7200;
