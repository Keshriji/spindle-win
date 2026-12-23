/**
 * Polaris (lock-screen lyric style 14): ported from Polaris/*.swift. Every word is a node of a thin star-map; the whole
 * frame is computed from one number, the lyric progress. Pure maths; drawing is in renderer/polaris.ts.
 */
import { OrbitWord, orbitLerp } from './orbit';
import { RGB, rgb, lch, fromLCH, mix } from './okcolor';
import { GlowPalette, NEUTRAL_PALETTE } from './artwork';

export interface Pt { x: number; y: number }
export interface PNode { index: number; group: number; local: number; layout: Pt; parents: number[]; labelSide: number; bigPlacement: number }
export interface DrawNode { index: number; position: Pt; alpha: number; activeness: number; ring: number; offset: number }
export interface DrawEdge { a: Pt; b: Pt; alpha: number; selected: boolean }
export interface NodeLabel { index: number; text: string; center: Pt; em: number; opacity: number; activeness: number }
export interface PolarisFrame { nodes: DrawNode[]; edges: DrawEdge[]; labels: NodeLabel[] }

const M = (1n << 64n) - 1n;
/** Deterministic pseudo-random 0...1 (the same song always gets the same network): SplitMix64 finaliser, `x % 100000 / 100000`. */
export function polarisRnd(i: number, salt: number): number {
  let x = BigInt.asUintN(64, BigInt(i * 7919 + salt * 104729 + 12345));
  x = ((x ^ (x >> 30n)) * 0xBF58476D1CE4E5B9n) & M; x = ((x ^ (x >> 27n)) * 0x94D049BB133111EBn) & M; x = x ^ (x >> 31n);
  return Number(x % 100000n) / 100000;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Distance in screen-ish units (layout x units are ~2x wider than y units on screen). */
const dist = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * 2.08, (a.y - b.y) * 0.5);

