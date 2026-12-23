/**
 * The lyric timeline shared by the Orbit and Polaris styles (OrbitWordModel.swift, OrbitLyricsTimelineEngine.swift,
 * OrbitAnimationController.swift, OrbitGeometry.swift): lines become words with their own times, and playback time
 * becomes one continuous number, the progress. Pure maths.
 */
export interface OrbitLine { time: number; text: string; endTime?: number }
export interface OrbitWord { id: number; text: string; start: number; end: number; lineIndex: number }

export const orbitLerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const orbitSmoothstep = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export const orbitRad = (deg: number) => (deg * Math.PI) / 180;
/** Smootherstep: slow start, slow finish, no overshoot. */
export const orbitEase = (u: number) => { const x = Math.min(1, Math.max(0, u)); return x * x * x * (x * (x * 6 - 15) + 10); };
/** Swift Character count (grapheme clusters). */
const chars = (s: string) => { const seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<unknown> } }).Segmenter; if (!seg) return [...s].length; let n = 0; for (const _ of new seg(undefined, { granularity: 'grapheme' }).segment(s)) n++; return n; };

/** Turns timestamped lines into per-word times and the continuous progress: 5.0 = word 5 is being sung, 5.4 = word 6 is 40% of the way in. */
export class OrbitTimeline {
  words: OrbitWord[] = []; private arrivalStart: number[] = []; private arrivalLength: number[] = [];
  constructor(lines: OrbitLine[], readonly maxTransition = 0.6) { this.build(lines); }
  private build(lines: OrbitLine[]): void {
    const sorted = lines.filter((l) => l.text.replace(/^[\p{Zs}\t]+|[\p{Zs}\t]+$/gu, '') !== '').sort((a, b) => a.time - b.time), out: OrbitWord[] = [];
    sorted.forEach((line, li) => {
      const tokens = line.text.split(/[ \n]/).filter((t) => t !== ''); if (tokens.length === 0) return;
      const nextStart = li + 1 < sorted.length ? sorted[li + 1].time : line.time + tokens.length * 0.4;
      const end = line.endTime ?? Math.min(nextStart, line.time + tokens.length * 0.45), span = Math.max(0.2, end - line.time);
      const weights = tokens.map((t) => chars(t) + 1.5), total = weights.reduce((a, b) => a + b, 0); let t = line.time;
      tokens.forEach((tok, i) => { const dur = (span * weights[i]) / total; out.push({ id: out.length, text: tok, start: t, end: t + dur, lineIndex: li }); t += dur; });
    });
    this.words = out;
    out.forEach((w, i) => {                                                       // each word swings in over a window that ends just after its start
      const gapPrev = i > 0 ? w.start - out[i - 1].start : 1.0, gapNext = i + 1 < out.length ? out[i + 1].start - w.start : 1.0;
      const len = Math.max(0.12, Math.min(this.maxTransition, 0.8 * Math.min(gapPrev, gapNext)));
      this.arrivalLength.push(len); this.arrivalStart.push(w.start - 0.25 * len);
    });
  }
  progress(t: number): number {
    if (this.words.length === 0) return 0;
    let lo = 0, hi = this.words.length - 1, found = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (this.arrivalStart[mid] <= t) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    if (found < 0) return -1;
    return found - 1 + orbitEase((t - this.arrivalStart[found]) / this.arrivalLength[found]);
  }
  activeIndex(t: number): number { return Math.max(0, Math.min(this.words.length - 1, swiftRound(this.progress(t)))); }
  get duration(): number { return this.words.length ? this.words[this.words.length - 1].end : 0; }
}
/** Swift `.rounded()`: halves round away from zero. */
export const swiftRound = (v: number) => (v < 0 ? -Math.round(-v) : Math.round(v));
/** OrbitAnimationController.lead: words are shown slightly early to hide display latency. */
export const ORBIT_LEAD = 0.06;
export const orbitTime = (playback: number, lead = ORBIT_LEAD) => Math.max(0, playback + lead);

