/**
 * Tideline (lock-screen lyric style 13): ported from Tideline/*.swift. Words ride a flowing glowing wave, lit in the colours
 * of the album artwork. Pure maths (wave, word layout, palette); drawing is in renderer/tideline.ts.
 */
import { OrbitWord, orbitLerp, orbitSmoothstep } from './orbit';
import { RGB, rgb, lch, fromLCH, mix } from './okcolor';
import { GlowPalette, NEUTRAL_PALETTE } from './artwork';

export interface WaveTrace { amp: number; k1: number; w1: number; p1: number; k2: number; w2: number; p2: number }
/** Index 0 is the primary wave; 1...3 are the secondary traces. */
export const WAVE_TRACES: WaveTrace[] = [
  { amp: 0.016, k1: 1.10, w1: -0.90, p1: 0.0, k2: 2.30, w2: 1.30, p2: 1.0 }, { amp: 0.020, k1: 0.80, w1: 0.70, p1: 2.1, k2: 1.90, w2: -1.10, p2: 0.4 },
  { amp: 0.014, k1: 1.40, w1: -0.60, p1: 4.0, k2: 2.70, w2: 0.90, p2: 2.2 }, { amp: 0.024, k1: 0.60, w1: 0.45, p1: 5.3, k2: 1.60, w2: -0.80, p2: 3.1 },
];
export class TidelineWave {
  constructor(readonly W: number, readonly H: number) {}
  get centerY() { return this.H * 0.575; } get xStart() { return this.W * 0.04; } get xEnd() { return this.W * 0.96; }
  private envelope = (u: number) => Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.7);
  /** u 0...1 along the wave, t seconds, energy 0...1 loudness. */
  y(trace: number, u: number, t: number, energy = 0): number {
    const tr = WAVE_TRACES[trace], p1 = 2 * Math.PI * tr.k1 * u + tr.w1 * t + tr.p1, p2 = 2 * Math.PI * tr.k2 * u + tr.w2 * t + tr.p2;
    const wave = 0.62 * Math.sin(p1) + 0.38 * Math.sin(p2), breathing = 1 + 0.12 * Math.sin(t * 0.5 + trace), gain = (0.85 + 0.9 * energy) * breathing;
    return this.centerY + tr.amp * this.H * wave * this.envelope(u) * gain;
  }
  u(x: number) { return Math.min(1, Math.max(0, (x - this.xStart) / (this.xEnd - this.xStart))); }
  x(u: number) { return this.xStart + (this.xEnd - this.xStart) * u; }
  primaryY(x: number, t: number, energy: number) { return this.y(0, this.u(x), t, energy); }
  /** Angle of the primary wave at x, so words can lean with it (at most 0.45 rad). */
  slopeAngle(x: number, t: number, energy: number): number { const d = 5, y0 = this.primaryY(x - d, t, energy), y1 = this.primaryY(x + d, t, energy); return Math.max(-0.45, Math.min(0.45, Math.atan2(y1 - y0, 2 * d))); }
  path(trace: number, t: number, energy: number, segments = 180): { x: number; y: number }[] { return Array.from({ length: segments + 1 }, (_, s) => { const u = s / segments; return { x: this.x(u), y: this.y(trace, u, t, energy) }; }); }
}

