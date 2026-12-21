import { AuraChunk } from '../core/aura';
import { MistSpec, MistTimeline, MistPlayhead, mistIconKey, mistUniforms, appKitToCssWeight, upgradedCoverURL } from '../core/mist';
export { upgradedCoverURL };
import type { RGB } from '../core/okcolor';
import { FONT, rgbCss } from './shared';
import { glyph } from './stages';

/** Mist (LockMist.swift): the words on a 2D canvas, the cover and fog in a WebGL2 fragment shader. */

// ---- the words -------------------------------------------------------------------------------------------------
const meas = document.createElement('canvas').getContext('2d')!;
const widthCache = new Map<string, number>();
/** MistFont.width: the word at weight `weight` (AppKit scale) with Mist's tracking. */
export function mistMeasure(text: string, fs: number, weight: number): number {
  const key = `${text}|${fs.toFixed(2)}|${weight}`; let w = widthCache.get(key);
  if (w === undefined) {
    meas.font = `${appKitToCssWeight(weight)} ${fs}px ${FONT}`; (meas as unknown as { letterSpacing: string }).letterSpacing = `${MistSpec.tracking * fs}px`;
    w = meas.measureText(text).width; widthCache.set(key, w); if (widthCache.size > 600) widthCache.clear();
  }
  return w;
}
/** Only words whose picture we can draw get the 0.7 em of room for it (SF Symbols cannot ship; see the glyph table in stages.ts). */
const drawableIcon = (text: string): string | null => { const k = mistIconKey(text); return k && glyph(k) ? k : null; };

let cacheKey = '', cached: MistTimeline | null = null;
/** One shared timeline per lyrics / screen size / weight (MistTimeline.make). */
export function mistTimeline(chunks: AuraChunk[], W: number, H: number, weight: number): MistTimeline {
  const key = `${chunks.length}|${chunks.map((c) => `${c.start}:${c.text}`).join('|')}|${Math.round(W)}x${Math.round(H)}|${weight}`;
  if (key !== cacheKey || !cached) { cached = new MistTimeline(chunks, W, H, weight, mistMeasure, drawableIcon); cacheKey = key; }
  return cached;
}

export function drawMistStage(ctx: CanvasRenderingContext2D, W: number, H: number, tl: MistTimeline, pos: number, strength: number, weight: number, colourFor: (k: number) => RGB): void {
  if (tl.chunks.length === 0) { ctx.save(); ctx.font = `500 ${H * 0.04}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('No synced lyrics found', W / 2, H / 2); ctx.restore(); return; }
  const c = tl.curIndex(pos), lo = Math.max(0, c - 1), hi = Math.min(tl.chunks.length - 1, c + 3);
  for (let k = hi; k >= lo; k--) drawWord(ctx, tl, k, pos, strength, weight, colourFor);          // farthest first, so the word in front is on top
}
function drawWord(ctx: CanvasRenderingContext2D, tl: MistTimeline, k: number, pos: number, strength: number, weight: number, colourFor: (k: number) => RGB): void {
  const p0 = tl.pose(k, pos, strength); if (!p0) return;
  const sp = tl.spots[k], chunk = tl.chunks[k], fs = sp.fs, path = sp.icon ? glyph(sp.icon) : null;
  const tone = p0.pale ? '#fff' : rgbCss(colourFor(chunk.id)), tw = mistMeasure(chunk.text, fs, weight), total = tw + (path ? fs * 0.7 : 0);
  const paint = (a: number, shadow: boolean, q: { x: number; y: number; s: number; r: number }) => {
    ctx.save(); ctx.globalAlpha = a;
    if (shadow) { const d = devicePixelRatio; ctx.shadowColor = `rgba(0,0,0,${MistSpec.shadowAlpha})`; ctx.shadowBlur = 2 * fs * 0.08 * q.s * d; ctx.shadowOffsetY = fs * 0.03 * q.s * d; }   // SwiftUI radius = half a canvas blur; canvas shadows ignore the transform
    ctx.translate(q.x, q.y); ctx.rotate((q.r * Math.PI) / 180); ctx.scale(q.s, q.s);
    ctx.font = `${appKitToCssWeight(weight)} ${fs}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; (ctx as unknown as { letterSpacing: string }).letterSpacing = `${MistSpec.tracking * fs}px`;
    ctx.fillStyle = tone; ctx.fillText(chunk.text, -total / 2, 0);
    if (path) { const isz = fs * 0.5; ctx.translate(-total / 2 + tw + fs * 0.2, -isz / 2); ctx.scale(isz / 24, isz / 24); ctx.fill(path); }
    ctx.restore();
  };
  if (!p0.moving) { paint(p0.a, true, p0); return; }
  // Moving: the word is drawn at 18 instants inside the shutter time and the copies add up, so it smears along its own path.
  const n = 18, exiting = tl.curIndex(pos) >= 1 && k === tl.curIndex(pos) - 1, shutter = exiting ? MistSpec.exitShutter : MistSpec.enterShutter;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const q = tl.pose(k, pos - (shutter * i) / (n - 1), strength); if (q) paint(q.a / n, false, q); }
  ctx.restore();
}

