import { FluidPalette, FLUID_SIDE, FLUID_TEX_SIDE, FLUID_DEFAULTS, extractPalette, aspectFill, fluidBlendProgress, fluidShownBlur, fluidCoverMix, fluidMotion, FLUID_BLEND_SECONDS } from '../core/fluid';
import { loadHiCover } from './hicover';

/**
 * The Fluid background (FluidAlbumGradient.swift): a slow colour atmosphere from the cover. The palette is read here
 * (64x64, OKLab); the six drifting colour fields, haze, light pools and vignette are one WebGL2 fragment shader,
 * a line-by-line port of the Metal one. The motion clock only advances while drawing, so a pause never makes it jump.
 */
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform vec2 uRes; uniform float uTime, uMixT, uCover, uVig, uHaze, uMotion, uBlur; uniform vec4 uC[8]; uniform sampler2D uTexA, uTexB;
const float TAU = 6.2831853;
float fh(vec2 p) { vec3 p3 = fract(vec3(p.x, p.y, p.x) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = fh(i); float b = fh(i + vec2(1.0, 0.0)); float c = fh(i + vec2(0.0, 1.0)); float d = fh(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
vec3 screenBlend(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
vec3 softLight(vec3 a, vec3 b) { return (1.0 - 2.0 * b) * a * a + 2.0 * b * a; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float fld(vec2 q, vec2 per, vec2 ph, vec2 amp, vec2 base, float sigma, vec2 ax, float ang0, float angSpd, float seed, float T, float asp, float soft) {
  vec2 c = vec2((base.x + amp.x * sin(TAU / per.x * T + ph.x)) * asp, base.y + amp.y * cos(TAU / per.y * T + ph.y));
  float ang = ang0 + angSpd * T; vec2 d = q - c; float ca = cos(ang); float sa = sin(ang);
  vec2 r = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y) / ax;
  float irr = 0.70 + 0.60 * fbm(vec2(q.x * 1.4 + seed + sin(T * 0.03 + seed) * 0.8, q.y * 1.4 + seed * 1.7 + cos(T * 0.026 + seed) * 0.8));
  float sg = sigma * soft * (1.0 + 0.12 * sin(TAU / per.x * 0.6 * T + ph.y));
  float d2 = dot(r, r) / (sg * sg * irr * irr);
  return exp(-0.5 * d2);
}
float breathe(float per, float ph, float T) { return 0.85 + 0.15 * sin(TAU / per * T + ph); }
void main() {
  float T = uTime * uMotion; float asp = uRes.x / uRes.y; vec2 uv = vUv; vec2 p = vec2(uv.x * asp, uv.y);
  float soft = 0.75 + 0.25 * uBlur;
  vec3 c0 = uC[0].rgb; vec3 c1 = uC[1].rgb; vec3 c2 = uC[2].rgb; vec3 c3 = uC[3].rgb; vec3 c4 = uC[4].rgb; vec3 c5 = uC[5].rgb; vec3 c6 = uC[6].rgb; vec3 c7 = uC[7].rgb;
  vec2 wp = p * 0.9;
  float fx = fbm(vec2(wp.x + sin(T * 0.050) * 1.3 + 3.1, wp.y + cos(T * 0.043) * 1.3 + 3.1));
  float fy = fbm(vec2(wp.x + cos(T * 0.037) * 1.3 + 9.7, wp.y + sin(T * 0.057) * 1.3 + 9.7));
  vec2 q = p + (vec2(fx, fy) - 0.44) * 0.55;
  float fl = fbm(vec2(p.x * 0.7 + 4.0 + sin(T * 0.02), p.y * 0.7 + cos(T * 0.017)));
  float lift = 0.15 + 0.35 * fl;
  vec3 col = c3 * (1.0 - lift) + (c0 * 0.22) * lift;
  float w0 = fld(q, vec2(22.0, 17.0), vec2(0.0, 1.3), vec2(0.22, 0.16), vec2(0.33, 0.42), 0.50, vec2(1.25, 0.85), 0.3, 0.020, 1.0, T, asp, soft) * breathe(31.0, 0.5, T);
  col = mix(col, c0, 0.95 * w0);
  float w1 = fld(q, vec2(17.0, 23.0), vec2(2.1, 0.4), vec2(0.20, 0.22), vec2(0.72, 0.36), 0.44, vec2(1.0, 1.15), -0.5, -0.017, 2.3, T, asp, soft) * breathe(27.0, 1.9, T);
  col = mix(col, c1, 0.85 * w1);
  float w2 = fld(q, vec2(26.0, 19.0), vec2(4.0, 2.6), vec2(0.26, 0.14), vec2(0.50, 0.82), 0.38, vec2(1.3, 0.8), 0.9, 0.013, 3.7, T, asp, soft) * breathe(23.0, 3.3, T);
  col = mix(col, c2, 0.55 * w2);
  float w3 = fld(q, vec2(14.0, 11.0), vec2(1.1, 5.0), vec2(0.18, 0.20), vec2(0.20, 0.74), 0.36, vec2(0.9, 1.1), 0.2, -0.024, 5.1, T, asp, soft) * breathe(19.0, 0.2, T);
  col = mix(col, screenBlend(col, c5), 0.55 * w3);
  float w4 = fld(q, vec2(29.0, 21.0), vec2(3.3, 0.9), vec2(0.24, 0.18), vec2(0.66, 0.58), 0.34, vec2(1.1, 0.9), -1.0, 0.015, 6.9, T, asp, soft) * breathe(25.0, 4.4, T);
  col = mix(col, clamp(softLight(col, c7), 0.0, 1.0), 0.22 * w4);
  float w5 = fld(q, vec2(12.0, 15.0), vec2(5.2, 2.2), vec2(0.17, 0.15), vec2(0.42, 0.20), 0.40, vec2(1.2, 0.8), 1.4, 0.022, 8.3, T, asp, soft) * breathe(17.0, 2.5, T);
  col = mix(col, screenBlend(col, c6), 0.40 * w5);
  if (uCover > 0.001) {
    vec2 fillScale = asp >= 1.0 ? vec2(1.0, 1.0 / asp) : vec2(asp, 1.0);
    vec2 cuv = (uv - 0.5) * 0.85 * fillScale + 0.5 + (vec2(fx, fy) - 0.44) * 0.25;
    vec3 sa = textureLod(uTexA, cuv, uBlur * 4.5).rgb; vec3 sb = textureLod(uTexB, cuv, uBlur * 4.5).rgb;
    vec3 cv = pow(max(mix(sa, sb, uMixT), 0.0), vec3(2.2)); float l = luma(cv); cv = l + (cv - l) * 0.8;
    col = mix(col, cv, uCover);
  }
  vec2 hp = vec2(p.x * 0.55 + sin(T * 0.031) * 1.7 + 11.0, p.y * 0.55 + cos(T * 0.027) * 1.4 + 4.0);
  float h1 = fbm(hp); float h2 = fbm(vec2(hp.x * 1.7 + 6.3 + cos(T * 0.021) * 1.1, hp.y * 1.7 + 6.3 + sin(T * 0.019) * 1.1));
  float mask = smoothstep(0.30, 0.72, h1) * (0.6 + 0.4 * h2);
  vec3 hc = c4 * 0.55 + c0 * 0.45; float hl = luma(hc); hc = hl + (hc - hl) * 0.65;
  col = mix(col, screenBlend(col, hc), mask * uHaze * 0.16);
  vec2 l1 = vec2((0.30 + 0.16 * sin(TAU / 31.0 * T + 0.4)) * asp, 0.30 + 0.12 * cos(TAU / 27.0 * T + 2.0));
  vec2 l2 = vec2((0.72 + 0.14 * sin(TAU / 37.0 * T + 3.6)) * asp, 0.70 + 0.12 * cos(TAU / 29.0 * T + 1.1));
  float g1 = exp(-dot(p - l1, p - l1) / (2.0 * 0.34 * 0.34)); float g2 = exp(-dot(p - l2, p - l2) / (2.0 * 0.30 * 0.30));
  col += c4 * (g1 * 0.10 * 0.6 + g2 * 0.08 * 0.6);
  float vd = length(vec2(uv.x - 0.5, (uv.y - 0.5) * 0.9));
  col *= 1.0 - uVig * smoothstep(0.30, 0.85, vd);
  col = col / (1.0 + 0.10 * col);
  col = max(col, 0.0);
  vec3 srgb = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, greaterThan(col, vec3(0.0031308)));
  srgb += (fh(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
}`;
const VERT = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
// Same vertex stage as the Metal source: uv = (p.x, 1 - p.y), so uv.y = 0 is the top of the screen (as the texture and framebuffer origin make it in Metal).

export interface FluidInfo { palette: FluidPalette; tex: Uint8Array }
/** Reads a cover into its palette (64x64) and the 256x256 colour texture, both aspect-filled over black. */
export function fluidInfoFrom(cover: HTMLCanvasElement): FluidInfo {
  const read = (side: number) => {
    const c = document.createElement('canvas'); c.width = c.height = side; const x = c.getContext('2d', { willReadFrequently: true })!;
    x.fillStyle = '#000'; x.fillRect(0, 0, side, side); x.imageSmoothingQuality = 'high'; const r = aspectFill(cover.width, cover.height, side); x.drawImage(cover, r.x, r.y, r.w, r.h);
    return new Uint8Array(x.getImageData(0, 0, side, side).data.buffer);
  };
  return { palette: extractPalette(read(FLUID_SIDE)), tex: read(FLUID_TEX_SIDE) };
}

export class FluidBackdrop {
  private gl: WebGL2RenderingContext | null; private prog: WebGLProgram | null = null; private loc: Record<string, WebGLUniformLocation | null> = {};
  private texA: WebGLTexture | null = null; private texB: WebGLTexture | null = null; failed = '';
  private clock = 0; private lastTick = 0; private from = FluidPalette.quiet(); private target = FluidPalette.quiet(); private blendStart = -100; private shownBlur = -1;
  private loaded: string | null | undefined; private token = 0;
  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!this.gl) { this.failed = 'WebGL2 is not available'; return; }
    const gl = this.gl, sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) ?? 'shader'); return o; };
    try {
      const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      this.prog = p; for (const n of ['uRes', 'uTime', 'uMixT', 'uCover', 'uVig', 'uHaze', 'uMotion', 'uBlur', 'uC', 'uTexA', 'uTexB']) this.loc[n] = gl.getUniformLocation(p, n);
    } catch (e) { this.failed = `the Fluid shader did not compile: ${(e as Error).message}`; console.warn(this.failed); return; }
    const quiet = this.makeTexture(new Uint8Array(FLUID_SIDE * FLUID_SIDE * 4).fill(24), FLUID_SIDE); this.texA = this.texB = quiet;
  }
  private makeTexture(rgba: Uint8Array, side: number): WebGLTexture | null {
    const gl = this.gl; if (!gl) return null; const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    return t;
  }
  /** Starts easing toward a new cover. Whatever is on screen right now becomes the starting point, so a change in the middle of a change is still smooth. */
  apply(info: FluidInfo): void {
    const gl = this.gl; if (!gl) return;
    const newTex = this.makeTexture(info.tex, FLUID_TEX_SIDE), t = fluidBlendProgress(this.clock, this.blendStart), old = [this.texA, this.texB];
    this.from = FluidPalette.mix(this.from, this.target, t);
    if (t > 0.5) this.texA = this.texB;
    this.texB = newTex ?? this.texB; this.target = info.palette; this.blendStart = this.clock;
    for (const o of old) if (o && o !== this.texA && o !== this.texB) gl.deleteTexture(o);
  }
  /** A new cover (or none). A failed read leaves what is showing, as the Swift does. */
  async setCover(url: string | null | undefined): Promise<void> {
    if (url === this.loaded) return; this.loaded = url; const mine = ++this.token;
    if (!url) return;
    const cover = await loadHiCover(url); if (mine !== this.token || !cover) return;
    this.apply(fluidInfoFrom(cover));
  }
  /** One frame at the canvas's current pixel size. `nowMs` is performance.now(). */
  draw(nowMs: number, blur: number): void {
    const gl = this.gl; if (!gl || !this.prog) return;
    const dt = this.lastTick === 0 ? 0 : Math.min(Math.max((nowMs - this.lastTick) / 1000, 0), 0.1); this.lastTick = nowMs; this.clock += dt;
    const mixT = fluidBlendProgress(this.clock, this.blendStart); this.shownBlur = fluidShownBlur(this.shownBlur, Math.min(Math.max(blur, 0), 1), dt);
    const colours = FluidPalette.mix(this.from, this.target, mixT).linearColours();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.useProgram(this.prog);
    gl.uniform2f(this.loc.uRes, this.canvas.width, this.canvas.height); gl.uniform1f(this.loc.uTime, this.clock); gl.uniform1f(this.loc.uMixT, mixT); gl.uniform1f(this.loc.uCover, fluidCoverMix(this.shownBlur));
    gl.uniform1f(this.loc.uVig, FLUID_DEFAULTS.vignette); gl.uniform1f(this.loc.uHaze, FLUID_DEFAULTS.haze); gl.uniform1f(this.loc.uMotion, fluidMotion(matchMedia('(prefers-reduced-motion: reduce)').matches)); gl.uniform1f(this.loc.uBlur, this.shownBlur);
    gl.uniform4fv(this.loc.uC, colours);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texA); gl.uniform1i(this.loc.uTexA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texB); gl.uniform1i(this.loc.uTexB, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
export { FLUID_BLEND_SECONDS };
