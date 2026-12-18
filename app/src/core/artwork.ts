import { RGB, rgb, lch, fromLCH, mix } from './okcolor';

export interface ExtractionResult { primary: RGB; secondary: RGB; isMonochrome: boolean }
export const NO_COLOUR: ExtractionResult = { primary: rgb(0.6, 0.65, 0.85), secondary: rgb(0.55, 0.6, 0.85), isMonochrome: true };

export interface GlowPalette { ambientTintColor: RGB; secondaryGlowColor: RGB; outerBloomColor: RGB; innerGlowColor: RGB }
export const NEUTRAL_PALETTE: GlowPalette = {
  ambientTintColor: rgb(0.45, 0.50, 0.80), secondaryGlowColor: rgb(0.55, 0.60, 0.85),
  outerBloomColor: rgb(0.65, 0.70, 0.92), innerGlowColor: rgb(0.95, 0.96, 1.0),
};

/**
 * DominantColorExtractor.extract (Tideline/ArtworkExtraction.swift). Input: the cover drawn into a 32x32 RGBA buffer
 * (the renderer does the downscale with a canvas). Canvas data is straight alpha, CoreGraphics' buffer was premultiplied,
 * so `premultiplied:false` multiplies by alpha first to keep the arithmetic identical.
 * Pixels are grouped into 12 hue buckets of 30 degrees, weighted by 0.15 + 2.2*chroma; the heaviest bucket is the main
 * colour and the next-heaviest different bucket the second. Grey covers report isMonochrome.
 */
export function extractDominant(data: ArrayLike<number>, opts: { side?: number; premultiplied?: boolean } = {}): ExtractionResult {
  const n = opts.side ?? 32;
  const sum = (): number[] => new Array(12).fill(0);
  const sr = sum(), sg = sum(), sb = sum(), weight = sum();
  let grey = 0;
  for (let i = 0; i < n * n * 4; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.1) continue;
    const k = opts.premultiplied ? 1 : a;
    const r = (data[i] / 255) * k, g = (data[i + 1] / 255) * k, b = (data[i + 2] / 255) * k;
    const p = lch(rgb(r, g, b));
    if (p.C < 0.02) { grey += a; continue; }
    const w = a * (0.15 + p.C * 2.2);
    const bucket = Math.floor(((p.h < 0 ? p.h + 2 * Math.PI : p.h) / (2 * Math.PI)) * 12) % 12;
    sr[bucket] += r * w; sg[bucket] += g * w; sb[bucket] += b * w; weight[bucket] += w;
  }
  const ranked = [...Array(12).keys()].filter((i) => weight[i] > 0).sort((x, y) => weight[y] - weight[x]); // stable
  if (ranked.length === 0) return NO_COLOUR;
  const first = ranked[0];
  const avg = (i: number) => rgb(sr[i] / weight[i], sg[i] / weight[i], sb[i] / weight[i]);
  const primary = avg(first);
  const second = ranked.filter((i) => i !== first)[0];
  const secondary = second === undefined ? primary : avg(second);
  const wsum = weight.reduce((x, y) => x + y, 0);
  const total = wsum + grey;
  return { primary, secondary, isMonochrome: (total > 0 ? wsum / total : 0) < 0.06 };
}

/** LyricsGlowPaletteGenerator.palette(from:). */
export function paletteFrom(r: ExtractionResult): GlowPalette {
  if (r.isMonochrome) return NEUTRAL_PALETTE;
  const p = lch(r.primary), s = lch(r.secondary);
  const ambient = fromLCH(Math.max(0.18, p.L * 0.45), p.C * 0.9, p.h);
  const outer = fromLCH(Math.min(0.88, Math.max(0.45, p.L)), Math.min(0.30, Math.max(0.08, p.C)), p.h);
  const secondary = fromLCH(Math.min(0.90, Math.max(0.40, s.L)), Math.min(0.28, Math.max(0.06, s.C)), s.h);
  const o = lch(outer);
  const inner = fromLCH(Math.min(0.98, o.L + 0.22), o.C * 0.45, p.h);
  return { ambientTintColor: ambient, secondaryGlowColor: secondary, outerBloomColor: outer, innerGlowColor: inner };
}

export function blendPalette(a: GlowPalette, b: GlowPalette, t: number): GlowPalette {
  return { ambientTintColor: mix(a.ambientTintColor, b.ambientTintColor, t), secondaryGlowColor: mix(a.secondaryGlowColor, b.secondaryGlowColor, t),
           outerBloomColor: mix(a.outerBloomColor, b.outerBloomColor, t), innerGlowColor: mix(a.innerGlowColor, b.innerGlowColor, t) };
}

const palEq = (a: GlowPalette, b: GlowPalette) => JSON.stringify(a) === JSON.stringify(b);

/**
 * AlbumColorTransitionAnimator<P> (Tideline/AlbumColorTransitionAnimator.swift): an OKLab morph over 1.6 s with a
 * quintic smootherstep. A new target starts from what is on screen right now, so quick track changes never jump.
 */
export class PaletteTransition {
  private from = NEUTRAL_PALETTE; private to = NEUTRAL_PALETTE; private start = 0;
  constructor(public duration = 1.6) {}
  private ease(u: number): number { const x = Math.min(1, Math.max(0, u)); return x * x * x * (x * (x * 6 - 15) + 10); }
  current(t: number): GlowPalette {
    if (palEq(this.from, this.to)) return this.to;
    const u = (t - this.start) / this.duration;
    return u >= 1 ? this.to : blendPalette(this.from, this.to, this.ease(u));
  }
  retarget(p: GlowPalette, t: number): void {
    if (palEq(p, this.to)) return;
    this.from = this.current(t); this.to = p; this.start = t;
  }
}

/**
 * Beat Glow's colour in "album" mode (GlowView.tint in Extras.swift): the cover's mean colour, brightened so its
 * brightest channel is 1 (dark covers must still glow). Never hardcoded: it always comes from the artwork.
 * `mean` is the cover averaged to one pixel (0..1 per channel).
 */
export function glowTint(mean: RGB): RGB {
  const m = Math.max(mean.r, mean.g, mean.b, 1 / 255);
  return rgb(mean.r / m, mean.g / m, mean.b / m);
}