// ---- the cover and the fog -------------------------------------------------------------------------------------
/** The GLSL ES 3.00 port of mist_fragment (Metal). smoothstep is spelled out: GLSL leaves reversed edges undefined. */
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform vec2 uRes; uniform float uAsp, uTime, uFog, uVeil, uBank, uBreath, uDrift, uRoll, uMist, uPush; uniform vec2 uFocus, uCam; uniform sampler2D uTex;
float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float mhash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float mnoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mhash(i), mhash(i + vec2(1.0, 0.0)), f.x); float b = mix(mhash(i + vec2(0.0, 1.0)), mhash(i + vec2(1.0, 1.0)), f.x); return mix(a, b, f.y); }
float mfbm(vec2 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 5; i++) { s += a * mnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s; }
vec2 mcover(vec2 uv, float asp, vec2 res) { float sa = res.x / res.y; vec2 s = (asp > sa) ? vec2(sa / asp, 1.0) : vec2(1.0, asp / sa); return (uv - 0.5) * s + 0.5; }
void main() {
  vec2 uv = vUv;
  vec2 pp = uv - 0.5; float cr = cos(uRoll); float sr = sin(uRoll);
  pp = vec2(cr * pp.x - sr * pp.y, sr * pp.x + cr * pp.y);
  pp = pp / (1.0 + dot(pp, vec2(uCam.x, -uCam.y)) * 1.6);
  vec2 cuv = mcover(vec2(pp.x + 0.5, 1.0 - (pp.y + 0.5)), uAsp, uRes);
  cuv = (cuv - 0.5) / (1.10 + uPush) + 0.5;
  cuv += vec2(-uCam.x, uCam.y) * 1.1;
  cuv.y -= uDrift;
  float t = uTime * 0.06;
  vec2 q = uv * vec2(1.7, 1.1) * 1.3;
  vec2 w = vec2(mfbm(q + vec2(0.0, t)), mfbm(q + vec2(5.2, 1.3) - t));
  float n = mfbm(q + 2.0 * w + vec2(t * 0.7, -t * 0.4));
  float ss = 0.5 * uv.x + 0.5 * uv.y;
  float wipe = sst(0.0, 0.32, uFog * 1.5 + uBreath * 0.05 - (1.0 - ss) + (n - 0.5) * 0.7);
  float centre = 1.0 - sst(0.0, 0.75, length((uv - vec2(0.5, 0.42)) * vec2(1.0, 0.85)));
  float bank = sst(0.0, 0.9, 1.0 - uv.y) * (1.0 - sst(0.0, 0.8, abs(uv.x - 0.5)));
  float focus = 1.0 - sst(0.0, 0.55, length((uv - uFocus) * vec2(1.0, 1.5)));
  float lobe = mix(centre, bank, uBank) * 0.5 + focus * 0.6;
  float thick = clamp(wipe * (0.72 + 0.28 * lobe) * min(1.0, uFog * 3.0), 0.0, 1.0);
  float cloud = sst(0.40, 0.82, n + 0.06 * sin(uTime * 0.9));
  thick = max(thick, cloud * uMist);
  vec2 warp = (w - 0.5) * 0.07 * thick;
  float mipBias = 2.0 + 1.2 * (0.5 + 0.5 * sin(uTime * 1.3)) + uBreath;
  vec3 sharp = texture(uTex, cuv).rgb;
  vec3 soft = texture(uTex, cuv + warp, mipBias).rgb;
  float l = dot(soft, vec3(0.299, 0.587, 0.114));
  soft = mix(vec3(l), soft, 0.85);
  vec3 veil = vec3(uVeil) + 0.20 * lobe * uFog;
  vec3 fogCol = mix(soft * 1.15 + 0.06, veil, 0.40);
  vec3 col = mix(sharp, fogCol, thick);
  col += 0.10 * lobe * max(uFog, cloud * uMist);
  float v = sst(1.05, 0.35, length((uv - 0.5) * vec2(1.0, 0.9)));
  col *= mix(0.55, 1.0, v);
  col += (mhash(uv * uRes + uTime) - 0.5) * 0.022;
  outColor = vec4(col, 1.0);
}`;
const VERT = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const U = ['uRes', 'uAsp', 'uTime', 'uFog', 'uVeil', 'uBank', 'uBreath', 'uDrift', 'uRoll', 'uMist', 'uPush', 'uFocus', 'uCam'] as const;

export class MistBackdrop {
  private gl: WebGL2RenderingContext | null; private prog: WebGLProgram | null = null; private tex: WebGLTexture | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {}; private aspect = 1; private token = 0; private loaded: string | null | undefined; failed = '';
  private head = new MistPlayhead(); born = performance.now();
  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!this.gl) { this.failed = 'WebGL2 is not available'; return; }
    const gl = this.gl, sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
    try {
      const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      this.prog = p; for (const n of [...U, 'uTex']) this.loc[n] = gl.getUniformLocation(p, n);
    } catch (e) { this.failed = `the Mist shader did not compile: ${(e as Error).message}`; console.warn(this.failed); return; }
    this.upload(null);
  }
  /** Reset the schedule clock (the Swift counts the fog from when the screen opened). */
  restart(): void { this.born = performance.now(); this.head.reset(); }
  /** A new cover (data: URL), or null for the dark placeholder. Loaded at up to 1400 px, with a mip chain for the soft copy. */
  async setCover(url: string | null): Promise<void> {
    if (url === this.loaded) return; this.loaded = url; const mine = ++this.token;
    if (!url) { this.upload(null); return; }
    const img = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });
    if (mine !== this.token) return;
    if (!img) { console.warn('Mist: the cover could not be loaded'); this.upload(null); return; }
    const longest = Math.max(img.naturalWidth, img.naturalHeight), k = longest > 1400 ? 1400 / longest : 1;
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    this.upload(c);
  }
  private upload(src: HTMLCanvasElement | null): void {
    const gl = this.gl; if (!gl) return;
    if (this.tex) gl.deleteTexture(this.tex);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (src) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); this.aspect = src.width / Math.max(src.height, 1); }
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([24, 24, 24, 255])); this.aspect = 1; }   // the placeholder
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  /** One frame. `rawPos` is the playback position (filtered here so the camera never jumps back), `now` is performance.now(). */
  draw(now: number, rawPos: number, tl: MistTimeline | null, fogAmount: number, camera: number): void {
    const gl = this.gl; if (!gl || !this.prog) return;
    const u = mistUniforms({ resW: this.canvas.width, resH: this.canvas.height, aspect: this.aspect, since: (now - this.born) / 1000, pos: this.head.filtered(rawPos), amount: fogAmount, camera, timeline: tl });
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.useProgram(this.prog);
    gl.uniform2f(this.loc.uRes, u[0], u[1]); gl.uniform1f(this.loc.uAsp, u[2]); gl.uniform1f(this.loc.uTime, u[3]); gl.uniform1f(this.loc.uFog, u[4]); gl.uniform1f(this.loc.uVeil, u[5]); gl.uniform1f(this.loc.uBank, u[6]);
    gl.uniform1f(this.loc.uBreath, u[7]); gl.uniform1f(this.loc.uDrift, u[8]); gl.uniform1f(this.loc.uRoll, u[9]); gl.uniform1f(this.loc.uMist, u[10]); gl.uniform1f(this.loc.uPush, u[11]);
    gl.uniform2f(this.loc.uFocus, u[12], u[13]); gl.uniform2f(this.loc.uCam, u[14], u[15]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(this.loc.uTex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
