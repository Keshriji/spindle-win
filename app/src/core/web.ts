/**
 * Web (lock-screen lyric style 7): ported from LockWeb.swift. A spider hangs at the right of a web; every word of a
 * line lands on its own spot, a silk strand shoots from the spider to it. Everything is in "design units" (the size
 * the reference was drawn at) and scaled to the screen. Pure maths; drawing is in renderer/web.ts.
 */
import * as D from './webdata';
import type { LyricLine } from './lrc';
import { mistSmooth } from './mist';

export type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
export const WebSpec = {
  /** Where words can sit, from the spider's chest. 0-4 outer ring, 5-8 middle ring, 9-11 inner ring, 12-14 near the spider. */
  slots: [P(-165, -335), P(-360, -223), P(-453, -55), P(-437, 112), P(-285, 290), P(-280, -172), P(-353, -42), P(-340, 88), P(-222, 227), P(-197, -120), P(-248, -28), P(-240, 63), P(10, -130), P(110, 75), P(150, -235)],
  rings: [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11]], radials: [[0], [1, 5, 9], [2, 6, 10], [3, 7, 11], [4, 8]],
  maxWords: 15, lead: 0.6, tail: 1.1, outro: 0.55, fadeIn: 0.35, smallSize: 26, bigSize: 42, hugeSize: 114,
  cream: { r: 1.0, g: 0.925, b: 0.847 },
} as const;

export interface WebWord { text: string; start: number; global: number }
export interface WebLine { words: WebWord[]; slots: number[]; origin: number; end: number }

