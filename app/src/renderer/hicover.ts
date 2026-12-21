import { upgradedCoverURL } from '../core/mist';

/** HiResCover (LockMist.swift): the album cover at up to 1400 px, as a canvas, for the styles that show it large. */
export async function loadHiCover(url: string | null | undefined): Promise<HTMLCanvasElement | null> {
  if (!url) return null;
  const big = upgradedCoverURL(url);
  // data: URLs (the Windows media helper) are used as they are; links from the browser bridge go through the main process, because a page cannot read them without tainting the canvas
  const data = url.startsWith('data:') ? url : ((await window.spindle.cover(big)) ?? (big !== url ? await window.spindle.cover(url) : null));
  if (!data) return null;
  const img = await new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = data; });
  if (!img || !img.naturalWidth) return null;
  const longest = Math.max(img.naturalWidth, img.naturalHeight), k = longest > 1400 ? 1400 / longest : 1;     // never scales up
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
