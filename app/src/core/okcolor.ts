/** Port of Tideline/OKColor.swift + OrbitRGB: OKLab/OKLCH maths, so palettes match the macOS build. */
export interface RGB { r: number; g: number; b: number }
export const rgb = (r: number, g: number, b: number): RGB => ({ r, g, b });

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSRGB = (c: number) => { const x = Math.min(1, Math.max(0, c)); return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; };

export function lab(c: RGB): { L: number; a: number; b: number } {
  const r = toLinear(c.r), g = toLinear(c.g), b = toLinear(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return { L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
           a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
           b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s };
}
export function fromLab(L: number, a: number, b: number): RGB {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
  return { r: toSRGB(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
           g: toSRGB(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
           b: toSRGB(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s) };
}
export const fromLCH = (L: number, C: number, h: number): RGB => fromLab(Math.min(1, Math.max(0, L)), C * Math.cos(h), C * Math.sin(h));
export function lch(c: RGB): { L: number; C: number; h: number } {
  const p = lab(c); return { L: p.L, C: Math.sqrt(p.a * p.a + p.b * p.b), h: Math.atan2(p.b, p.a) };
}
/** Mix in OKLab; t is 0 (a) .. 1 (b). */
export function mix(x: RGB, y: RGB, t: number): RGB {
  const u = Math.min(1, Math.max(0, t)); const a = lab(x), b = lab(y);
  return fromLab(a.L + (b.L - a.L) * u, a.a + (b.a - a.a) * u, a.b + (b.b - a.b) * u);
}
