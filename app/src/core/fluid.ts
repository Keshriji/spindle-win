/**
 * Fluid (the default Lyrics background): palette extraction and the numbers around the shader, ported from
 * FluidAlbumGradient.swift. Pure maths (no DOM); the WebGL2 shader and the drawing are in renderer/fluid.ts.
 */
export type V3 = [number, number, number];

export const OKLab = {
  toLinearComponent: (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)),
  /** Linear sRGB to OKLab. */
  fromLinear(r: number, g: number, b: number): V3 {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  },
  /** OKLab to linear sRGB (not clamped). */
  toLinear(lab: V3): V3 {
    const l_ = lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], m_ = lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], s_ = lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2];
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  },
  lch(L: number, C: number, hDeg: number): V3 { const h = (hDeg * Math.PI) / 180; return [L, C * Math.cos(h), C * Math.sin(h)]; },
  chroma: (lab: V3) => Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]),
  hue(lab: V3): number { let h = (Math.atan2(lab[2], lab[1]) * 180) / Math.PI; if (h < 0) h += 360; return h; },
  /** Pulls the chroma in until the colour fits inside sRGB, so a tuned colour never clips into a different hue. */
  fit(lab: V3): V3 {
    const L = Math.min(Math.max(lab[0], 0), 1); let a = lab[1], b = lab[2];
    for (let i = 0; i < 24; i++) {
      const rgb = OKLab.toLinear([L, a, b]), eps = 1e-4;
      if (rgb.every((v) => v >= -eps && v <= 1 + eps)) break;
      a *= 0.92; b *= 0.92;
    }
    return [L, a, b];
  },
};
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const fl = (v: V3): V3 => [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];     // the palette is stored as Float

/** Eight colours in OKLab: dominant, secondary, accent, darkest, lightest, then three in-betweens (stored as 32-bit floats, like the Swift). */
export class FluidPalette {
  readonly labs: V3[];
  constructor(labs: V3[]) { this.labs = labs.map(fl); }
  /** What shows before the first cover has been read: a deep, quiet blue-grey. */
  static quiet(): FluidPalette {
    const dom = OKLab.lch(0.24, 0.028, 265), sec = OKLab.lch(0.30, 0.016, 60), acc = OKLab.lch(0.26, 0.026, 280), dark = OKLab.lch(0.12, 0.006, 250), light = OKLab.lch(0.80, 0.008, 260);
    return new FluidPalette([dom, sec, acc, dark, light, mul(add(dom, sec), 0.5), mul(add(sec, acc), 0.5), add(mul(dom, 0.6), mul(light, 0.4))]);
  }
  static mix(a: FluidPalette, b: FluidPalette, t: number): FluidPalette { return new FluidPalette(a.labs.map((x, i) => { const f = Math.fround(t); return [Math.fround(x[0] * (1 - f) + b.labs[i][0] * f), Math.fround(x[1] * (1 - f) + b.labs[i][1] * f), Math.fround(x[2] * (1 - f) + b.labs[i][2] * f)] as V3; })); }
  /** The colours as linear-light RGBA (clamped), the way the shader composites them: 8 x 4 floats. */
  linearColours(): Float32Array {
    const out = new Float32Array(32);
    this.labs.forEach((l, i) => { const rgb = OKLab.toLinear(l); out[i * 4] = Math.min(Math.max(rgb[0], 0), 1); out[i * 4 + 1] = Math.min(Math.max(rgb[1], 0), 1); out[i * 4 + 2] = Math.min(Math.max(rgb[2], 0), 1); out[i * 4 + 3] = 1; });
    return out;
  }
}

export const FLUID_SIDE = 64, FLUID_TEX_SIDE = 256;

