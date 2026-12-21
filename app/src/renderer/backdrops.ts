import { auraHeart, auraLevel } from '../core/aura';
import { BreathTrail, makeSpecks, speckAt, smokyBass, smokyGhosts, smokyDrift, fillSource } from '../core/backdrops';
import type { RGB } from '../core/okcolor';

/**
 * Backdrops behind the full-screen lyric stages (LockEffects.swift): Aura's dark heart and Stars' smoky cover.
 * Canvas 2D, redrawn at 20 frames a second like the Swift timeline. Pixels are never read back (a cover from another
 * site would taint the canvas), so saturation and the additive SwiftUI .brightness() go through ctx.filter.
 */
const NS = 'http://www.w3.org/2000/svg';
const filters = document.createElementNS(NS, 'svg');
filters.setAttribute('width', '0'); filters.setAttribute('height', '0'); filters.style.position = 'absolute';
filters.innerHTML = '<filter id="bd-bright" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feComponentTransfer><feFuncR id="bd-r" type="linear" slope="1" intercept="0"/><feFuncG id="bd-g" type="linear" slope="1" intercept="0"/><feFuncB id="bd-b" type="linear" slope="1" intercept="0"/></feComponentTransfer></filter>';
document.body.append(filters);
const setBrightness = (b: number) => { for (const id of ['bd-r', 'bd-g', 'bd-b']) document.getElementById(id)!.setAttribute('intercept', String(b)); };

/** SoftCover: tiny copies of the cover (24 and 96 px). Scaled up, they are already a smooth blur. */
export class SoftCover {
  far: HTMLCanvasElement | null = null; near: HTMLCanvasElement | null = null; private loaded: string | null = null; private token = 0;
  load(url: string | null | undefined): void {
    if (!url) { this.far = this.near = null; this.loaded = null; return; }
    if (url === this.loaded) return;
    const mine = ++this.token, img = new Image(); img.onload = () => {
      if (mine !== this.token) return;
      this.loaded = url; this.far = shrink(img, 24); this.near = shrink(img, 96);
    };
    img.src = url;
  }
}
/** NSImage.draw(in:) with high interpolation: halve step by step so a large cover is averaged, not sampled. */
function shrink(img: HTMLImageElement, side: number): HTMLCanvasElement {
  let src: CanvasImageSource = img, sw = img.naturalWidth || side, sh = img.naturalHeight || side;
  while (sw > side * 2 || sh > side * 2) {
    const w = Math.max(side, Math.ceil(sw / 2)), h = Math.max(side, Math.ceil(sh / 2)), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); src = c; sw = w; sh = h;
  }
  const out = document.createElement('canvas'); out.width = side; out.height = side;
  const x = out.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, side, side);   // the Swift stretches to a square too
  return out;
}
const rgba = (c: RGB, a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
function fillCover(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, cx: number, cy: number, w: number, h: number): void {
  const s = fillSource(img.width, img.height, w, h);
  ctx.drawImage(img, s.sx, s.sy, s.sw, s.sh, cx - w / 2, cy - h / 2, w, h);
}

/** AuraBackdrop: a dark heart that breathes with the music, ringed by the cover's colours, with a lit rim at the edge. */
export function drawAuraBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, level: number, tint: RGB, soft: SoftCover): void {
  const heart = auraHeart(W, H, level, t);
  ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (soft.far) { ctx.save(); ctx.filter = 'saturate(1.6)'; ctx.imageSmoothingQuality = 'high'; fillCover(ctx, soft.far, W / 2, H / 2, W * 1.15, H * 1.15); ctx.restore(); }
  else { ctx.fillStyle = rgba(tint, 0.4); ctx.fillRect(0, 0, W, H); }
  ctx.save(); ctx.translate(W / 2 + heart.sway, H / 2 + heart.bob); ctx.scale(1.55, 0.95);          // .scaleEffect(x: 1.55, y: 0.95) then .offset
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, heart.radius);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.5, 'rgba(0,0,0,0.92)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(-W, -H * 2, W * 2, H * 4); ctx.restore();
  const rim = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.55, W / 2, H / 2, Math.max(W, H) * 0.75);
  rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(0.5, 'rgba(255,255,255,0)'); rim.addColorStop(1, 'rgba(255,255,255,0.26)');
  ctx.fillStyle = rim; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
export const auraLoudness = auraLevel;

const specks = makeSpecks();
/** SmokyBackdrop (the backdrop of Constellation, the default style): the cover melted into soft shapes on black, swelling on every beat. */
export class SmokyBackdrop {
  private trail = new BreathTrail();
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, live: boolean, level: number, band0: number, tint: RGB, soft: SoftCover): void {
    const bass = smokyBass(live, level, band0, t), lv = this.trail.step(bass, Math.sin(t * 0.9)), d = smokyDrift(W, H, t);
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high';
    if (soft.far) {
      setBrightness(-0.12 + 0.12 * lv);
      for (const gh of smokyGhosts(this.trail)) {
        ctx.save(); ctx.globalAlpha = gh.opacity; ctx.filter = 'saturate(1.25) url(#bd-bright)';
        ctx.translate(W / 2 + d.sway, H / 2 + d.bob); ctx.rotate((d.rot * Math.PI) / 180); ctx.scale(gh.scale, gh.scale);   // scaleEffect, then rotationEffect, then offset
        fillCover(ctx, soft.far, 0, 0, W * 1.2, H * 1.2); ctx.restore();
      }
    }
    if (soft.near) {
      ctx.save(); ctx.globalAlpha = 0.14; ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'saturate(1.3)';
      ctx.translate(W / 2, H / 2); ctx.rotate(((t * 0.6) * Math.PI) / 180); fillCover(ctx, soft.near, 0, 0, W * 1.5, H * 1.5); ctx.restore();
    }
    const pool = ctx.createRadialGradient(W / 2, H * 0.1, 0, W / 2, H * 0.1, W * 0.4);
    pool.addColorStop(0, rgba(tint, 0.30 + 0.3 * lv)); pool.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = pool; ctx.fillRect(0, 0, W, H);
    const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.22, W / 2, H / 2, W * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const s of specks) { const p = speckAt(s, t); ctx.globalAlpha = p.alpha; ctx.beginPath(); ctx.arc(p.x * W + s.r / 2, p.y * H + s.r / 2, s.r / 2, 0, Math.PI * 2); ctx.fill(); }   // the Swift's ellipse rect is r x r
    ctx.restore();
  }
}
