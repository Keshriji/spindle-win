import { nativeImage } from 'electron';
import { glowTint } from '../core/artwork';
import type { RGB } from '../core/okcolor';

export interface Artwork { mean: RGB; tint: RGB; side: number; rgba: Uint8Array }

/**
 * Downloads a cover and reduces it to a 32x32 RGBA buffer plus its mean colour. Done in the main process (Node's fetch
 * has no CORS limit, a canvas in a page would be tainted). Beat Glow's tint is then brightened by glowTint(): always the
 * cover's own colour, never a fixed one.
 */
export async function loadArtwork(url: string, fetchFn: typeof fetch = fetch): Promise<Artwork | null> {
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()));
    if (img.isEmpty()) return null;
    const side = 32;
    const bgra = img.resize({ width: side, height: side, quality: 'best' }).toBitmap();   // BGRA on every platform
    const rgba = new Uint8Array(side * side * 4);
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = bgra[i + 2]; rgba[i + 1] = bgra[i + 1]; rgba[i + 2] = bgra[i]; rgba[i + 3] = bgra[i + 3];
      r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
    }
    const mean = { r: r / n / 255, g: g / n / 255, b: b / n / 255 };
    return { mean, tint: glowTint(mean), side, rgba };
  } catch { return null; }
}

/**
 * A cover at up to 1400 px as a data: URL, for the Mist backdrop (HiResCover in the Swift). A page cannot read a cover
 * from another site into WebGL (it would be tainted), so the main process fetches it. Never scales up. UNVERIFIED on Windows/Electron.
 */
export async function fetchCover(url: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  if (typeof url !== 'string' || url.length > 4000 || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 15_000_000) return null;
    let img = nativeImage.createFromBuffer(buf);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize(), longest = Math.max(width, height);
    if (longest > 1400) { const k = 1400 / longest; img = img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'best' }); }
    return `data:image/jpeg;base64,${img.toJPEG(92).toString('base64')}`;
  } catch { return null; }
}