/** The generator of the preview page (mulberry32), so a line always gets the same layout. 32-bit arithmetic as in the Swift. */
export class WebRNG {
  private a: number;
  constructor(a: number) { this.a = a >>> 0; }
  next(): number {
    this.a = (this.a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a);
    t = ((t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296.0;
  }
}
/** Which spot each word of the line takes: the first on the outer ring, the last near the middle, the rest shuffled. */
export function webSlots(seed: number, n: number): number[] {
  const r = new WebRNG(Math.imul(seed, 97) + 13), outer = [4, 3, 0, 1, 2], ends = [11, 10, 13, 11, 14];
  const first = outer[Math.min(4, Math.trunc(r.next() * 5))];
  let rest = Array.from({ length: WebSpec.slots.length }, (_, i) => i).filter((i) => i !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.min(i, Math.trunc(r.next() * (i + 1))); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const last = ends[Math.min(4, Math.trunc(r.next() * 5))];
  rest = rest.filter((i) => i !== last);
  const out = [first, ...rest.slice(0, Math.max(0, n - 2))]; if (n > 1) out.push(last);
  return out.slice(0, n);
}

/** WebStageModel.configure: a line's words share its time by length; a line of more than 15 words becomes two webs. */
export function webConfigure(src: LyricLine[]): WebLine[] {
  const out: WebLine[] = []; let global = 0, chunk = 0;
  src.forEach((line, i) => {
    const texts = line.s.split(' ').filter((w) => w !== ''); if (texts.length === 0) return;
    const start = line.t, end = i + 1 < src.length ? src[i + 1].t : start + 4, span = Math.max(0.6, (end - start) * 0.92);
    const weights = texts.map((w) => Math.max([...w].length, 2)), total = weights.reduce((a, b) => a + b, 0); let acc = 0;
    const all: WebWord[] = texts.map((w, g) => { const o = { text: w, start: start + (span * acc) / total, global: global + g }; acc += weights[g]; return o; });
    global += texts.length;
    for (let from = 0; from < all.length; from += WebSpec.maxWords) {
      const part = all.slice(from, from + WebSpec.maxWords), last = part[part.length - 1].start, isLast = from + WebSpec.maxWords >= all.length, stop = isLast ? end : last + 1.2;
      out.push({ words: part, slots: webSlots(chunk, part.length), origin: part[0].start - WebSpec.lead, end: Math.min(stop, last + WebSpec.tail + WebSpec.outro) });
      chunk++;
    }
  });
  return out;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
export interface WebFrame { li: number; cur: number; a: number }
/** Which web is showing, which of its words is being sung (-1 before the first) and the web's opacity (fade in, fade out). */
export function webFrame(lines: WebLine[], pos: number): WebFrame | null {
  let li = -1; for (let i = 0; i < lines.length; i++) { if (pos >= lines[i].origin) li = i; else break; }
  if (li < 0) return null;
  const L = lines[li]; let cur = -1; for (let i = 0; i < L.words.length; i++) if (pos >= L.words[i].start) cur = i;
  return { li, cur, a: clamp((pos - L.origin) / WebSpec.fadeIn) * (1 - clamp((pos - (L.end - WebSpec.outro)) / WebSpec.outro)) };
}
/** The scale and the origin of the design space on the screen. */
export const webScale = (W: number, H: number) => Math.min(W / 820, H / 760) * 0.95;
export const webOrigin = (W: number, H: number, s: number): Pt => P(W / 2 + 150 * s, H / 2 + 10 * s);

/** One strand of silk from the spider's chest to a spot as a polygon: thick at the spider, thin at the word. `bow` bends it. */
export function webStrand(p: Pt, g: number, w: number, bow: number): Pt[] | null {
  if (g <= 0) return null;
  const len = Math.max(1, Math.hypot(p.x, p.y)), nx = -p.y / len, ny = p.x / len, cx = p.x / 2 + nx * len * bow, cy = p.y / 2 + ny * len * bow, steps = 18, pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) { const u = (g * i) / steps, v = 1 - u; pts.push(P(v * v * -6 + 2 * v * u * cx + u * u * p.x, v * v * 2 + 2 * v * u * cy + u * u * p.y)); }
  const left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(steps, i + 1)]; let dx = b.x - a.x, dy = b.y - a.y; const l = Math.max(0.0001, Math.hypot(dx, dy)); dx /= l; dy /= l;
    const k = 1 - (i / steps) * g, hw = (0.7 + w * Math.pow(k, 1.5)) / 2;
    left.push(P(pts[i].x - dy * hw, pts[i].y + dx * hw)); right.push(P(pts[i].x + dy * hw, pts[i].y - dx * hw));
  }
  return [...left, ...right.reverse()];
}
/** The strands drawn for word `i` when `cur` is the word being sung: [grown, width, alpha, bow]. */
export function webStrands(i: number, cur: number, pos: number, start: number): { g: number; w: number; alpha: number; bow: number }[] {
  const g = clamp((pos - start) / 0.14), age = cur - i;
  if (age === 0) return [{ g, w: 18, alpha: 0.16, bow: 0.2 }, { g, w: 7.5, alpha: 0.95, bow: 0.2 }];
  const al = Math.max(0.14, 0.5 - 0.1 * age);
  return [{ g: 1, w: 6.5, alpha: al, bow: 0.06 }, { g: 1, w: 4.5, alpha: al * 0.7, bow: -0.05 }, { g: 1, w: 3, alpha: al * 0.5, bow: 0.11 }];
}
/** How the first strand drops toward the first word before it is sung. */
export const webLeadGrowth = (pos: number, origin: number) => clamp((pos - origin - 0.1) / (WebSpec.lead - 0.1));
/** The ring pulsing round the word being sung: its radius `age` seconds after the word started. */
export const webRingRadius = (age: number) => 17 + 16 * Math.exp(-age * 9);

export interface WebLabel { size: number; alpha: number; y: number; glow: number }
/** Size, opacity and height of the label of word `i` (of `n`), design units. `pY` is its spot's y; `nextStart` is when word i+1 starts. */
export function webLabel(i: number, n: number, cur: number, pos: number, start: number, nextStart: number, pY: number): WebLabel {
  const dy = pY < 0 ? -1 : 1; let size = WebSpec.smallSize, alpha = 0.32, y = pY + dy * 34, glow = 0;
  if (i <= cur) {
    const ag = pos - start;
    if (i === cur) {
      size = WebSpec.bigSize * (1 + 0.25 * Math.exp(-ag * 12)); alpha = 1; y = pY + dy * 46;
      if (i === n - 1) {                                                    // the last word of a line swells huge with a glow
        const e = mistSmooth(ag / 0.3);
        size = WebSpec.bigSize + (WebSpec.hugeSize - WebSpec.bigSize) * e; y = pY + (1 - e) * dy * 46 + e * (pY > 0 ? 150 : -105); glow = 46 * e;
      }
    } else { const k = clamp((pos - nextStart) / 0.25); size = WebSpec.bigSize - 16 * k; alpha = 1 - 0.45 * k; y = pY + dy * (46 - 12 * k); }
  }
  return { size, alpha, y, glow };
}

// ---- the spider -------------------------------------------------------------------------------------------------
const toPts = (a: number[][]): Pt[] => a.map((q) => P(q[0], q[1]));
export const SpiderShapes = {
  body: toPts(D.body), leftOuter: toPts(D.leftOuterHorn), rightOuter: toPts(D.rightOuterHorn),
  leftStart: toPts(D.leftHornStart), leftFull: toPts(D.leftHornFull), rightStart: toPts(D.rightHornStart), rightFull: toPts(D.rightHornFull),
};
const rightmost = (a: Pt[]) => a.reduce((m, q) => (q.x > m.x ? q : m), a[0]), leftmost = (a: Pt[]) => a.reduce((m, q) => (q.x < m.x ? q : m), a[0]);
export const SpiderRoots = { leftInner: rightmost(SpiderShapes.leftStart), rightInner: leftmost(SpiderShapes.rightStart), leftOuter: rightmost(SpiderShapes.leftOuter), rightOuter: leftmost(SpiderShapes.rightOuter) };
/** A horn part-way between its first shape and its fully grown one. */
export function spiderBlend(a: Pt[], b: Pt[], s: number): Pt[] { const n = Math.min(a.length, b.length), out: Pt[] = []; for (let i = 0; i < n; i++) out.push(P(a[i].x + (b[i].x - a[i].x) * s, a[i].y + (b[i].y - a[i].y) * s)); return out; }
/** The walking leg grown to the fraction `g` of its length, as a tapering polygon. */
export function spiderLeg(g: number, pts: [number, number, number][] = D.leg): Pt[] | null {
  if (pts.length < 2) return null;
  const total = pts.length - 1, f = g * total, k = Math.min(total, Math.trunc(f)), u = f - k; const use = pts.slice(0, k + 1).map((q) => ({ x: q[0], y: q[1], w: q[2] }));
  if (k < total) { const a = pts[k], b = pts[k + 1]; use.push({ x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, w: a[2] + (b[2] - a[2]) * u }); }
  const n = use.length; if (n < 2) return null;
  const left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = use[Math.max(0, i - 1)], b = use[Math.min(n - 1, i + 1)]; let dx = b.x - a.x, dy = b.y - a.y; const l = Math.max(0.0001, Math.hypot(dx, dy)); dx /= l; dy /= l;
    const taper = Math.min(1, (n - i) / 3 + 0.35), w = Math.max(1.1, use[i].w / 2) * taper;
    left.push(P(use[i].x - dy * w, use[i].y + dx * w)); right.push(P(use[i].x + dy * w, use[i].y - dx * w));
  }
  return [...left, ...right.reverse()];
}
/** `p` is how far through the line the singer is (0...1), `wob` the shake of a word that has just landed. */
export function spiderParams(p: number, wob: number) {
  const sm = mistSmooth;
  return { s: sm((p - 0.1) / 0.7), t2: sm((p - 0.3) / 0.18), t3: sm((p - 0.5) / 0.18), g: sm((p - 0.6) / 0.32), rock: wob * 0.03 };
}
/** What the spider does at this moment: bob, the wobble after a landing, how far through the line. */
export function spiderMotion(clock: number, cur: number, n: number, pos: number, startOfCur: number) {
  const since = cur >= 0 ? pos - startOfCur : 9;
  return { bob: Math.sin(clock * 1.7) * 4, wob: cur >= 0 ? Math.exp(-since * 9) * Math.sin(since * 40) : 0, progress: n > 1 ? Math.max(0, cur) / (n - 1) : 0 };
}