/** FluidPaletteExtractor.extract: `thumb` is a 64x64 RGBA picture (opaque). */
export function extractPalette(thumb: Uint8Array | Uint8ClampedArray): FluidPalette {
  const side = FLUID_SIDE, n = side * side;
  if (thumb.length < n * 4) return FluidPalette.quiet();
  const labs: V3[] = [], chromas: number[] = [], hues: number[] = []; let sum: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = OKLab.toLinearComponent(thumb[i * 4] / 255), g = OKLab.toLinearComponent(thumb[i * 4 + 1] / 255), b = OKLab.toLinearComponent(thumb[i * 4 + 2] / 255);
    const lab = OKLab.fromLinear(r, g, b); labs.push(lab); chromas.push(OKLab.chroma(lab)); hues.push(OKLab.hue(lab)); sum = add(sum, lab);
  }
  const mean = mul(sum, 1 / n) as V3, meanL = mean[0], meanC = chromas.reduce((a, b) => a + b, 0) / n;
  const sortedC = [...chromas].sort((a, b) => a - b), p90 = sortedC[Math.trunc((n - 1) * 0.9)];
  let neutral = p90 < 0.035;
  // darkest and lightest: the mean of the darkest 12% and the lightest 8% of the pixels
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
  const darkCount = Math.max(1, Math.trunc(n * 0.12)), lightCount = Math.max(1, Math.trunc(n * 0.08));
  let dk: V3 = [0, 0, 0]; for (const i of order.slice(0, darkCount)) dk = add(dk, labs[i]); dk = mul(dk, 1 / darkCount);
  let lt: V3 = [0, 0, 0]; for (const i of order.slice(n - lightCount)) lt = add(lt, labs[i]); lt = mul(lt, 1 / lightCount);
  // twelve hue bins, each weighted towards saturated mid-tones
  const bins = 12, wbin: number[] = Array(bins).fill(0), sbin: V3[] = Array.from({ length: bins }, () => [0, 0, 0] as V3);
  for (let i = 0; i < n; i++) {
    if (chromas[i] < 0.03) continue;
    const mid = Math.max(0, 1 - Math.abs(labs[i][0] - 0.6) * 1.4), w = chromas[i] * (0.4 + 0.6 * mid), b = Math.trunc(hues[i] / 30) % bins;
    wbin[b] += w; sbin[b] = add(sbin[b], mul(labs[i], w));
  }
  const total = wbin.reduce((a, b) => a + b, 0); if (total < 1e-6) neutral = true;
  const binColour = (b: number): V3 | null => (wbin[b] > 0 ? mul(sbin[b], 1 / wbin[b]) : null);
  const hueDistance = (a: number, b: number) => { const d = Math.abs(a - b) % bins; return Math.min(d, bins - d); };
  const smooth = wbin.map((w, b) => w + 0.5 * (wbin[(b + bins - 1) % bins] + wbin[(b + 1) % bins]));
  let dom: V3, sec: V3, acc: V3;
  if (neutral) {
    // Black and white, or nearly: a neutral palette that follows the artwork's brightness, a cool main tone and a faintly warm second one.
    const base = Math.min(Math.max(0.10 + meanL * 0.75, 0.18), 0.58), tintHue = OKLab.chroma(mean) > 0.008 ? OKLab.hue(mean) : 250, tintC = Math.min(Math.max(OKLab.chroma(mean) * 1.5, 0.012), 0.05);
    const secL = Math.min(base + 0.10, 0.72), accL = Math.max(base - 0.05, 0.16), accC = Math.max(tintC, 0.022), accH = (tintHue + 15) % 360;
    dom = OKLab.lch(base, tintC, tintHue); sec = OKLab.lch(secL, 0.016, 60); acc = OKLab.lch(accL, accC, accH);
  } else {
    let bd = 0; for (let b = 1; b < bins; b++) if (smooth[b] > smooth[bd]) bd = b;
    dom = binColour(bd) ?? OKLab.lch(0.5, 0.08, bd * 30 + 15);
    let bs: number | null = null; const secFloor = 0.12 * smooth[bd];
    for (let b = 0; b < bins; b++) { if (hueDistance(b, bd) < 2 || wbin[b] <= 0 || smooth[b] < secFloor) continue; if (bs !== null) { if (smooth[b] > smooth[bs]) bs = b; } else bs = b; }
    const sc = bs !== null ? binColour(bs) : null;
    if (bs !== null && sc) sec = sc; else sec = OKLab.lch(dom[0] + 0.06, OKLab.chroma(dom) * 0.9, (OKLab.hue(dom) + 30) % 360);
    let ba: number | null = null; const accFloor = 0.04 * total;
    for (let b = 0; b < bins; b++) {
      if (hueDistance(b, bd) < 2 || wbin[b] <= 0 || wbin[b] < accFloor) continue; if (bs !== null && hueDistance(b, bs) < 2) continue;
      if (ba !== null) { if (wbin[b] > wbin[ba]) ba = b; } else ba = b;
    }
    const ac = ba !== null ? binColour(ba) : null;
    // an analogous, slightly lighter accent: a complementary one turns warm covers grey where they overlap
    if (ba !== null && ac) acc = ac; else acc = OKLab.lch(Math.min(dom[0] + 0.08, 0.8), Math.max(OKLab.chroma(dom) * 0.85, 0.05), (OKLab.hue(dom) + 322) % 360);
  }
  // Tuning: keep colours out of mud and out of neon. Dark artwork keeps a dark atmosphere.
  const darkness = Math.min(Math.max((meanL - 0.10) / 0.40, 0), 1), lo = 0.20 + 0.22 * darkness;
  const tune = (lab: V3, lo: number, hi: number, cmin: number, cmax: number): V3 => {
    let L = lab[0], C = OKLab.chroma(lab); const h = OKLab.hue(lab);
    if (!neutral) { if (h >= 70 && h <= 130) { L = Math.max(L, 0.62); C = Math.max(C, 0.09); } C = Math.min(Math.max(C * (meanC > 0.05 ? 1.0 : 1.5), cmin), cmax); }   // yellows and olives go muddy when dark
    L = Math.min(Math.max(L, lo), hi); return OKLab.fit(OKLab.lch(L, C, h));
  };
  dom = tune(dom, lo, 0.70, 0.07, 0.17); sec = tune(sec, lo, 0.74, 0.06, 0.17); acc = tune(acc, lo + 0.02, 0.78, 0.05, 0.17);
  // the darkest takes a trace of the dominant hue; the lightest stays pale
  const darkL = Math.min(Math.max(dk[0], 0.06), 0.20);
  const dark = neutral ? OKLab.fit(OKLab.lch(darkL, 0.006, 250)) : OKLab.fit(OKLab.lch(darkL, Math.max(Math.min(OKLab.chroma(dk), 0.035), 0.02), OKLab.hue(dom)));
  const lightL = Math.min(Math.max(lt[0], 0.80), 0.95), lightHue = OKLab.chroma(lt) > 0.01 ? OKLab.hue(lt) : OKLab.hue(dom);
  const light = OKLab.fit(OKLab.lch(lightL, neutral ? 0.008 : Math.min(OKLab.chroma(lt), 0.05), lightHue));
  const mid1 = mul(add(dom, sec), 0.5), mid2 = mul(add(sec, acc), 0.5), mid3 = add(mul(dom, 0.6), mul(light, 0.4));
  return new FluidPalette([dom, sec, acc, dark, light, mid1, mid2, mid3].map((c) => OKLab.fit(c)));
}

