import { drawGlow, GlowSettings } from './beatglow';
import { DEFAULTS } from '../core/settings.generated';
// Screenshot harness: ?style=0&k=1&mode=0&r=0.9&g=0.3&b=0.2&t=3  -> one frame on a dark backdrop.
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const c = document.getElementById('c') as HTMLCanvasElement;
const ctx = c.getContext('2d')!;
const s: GlowSettings = { ...DEFAULTS, glowStyle: num('style', 0), glowColorMode: num('mode', 0), glowIntensity: num('intensity', 1) };
ctx.fillStyle = '#15171c'; ctx.fillRect(0, 0, c.width, c.height);
const layer = document.createElement('canvas'); layer.width = c.width; layer.height = c.height;
drawGlow(layer.getContext('2d')!, c.width, c.height, s, num('k', 1), num('t', 3), { r: num('r', 0.9), g: num('g', 0.3), b: num('b', 0.25) });
ctx.drawImage(layer, 0, 0);
document.title = 'done';