// ---- Orbit style (OrbitGeometry, WordScaleEngine, WordRotationEngine, WordOpacityEngine, EllipticalOrbitEngine) -------
export interface OPt { x: number; y: number }
/** The ellipse every word rides on. Angles are in screen space (y down): 0 = right, pi/2 = bottom, pi = left, 3pi/2 = top. */
export class OrbitGeometry {
  readonly rx: number; readonly ry: number; readonly center: OPt; readonly focal: OPt;
  readonly startAngle = orbitRad(228); readonly pastAngle = orbitRad(70); readonly pastAngle2 = orbitRad(40);
  constructor(readonly W: number, readonly H: number, ratio = 2.9, widthFraction = 0.30) {
    this.ry = Math.min((W * widthFraction) / ratio, H * 0.15); this.rx = this.ry * ratio; this.center = { x: W / 2, y: H * 0.535 }; this.focal = { x: W / 2, y: H * 0.54 };
  }
  point(a: number): OPt { return { x: this.center.x + this.rx * Math.cos(a), y: this.center.y + this.ry * Math.sin(a) }; }
  tangentAngle(a: number): number { return Math.atan2(this.ry * Math.cos(a), -this.rx * Math.sin(a)); }
  /** Pixels travelled per radian: used to pack words by their real width. */
  arcSpeed(a: number): number { return Math.max(1, Math.hypot(this.rx * Math.sin(a), this.ry * Math.cos(a))); }
  ringRect(sx: number, sy: number) { return { x: this.center.x - this.rx * sx, y: this.center.y - this.ry * sy + this.H * 0.006, w: this.rx * 2 * sx, h: this.ry * 2 * sy }; }
}
export const WordScaleEngine = {
  active: 0.105,
  em(d: number, H: number): number { if (d === 0) return this.active * H; if (d === -1) return 0.050 * H; if (d < -1) return 0.040 * H; return Math.max(0.020, 0.052 * Math.exp(-0.085 * (d - 1))) * H; },
};
export const WordRotationEngine = {
  upcoming: (g: OrbitGeometry, a: number) => Math.min(g.tangentAngle(a), orbitRad(100)),
  past: (g: OrbitGeometry, a: number) => g.tangentAngle(a) - Math.PI,
  focal: 0,
};
export const WordOpacityEngine = {
  active: 1.0, justSung: 0.55,
  upcoming: (d: number, angle: number) => 0.9 * Math.exp(-0.13 * (d - 1)) * (1 - orbitSmoothstep(6.5, 10.0, d)) * (1 - orbitSmoothstep(orbitRad(330), orbitRad(395), angle)),
};
export interface OrbitWordPose { id: number; text: string; x: number; y: number; rotation: number; em: number; opacity: number; focus: number }
interface Slot { theta: number | null; x: number; y: number; rotation: number; em: number; opacity: number }
export class EllipticalOrbitEngine {
  gapEm = 0.42; lookAhead = 15;
  constructor(readonly g: OrbitGeometry, readonly typeScale = 1) {}
  private upcomingSlots(k: number, words: OrbitWord[], wpe: (t: string) => number): Map<number, Slot> {
    const out = new Map<number, Slot>(); let theta = this.g.startAngle, prevHalf = 0, j = Math.max(0, k + 1); const last = Math.min(words.length - 1, k + this.lookAhead + 1);
    while (j <= last) {
      const d = j - k, em = WordScaleEngine.em(d, this.g.H) * this.typeScale, w = wpe(words[j].text) * em;
      if (d > 1) theta += (prevHalf + w / 2 + this.gapEm * em) / this.g.arcSpeed(theta);
      const p = this.g.point(theta); out.set(j, { theta, x: p.x, y: p.y, rotation: WordRotationEngine.upcoming(this.g, theta), em, opacity: WordOpacityEngine.upcoming(d, theta) });
      prevHalf = w / 2; j++;
    }
    return out;
  }
  private slot(j: number, k: number, up: Map<number, Slot>): Slot {
    const d = j - k, h = this.g.H;
    if (d >= 1) { const s = up.get(j); if (s) return s; const p = this.g.point(this.g.startAngle); return { theta: null, x: p.x, y: p.y, rotation: 0, em: 0.02 * h, opacity: 0 }; }   // not on the orbit yet: invisible
    if (d === 0) return { theta: null, x: this.g.focal.x, y: this.g.focal.y, rotation: WordRotationEngine.focal, em: WordScaleEngine.em(0, h) * this.typeScale, opacity: WordOpacityEngine.active };
    const a = d === -1 ? this.g.pastAngle : this.g.pastAngle2, p = this.g.point(a);
    return { theta: null, x: p.x, y: p.y, rotation: WordRotationEngine.past(this.g, a), em: WordScaleEngine.em(d, h) * this.typeScale, opacity: d === -1 ? WordOpacityEngine.justSung : 0 };
  }
  poses(p: number, words: OrbitWord[], wpe: (t: string) => number): OrbitWordPose[] {
    if (words.length === 0) return [];
    const k = Math.floor(p), f = p - k, lo = Math.max(0, k - 2), hi = Math.min(words.length - 1, k + this.lookAhead); if (lo > hi) return [];
    const a = this.upcomingSlots(k, words, wpe), b = this.upcomingSlots(k + 1, words, wpe), out: OrbitWordPose[] = [];
    for (let j = lo; j <= hi; j++) {
      const sa = this.slot(j, k, a), sb = this.slot(j, k + 1, b); let x: number, y: number; const rot = orbitLerp(sa.rotation, sb.rotation, f);
      if (sa.theta !== null && sb.theta !== null) { const pt = this.g.point(orbitLerp(sa.theta, sb.theta, f)); x = pt.x; y = pt.y; }          // orbit to orbit: slide along the ellipse, not along a chord
      else { x = orbitLerp(sa.x, sb.x, f); y = orbitLerp(sa.y, sb.y, f); }
      const em = orbitLerp(sa.em, sb.em, f), op = orbitLerp(sa.opacity, sb.opacity, f); if (!(op > 0.004 && em > 1)) continue;
      out.push({ id: words[j].id, text: words[j].text, x, y, rotation: rot, em, opacity: op, focus: Math.max(0, 1 - Math.abs(j - p)) });
    }
    return out;
  }
}
/** Orbit's glow settings (OrbitGlowSettings defaults: Album Halo, intensity 0.85, ambient wash on). */
export const ORBIT_GLOW = { intensity: 0.85, ambient: true } as const;
/** The glow layers of the word being sung (TextGlowCompositor): [which colour, blur in em, opacity, passes]; `k = strength * focus`. */
export const orbitGlowLayers = (k: number) => [
  { key: 'secondaryGlowColor' as const, blurEm: 0.95, opacity: 0.30 * k, passes: 1 }, { key: 'outerBloomColor' as const, blurEm: 0.42, opacity: 0.85 * k, passes: 2 }, { key: 'innerGlowColor' as const, blurEm: 0.09, opacity: 0.75 * k, passes: 1 },
];
/** The two faint guide ovals: [scaleX, scaleY, opacity]. */
export const ORBIT_RINGS: [number, number, number][] = [[1.32, 1.85, 0.16], [1.78, 2.70, 0.09]];