export interface WaveWordPose { id: number; text: string; x: number; y: number; rotation: number; em: number; opacity: number; offset: number }
const EM_PTS: [number, number][] = [[-5, 0.030], [-4, 0.032], [-3, 0.038], [-2, 0.052], [-1, 0.074], [0, 0.100], [1, 0.036], [2, 0.034], [3, 0.032], [8, 0.030]];
/** Font size (fraction of the height) by signed offset from the sung word, piecewise linear. */
export function emFraction(d: number): number {
  if (d <= EM_PTS[0][0]) return EM_PTS[0][1];
  for (let i = 1; i < EM_PTS.length; i++) if (d <= EM_PTS[i][0]) { const a = EM_PTS[i - 1], b = EM_PTS[i], t = (d - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; }
  return EM_PTS[EM_PTS.length - 1][1];
}
export function baseOpacity(d: number): number { if (d >= 0) return d < 1 ? 1 - 0.12 * d : Math.max(0.62, 0.88 - 0.05 * (d - 1)); return Math.max(0.50, 1 + 0.15 * d); }
/** WordScaleEngine.weight(forEmFraction:) as a CSS weight: heavy, bold, semibold, medium. */
export const weightForEm = (f: number) => (f > 0.085 ? 800 : f > 0.055 ? 700 : f > 0.034 ? 600 : 500);

export class WaveWordLayout {
  gapEm = 0.28; anchorX = 0.5;
  constructor(readonly wave: TidelineWave, readonly typeScale = 1) {}
  private em(d: number) { return emFraction(d) * this.wave.H * this.typeScale; }
  /** x of each visible word's centre when word `k` is the one being sung. */
  private layout(k: number, words: OrbitWord[], wpe: (t: string) => number): Map<number, number> {
    const out = new Map<number, number>(), W = this.wave.W, cx = W * this.anchorX, width = (j: number, e: number) => wpe(words[j].text) * e;
    let right = cx, left = cx, prev = this.em(0);
    if (k >= 0 && k < words.length) { out.set(k, cx); const w = width(k, this.em(0)); right = cx + w / 2; left = cx - w / 2; }
    let j = k + 1;
    while (j < words.length && j <= k + 16) { const e = this.em(j - k), w = width(j, e), c = right + this.gapEm * Math.max(e, prev) + w / 2; out.set(j, c); right = c + w / 2; prev = e; if (c - w / 2 > W * 1.05) break; j++; }
    prev = this.em(0); j = k - 1;
    while (j >= 0 && j >= k - 16) { const e = this.em(j - k), w = width(j, e), c = left - this.gapEm * Math.max(e, prev) - w / 2; out.set(j, c); left = c - w / 2; prev = e; if (c + w / 2 < -W * 0.05) break; j--; }
    return out;
  }
  private edgeFade(x: number) { const W = this.wave.W; return orbitSmoothstep(0.015 * W, 0.12 * W, x) * (1 - orbitSmoothstep(0.88 * W, 0.985 * W, x)); }
  poses(p: number, words: OrbitWord[], t: number, energy: number, wpe: (t: string) => number): WaveWordPose[] {
    if (words.length === 0) return [];
    const H = this.wave.H, k = Math.floor(p), f = p - k, a = this.layout(k, words, wpe), b = this.layout(k + 1, words, wpe), out: WaveWordPose[] = [];
    const lo = Math.max(0, k - 16), hi = Math.min(words.length - 1, k + 17); if (lo > hi) return [];
    for (let j = lo; j <= hi; j++) {
      const xa = a.get(j) ?? b.get(j), xb = b.get(j) ?? a.get(j); if (xa === undefined || xb === undefined) continue;
      const x = orbitLerp(xa, xb, f), d = j - p, e = emFraction(d) * H * this.typeScale, op = baseOpacity(d) * this.edgeFade(x); if (!(op > 0.01)) continue;
      const activeness = Math.max(0, 1 - Math.abs(d)), sung = Math.max(0, 1 - Math.abs(d + 1)), lift = 0.020 * H * activeness + 0.008 * H * sung;
      const waveY = this.wave.primaryY(x, t, energy);
      out.push({ id: words[j].id, text: words[j].text, x, y: waveY - (0.42 * e + lift), rotation: this.wave.slopeAngle(x, t, energy) * (1 - 0.65 * activeness), em: e, opacity: op, offset: d });
    }
    return out;
  }
}

// ---- colour -----------------------------------------------------------------------------------------------------
export interface WavePalette { primary: RGB; secondary: RGB; highlight: RGB; lyrics: RGB; surrounding: RGB; upcoming: RGB; wave: RGB; secondaryWave: RGB; lyricsGlow: RGB; waveGlow: RGB; ambient: RGB }
export const WAVE_NEUTRAL: WavePalette = {
  primary: rgb(0.92, 0.93, 0.96), secondary: rgb(0.70, 0.73, 0.80), highlight: rgb(0.98, 0.98, 1.00), lyrics: rgb(0.95, 0.95, 0.97), surrounding: rgb(0.68, 0.70, 0.76), upcoming: rgb(0.88, 0.89, 0.92),
  wave: rgb(0.90, 0.92, 0.96), secondaryWave: rgb(0.66, 0.70, 0.78), lyricsGlow: rgb(0.85, 0.87, 0.93), waveGlow: rgb(0.80, 0.84, 0.92), ambient: rgb(0.20, 0.22, 0.30),
};
const WKEYS = Object.keys(WAVE_NEUTRAL) as (keyof WavePalette)[];
export function blendWave(a: WavePalette, b: WavePalette, t: number): WavePalette { const o = {} as WavePalette; for (const k of WKEYS) o[k] = mix(a[k], b[k], t); return o; }
/** LyricsWavePaletteGenerator.palette(from: LyricsGlowPalette). */
export function wavePalette(g: GlowPalette): WavePalette {
  if (JSON.stringify(g) === JSON.stringify(NEUTRAL_PALETTE)) return WAVE_NEUTRAL;
  const p = lch(g.outerBloomColor), h = p.h;                                         // primaryGlowColor = outerBloomColor
  return {
    primary: g.outerBloomColor, secondary: g.secondaryGlowColor, highlight: fromLCH(Math.max(0.80, Math.min(0.95, p.L + 0.10)), p.C * 0.55, h), lyrics: fromLCH(Math.max(0.75, Math.min(0.86, p.L + 0.02)), p.C, h),
    surrounding: fromLCH(Math.max(0.55, p.L - 0.12), p.C * 0.85, h), upcoming: fromLCH(0.90, 0.035, h), wave: fromLCH(p.L, Math.max(0.15, p.C), h), secondaryWave: g.secondaryGlowColor,
    lyricsGlow: g.outerBloomColor, waveGlow: fromLCH(Math.max(0.55, p.L - 0.03), Math.min(0.26, p.C * 1.05), h), ambient: g.ambientTintColor,
  };
}
/** AdaptiveLyricsGlowRenderer.roleColor: sung words are the dimmer colour, upcoming pale, and the word being sung blends toward the lyric colour. */
export function roleColour(d: number, pal: WavePalette): RGB { const base = d < 0 ? pal.surrounding : pal.upcoming, a = Math.max(0, 1 - Math.abs(d)); return a > 0.001 ? mix(base, pal.lyrics, Math.min(1, a * 1.15)) : base; }
/** The glow layers of a word: [colour key, blur (em), opacity, passes]; `active` 0...1, `offset` signed distance from the sung word. */
export function wordGlowLayers(offset: number, intensity = 1): { key: 'secondary' | 'lyricsGlow' | 'primary'; blurEm: number; opacity: number; passes: number }[] {
  const active = Math.max(0, 1 - Math.abs(offset)), sungGlow = offset < 0 ? 0.22 * Math.max(0, 1 - (-offset - 1) / 3) : 0, g = active + sungGlow * (1 - active), k = intensity;
  return [{ key: 'secondary', blurEm: 0.90, opacity: 0.26 * k * active, passes: 1 }, { key: 'lyricsGlow', blurEm: 0.40, opacity: 0.85 * k * g, passes: 2 }, { key: 'primary', blurEm: 0.08, opacity: 0.70 * k * active, passes: 1 }];
}
/** The smoothed loudness that makes the wave swell: it moves a quarter of the way to each new reading. */
export class WaveEnergy { value = 0; feed(level: number): void { this.value += (Math.min(1, Math.max(0, level)) - this.value) * 0.25; } }
/** The wave layers: [trace, colour key, width, blur, opacity] in design units of `s = H / 900`. */
export const primaryWaveLayers = (k = 1) => [
  { key: 'waveGlow' as const, width: 18, blur: 13, opacity: 0.50 * k }, { key: 'waveGlow' as const, width: 7, blur: 4, opacity: 0.70 * k },
  { key: 'wave' as const, width: 2.6, blur: 0, opacity: 0.95 }, { key: 'highlight' as const, width: 1.0, blur: 0, opacity: 0.85 },
];
export const secondaryWaveLooks = (pal: WavePalette): [RGB, number][] => [[pal.secondaryWave, 0.50], [pal.wave, 0.34], [pal.secondaryWave, 0.26]];
export const TRAIL_STEPS: [number, number][] = [[1, 0.22], [2, 0.10]];