/** FluidArtworkCache.thumb: where the picture goes so it fills a `side` x `side` square (aspect-fill, centred). */
export function aspectFill(w: number, h: number, side: number): { x: number; y: number; w: number; h: number } {
  const k = side / Math.min(w, h), dw = w * k, dh = h * k; return { x: (side - dw) / 2, y: (side - dh) / 2, w: dw, h: dh };
}

export const FLUID_BLEND_SECONDS = 2.0;
/** The palette change eases in over 2 s on a smoothstep. */
export function fluidBlendProgress(clock: number, blendStart: number): number { const x = Math.min(Math.max((clock - blendStart) / FLUID_BLEND_SECONDS, 0), 1); return x * x * (3 - 2 * x); }
/** The blur slider is followed smoothly (about 5 per second); the first frame takes it directly. */
export const fluidShownBlur = (shown: number, target: number, dt: number) => (shown < 0 ? target : shown + (target - shown) * Math.min(1, dt * 5));
/** The cover's own colour is the more visible the less blurred: 0.12 ... 0.52. */
export const fluidCoverMix = (shownBlur: number) => 0.12 + (1 - shownBlur) * 0.40;
/** Reduce-motion slows the flow to 35%. */
export const fluidMotion = (reduceMotion: boolean) => (reduceMotion ? 0.35 : 1.0);
/** The screen darkening that LyricsFluidBackdrop puts on top (Settings > Lock screen: dimming). */
export const fluidDim = (lockDim: number) => 0.14 + 0.30 * lockDim;
export const FLUID_DEFAULTS = { vignette: 0.42, haze: 0.45 } as const;