export class PolarisEngine {
  groups: [number, number][] = []; nodes: PNode[] = [];
  maxNodesPerGroup = 22; maxLinesPerGroup = 4; phraseGap = 1.6; typeScale = 1;
  constructor(readonly words: OrbitWord[]) { this.buildGroups(); this.buildNodes(); }
  private buildGroups(): void {
    const w = this.words; if (w.length === 0) return;
    let start = 0, firstLine = w[0].lineIndex;
    for (let i = 1; i < Math.max(1, w.length); i++) {
      if (i >= w.length) break;
      const gap = w[i].start - w[i - 1].end, tooMany = i - start >= this.maxNodesPerGroup, newLine = w[i].lineIndex !== w[i - 1].lineIndex, tooManyLines = newLine && w[i].lineIndex - firstLine >= this.maxLinesPerGroup;
      if (gap > this.phraseGap || tooMany || tooManyLines) { this.groups.push([start, i]); start = i; firstLine = w[i].lineIndex; }
    }
    this.groups.push([start, w.length]);
  }
  private buildNodes(): void {
    this.nodes = [];
    this.groups.forEach(([lo, hi], gi) => {
      for (let i = lo; i < hi; i++) {
        const l = i - lo, salt = gi * 31 + 7, baseX = l * 0.05; let pos: Pt = { x: baseX, y: 0.5 }, bestScore = -Number.MAX_VALUE;
        for (let t = 0; t < 8; t++) {
          const cand: Pt = { x: baseX + (polarisRnd(i, salt + 10 + t * 3) - 0.5) * 0.24, y: 0.06 + 0.88 * polarisRnd(i, salt + 11 + t * 3) };
          if (!(l > 0)) { pos = { x: baseX, y: 0.2 + 0.6 * polarisRnd(i, salt + 1) }; break; }
          let minD = Number.MAX_VALUE; for (let j = lo; j < i; j++) minD = Math.min(minD, dist(this.nodes[j].layout, cand));
          const dPrev = dist(this.nodes[i - 1].layout, cand), score = minD - Math.max(0, dPrev - 0.30) * 2 - Math.max(0, 0.10 - dPrev) * 3;
          if (score > bestScore) { bestScore = score; pos = cand; }
        }
        const parents: number[] = [];
        if (l > 0) {
          parents.push(i - 1);
          const r = polarisRnd(i, salt + 3), extra = r < 0.35 ? 0 : r < 0.90 ? 1 : 2, from = Math.max(lo, i - 8);
          const cands = Array.from({ length: Math.max(0, i - 1 - from) }, (_, k) => from + k).sort((a, b) => dist(this.nodes[a].layout, pos) - dist(this.nodes[b].layout, pos));
          for (const c of cands.slice(0, extra)) parents.push(c);
          if (l > 8 && polarisRnd(i, salt + 4) < 0.10) { const far = lo + Math.trunc(polarisRnd(i, salt + 5) * (l - 8)); if (!parents.includes(far)) parents.push(far); }   // a long angular reach back
        }
        const v = polarisRnd(i, salt + 7);
        this.nodes.push({ index: i, group: gi, local: l, layout: pos, parents, labelSide: Math.trunc(polarisRnd(i, salt + 6) * 4) % 4, bigPlacement: v < 0.68 ? 0 : v < 0.84 ? 1 : 2 });
      }
    });
  }
  /** Natural size: layout x 0...1 is about 1.2 x the width, y 0...1 about 0.46 x the height. */
  private natural = (W: number, H: number): [number, number] => [W * 1.3, H * 0.50];
  /** Fit for "word at local index kk is being sung" (nodes up to kk+1 are showing). */
  fit(range: [number, number], kk: number, W: number, H: number): { lcx: number; lcy: number; s: number } {
    const n = range[1] - range[0], v = Math.min(n, Math.max(1, kk + 2)); let minX = Number.MAX_VALUE, maxX = -Number.MAX_VALUE, minY = Number.MAX_VALUE, maxY = -Number.MAX_VALUE;
    for (let i = range[0]; i < range[0] + v; i++) { const p = this.nodes[i].layout; minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    const [nx, ny] = this.natural(W, H), bw = (maxX - minX) * nx, bh = (maxY - minY) * ny; let s = 1;
    if (bw > W * 0.62) s = Math.min(s, (W * 0.62) / bw); if (bh > H * 0.42) s = Math.min(s, (H * 0.42) / bh);
    return { lcx: (minX + maxX) / 2, lcy: (minY + maxY) / 2, s: Math.max(0.45, s) };
  }
  /** One frame from the progress. `widthPerEm` measures a word in em (bold system face). */
  frame(p: number, W: number, H: number, widthPerEm: (t: string) => number): PolarisFrame {
    const out: PolarisFrame = { nodes: [], edges: [], labels: [] };
    if (this.words.length === 0 || !(W > 1)) return out;
    const [nx, ny] = this.natural(W, H), hScale = H / 900;
    this.groups.forEach((range, gi) => {
      const first = range[0], last = range[1] - 1;
      const aIn = gi === 0 ? 1 : smooth(first - 0.8, first - 0.1, p), aOut = gi === this.groups.length - 1 ? 1 : 1 - smooth(last + 0.25, last + 0.95, p), ga = aIn * aOut;
      if (ga < 0.01) return;
      const base = Math.floor(p), f = p - base, kk = base - first, fa = this.fit(range, kk, W, H), fb = this.fit(range, kk + 1, W, H);
      const T = { lcx: orbitLerp(fa.lcx, fb.lcx, f), lcy: orbitLerp(fa.lcy, fb.lcy, f), s: orbitLerp(fa.s, fb.s, f) };
      const px = (lp: Pt): Pt => ({ x: W * 0.47 + (lp.x - T.lcx) * nx * T.s, y: H * 0.47 + (lp.y - T.lcy) * ny * T.s });
      const spawn = new Map<number, number>(), pos = new Map<number, Pt>();
      for (let i = range[0]; i < range[1]; i++) {            // nodes glide out from their parent as they appear
        const sp = smooth(i - 1.8, i - 0.8, p); if (sp <= 0) continue;
        const n = this.nodes[i], from = n.parents.length ? this.nodes[n.parents[0]].layout : n.layout;
        spawn.set(i, sp); pos.set(i, px({ x: orbitLerp(from.x, n.layout.x, sp), y: orbitLerp(from.y, n.layout.y, sp) }));
      }
      for (let i = range[0]; i < range[1]; i++) {
        const sp = spawn.get(i), pt = pos.get(i); if (sp === undefined || !pt) continue;
        const n = this.nodes[i], d = i - p, act = Math.max(0, 1 - Math.abs(d)), a = act * act * (3 - 2 * act);
        const ring = d < -1 ? 0 : d < 0 ? 1 + d : d < 1 ? 1 - 0.5 * d : d < 2 ? 0.5 * (2 - d) : 0;
        out.nodes.push({ index: i, position: pt, alpha: ga * Math.min(1, sp * 1.6), activeness: a, ring, offset: d });
        for (const par of n.parents) {                      // edges grow from the parent toward this node
          const pp = pos.get(par); if (!pp) continue;
          const end = { x: orbitLerp(pp.x, pt.x, sp), y: orbitLerp(pp.y, pt.y, sp) }, da = par - p, touches = Math.abs(d) < 0.8 || Math.abs(da) < 0.8, ghost = d > 0.5;
          out.edges.push({ a: pp, b: end, alpha: ga * Math.min(1, sp * 1.4) * (ghost ? 0.55 : 0.92), selected: touches });
        }
        // label: a word stays large for a while after it is sung, then settles into a small label
        const sa = d >= 0 ? Math.max(0, 1 - d) : Math.pow(Math.max(0, 1 + d / 2.2), 1.2), size01 = sa * sa * (3 - 2 * sa), wpe = widthPerEm(this.words[i].text);
        const small = 0.024 * H * this.typeScale, big = Math.max(0.035 * H, Math.min(0.052 * H * this.typeScale, (0.40 * W) / Math.max(1, wpe))), em = orbitLerp(small, big, size01), w = wpe * em, s = hScale;
        const smallOff: Pt = n.labelSide === 0 ? { x: w / 2 + 7 * s, y: 14 * s } : n.labelSide === 1 ? { x: -w / 2 - 7 * s, y: 14 * s } : n.labelSide === 2 ? { x: 0, y: -16 * s } : { x: 0, y: 18 * s };
        const bigOff: Pt = n.bigPlacement === 1 ? { x: w / 2 + 0.055 * H, y: 0.004 * H } : n.bigPlacement === 2 ? { x: 0, y: -0.085 * H } : { x: 0, y: 0.085 * H };
        const c = { x: pt.x + orbitLerp(smallOff.x, bigOff.x, size01), y: pt.y + orbitLerp(smallOff.y, bigOff.y, size01) }, margin = 0.02 * W;
        c.x = Math.min(Math.max(c.x, w / 2 + margin), W - w / 2 - margin); c.y = Math.min(Math.max(c.y, 0.05 * H), 0.97 * H);
        const op = d < 0 ? Math.max(0.62, 1 + 0.045 * d) : d < 1 ? 1 : 0.65;     // sung words fade slowly; the next word waits as a dim ghost
        out.labels.push({ index: i, text: this.words[i].text, center: c, em, opacity: ga * Math.min(1, sp * 1.6) * op, activeness: size01 });
      }
    });
    return out;
  }
}

// ---- colour -----------------------------------------------------------------------------------------------------
export interface PolarisPalette { primaryLine: RGB; secondaryLine: RGB; node: RGB; highlight: RGB; activeLyric: RGB; label: RGB; ring: RGB; glow: RGB }
export const POLARIS_NEUTRAL: PolarisPalette = {
  primaryLine: rgb(0.78, 0.80, 0.86), secondaryLine: rgb(0.92, 0.93, 0.97), node: rgb(0.97, 0.97, 1.0), highlight: rgb(0.99, 0.99, 1.0),
  activeLyric: rgb(0.95, 0.95, 0.97), label: rgb(0.82, 0.84, 0.90), ring: rgb(0.88, 0.90, 0.95), glow: rgb(0.85, 0.87, 0.93),
};
const KEYS: (keyof PolarisPalette)[] = ['primaryLine', 'secondaryLine', 'node', 'highlight', 'activeLyric', 'label', 'ring', 'glow'];
export function blendPolaris(a: PolarisPalette, b: PolarisPalette, t: number): PolarisPalette { const o = {} as PolarisPalette; for (const k of KEYS) o[k] = mix(a[k], b[k], t); return o; }
/** ConstellationPaletteGenerator.palette(from:): thin lines need luminance to read on any backdrop, so they stay bright and clearly coloured. */
export function polarisPalette(g: GlowPalette): PolarisPalette {
  if (JSON.stringify(g) === JSON.stringify(NEUTRAL_PALETTE)) return POLARIS_NEUTRAL;
  const p = lch(g.outerBloomColor), h = p.h; // primaryGlowColor is the outer bloom
  const line = fromLCH(Math.min(0.86, Math.max(0.72, p.L)), Math.min(0.22, Math.max(0.12, p.C * 0.95)), h);
  const highlight = fromLCH(Math.min(0.95, p.L + 0.11), p.C * 0.55, h), node = fromLCH(Math.min(0.93, p.L + 0.08), p.C * 0.65, h);
  return { primaryLine: line, secondaryLine: g.secondaryGlowColor, node, highlight, activeLyric: fromLCH(Math.min(0.88, p.L + 0.03), p.C, h), label: mix(line, highlight, 0.30), ring: mix(line, highlight, 0.45), glow: g.outerBloomColor };
}
/** AlbumColorTransitionAnimator: a 1.6 s OKLab morph with a quintic smootherstep, retargeting from what is on screen. */
export class PolarisTransition {
  private from = POLARIS_NEUTRAL; private to = POLARIS_NEUTRAL; private start = 0;
  constructor(public duration = 1.6) {}
  private eq = (a: PolarisPalette, b: PolarisPalette) => JSON.stringify(a) === JSON.stringify(b);
  current(t: number): PolarisPalette { if (this.eq(this.from, this.to)) return this.to; const u = (t - this.start) / this.duration; const x = Math.min(1, Math.max(0, u)); return u >= 1 ? this.to : blendPolaris(this.from, this.to, x * x * x * (x * (x * 6 - 15) + 10)); }
  retarget(p: PolarisPalette, t: number): void { if (this.eq(p, this.to)) return; this.from = this.current(t); this.to = p; this.start = t; }
}