// ---- the backdrop -----------------------------------------------------------------------------------------------
export const WebFallbackPalette = [[0.94, 0.50, 0.16], [0.62, 0.22, 0.08], [0.98, 0.72, 0.40], [0.40, 0.14, 0.06], [0.88, 0.38, 0.14], [0.70, 0.30, 0.10]] as const;
/** WebPalette.sample: six colours from a 3 x 2 grid of averages of the 64x64 centre crop, made 50% more vivid around their mean. `px` is opaque RGBA. */
export function webSamplePalette(px: Uint8Array | Uint8ClampedArray, side = 64): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let gy = 0; gy < 2; gy++) for (let gx = 0; gx < 3; gx++) {
    let r = 0, g = 0, b = 0, count = 0; const x0 = Math.trunc((gx * side) / 3), x1 = Math.trunc(((gx + 1) * side) / 3), y0 = Math.trunc((gy * side) / 2), y1 = Math.trunc(((gy + 1) * side) / 2);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * side + x) * 4; r += px[o]; g += px[o + 1]; b += px[o + 2]; count++; }
    r /= count * 255; g /= count * 255; b /= count * 255; const mean = (r + g + b) / 3, boost = (v: number) => Math.min(1, Math.max(0, mean + (v - mean) * 1.5));
    out.push([boost(r), boost(g), boost(b)]);
  }
  return out;
}
/** The six washes at time `t` (already multiplied by the flow setting): position, radius and opacity of each. */
export function webWashes(W: number, H: number, t: number, level: number): { x: number; y: number; r: number; alpha: number }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = t * (0.03 + i * 0.007) + i * 1.9;
    return { x: W * (0.5 + 0.42 * Math.sin(a)), y: H * (0.5 + 0.38 * Math.cos(a * 0.83 + i)), r: Math.max(W, H) * (0.36 + 0.08 * Math.sin(a * 1.3)), alpha: Math.min(1, 0.55 + 0.15 * level) };
  });
}
/** The cover layer's slow drift. */
export const webCoverDrift = (W: number, H: number, t: number) => ({ scale: 1.3 + 0.1 * Math.sin(t * 0.037), rot: 0.1 * Math.sin(t * 0.05), dx: -0.06 * W * Math.sin(t * 0.04), dy: 0.05 * H * Math.cos(t * 0.031) });
/** The 128 px film grain tile: premultiplied white with alpha 26, from the generator seeded 7. */
export function webGrain(side = 128): Uint8ClampedArray {
  const px = new Uint8ClampedArray(side * side * 4), rng = new WebRNG(7);
  for (let i = 0; i < side * side; i++) { const v = Math.min(255, Math.trunc(rng.next() * 255)), alpha = 26, pm = Math.trunc((v * alpha) / 255); px[i * 4] = pm; px[i * 4 + 1] = pm; px[i * 4 + 2] = pm; px[i * 4 + 3] = alpha; }
  return px;
}
