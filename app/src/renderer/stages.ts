import { AuraChunk, auraCurrent, ease, layout, links, bigWordFrame, bigWordWindow, bigWordIcon, Pt } from '../core/aura';
import type { RGB } from '../core/okcolor';
import { FONT } from './shared';

const rgba = (c: RGB, a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${Math.min(1, Math.max(0, a))})`;
const WARM = { r: 1, g: 0.69, b: 0.47 }, GLOW = { r: 1, g: 0.75, b: 0.35 }, GOLD = { r: 1, g: 0.9, b: 0.63 }, RING = { r: 0.94, g: 0.66, b: 0.38 };

export interface StageInput { words: AuraChunk[]; pos: number; clock: number; level: number; colourFor: (k: number) => RGB; dim?: boolean }

function sparkle(ctx: CanvasRenderingContext2D, c: Pt, r: number): void {
  ctx.beginPath();
  for (let q = 0; q < 8; q++) {
    const a = (q * Math.PI) / 4 - Math.PI / 2, rr = q % 2 === 0 ? r : r * 0.22;
    const x = c.x + Math.cos(a) * rr, y = c.y + Math.sin(a) * rr;
    if (q === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, weight: number, colour: string, align: CanvasTextAlign = 'center', glow?: { c: string; blur: number }): void {
  ctx.save(); ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = colour;
  if (glow) { ctx.shadowColor = glow.c; ctx.shadowBlur = glow.blur; }
  ctx.fillText(s, x, y); ctx.restore();
}

/** ConstellationGraph (LockEffects.swift): the words of the song join into a network of glowing stars; the word being sung rides a ring. */
export function drawConstellation(ctx: CanvasRenderingContext2D, W: number, H: number, inp: StageInput): void {
  const { words, pos, clock, level, colourFor } = inp, dim = !!inp.dim;
  if (words.length === 0 || W < 10) return;
  const cur = auraCurrent(words, pos); if (cur < 0) return;
  const seg = Math.floor(cur / 16), first = seg * 16;
  const band = { x: W * 0.22, y: H * 0.55, w: W * 0.56, h: H * 0.3 };
  const sinceSeg = pos - words[first].start;
  if (seg > 0 && sinceSeg < 0.7) drawSegment(ctx, W, band, seg - 1, (seg - 1) * 16, first - 1, 1 - ease(sinceSeg / 0.7), false);   // the full network fades while the next starts
  drawSegment(ctx, W, band, seg, first, cur, 1, true);

  function drawSegment(c: CanvasRenderingContext2D, W: number, b: typeof band, sg: number, f: number, last: number, alpha: number, ring: boolean): void {
    if (last < f || last >= words.length) return;
    const u = W / 960;                                     // every size was tuned on a 960-wide preview
    const pts: Pt[] = []; const lay = layout(sg);
    for (let k = f; k <= last; k++) { const p = lay[Math.min(Math.max(k - sg * 16, 0), lay.length - 1)]; pts.push({ x: b.x + b.w * p.x, y: b.y + b.h * p.y }); }
    c.save(); c.globalAlpha = alpha;
    // thin lines: the chain to the previous word, plus one spoke to an early word; they grow in warm, then settle to the word colour
    for (let n = 1; n < pts.length; n++) {
      const k = f + n;
      for (const l of links(n, k, sg)) {
        const chain = l === n - 1, age = pos - words[k].start, grow = chain ? ease(age / 0.28) : ease((age - 0.04) / 0.2);
        if (grow <= 0.001) continue;
        const from = pts[l], to = pts[n];
        c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(from.x + (to.x - from.x) * grow, from.y + (to.y - from.y) * grow);
        c.strokeStyle = grow < 1 ? rgba(WARM, 0.95) : rgba(colourFor(k), dim ? 0.3 : chain ? 0.8 : 0.62); c.lineWidth = Math.max(1, u); c.stroke();
      }
    }
    // a twinkling sparkle at every word, with the word just under it
    const small = 14 * u;
    for (let n = 0; n < pts.length; n++) {
      const k = f + n;
      if (ring && k === last) continue;                    // the current word is drawn below, bigger
      const fade = ease((pos - words[k].start) / 0.3); if (fade <= 0.001) continue;
      const pt = pts[n], tw = 0.9 * Math.sin(clock * 3 + k * 1.9), r = (4.4 * u + tw * u) * (0.5 + 0.5 * fade);
      c.save(); c.shadowColor = rgba(GLOW, 0.8); c.shadowBlur = 6 * u; sparkle(c, pt, r); c.fillStyle = rgba(colourFor(k), 0.95 * fade); c.fill(); c.restore();
      text(c, words[k].text, pt.x + 3 * u, pt.y + 18 * u, small, 600, rgba(colourFor(k), 0.92 * fade));
      if (n === 0 && sg > 0 && !dim) text(c, words[k].text, pt.x - 6 * u, pt.y + 24 * u, 15 * u, 800, rgba(colourFor(k), fade), 'left', { c: rgba(GLOW, 0.6), blur: 8 * u });   // the first word keeps a bold label
    }
    if (!ring) { c.restore(); return; }
    // the word being sung: a ring that glides in from the last word, a long thin flare as it lands, a bright sparkle, a big glowing label
    const idx = pts.length - 1, age = pos - words[last].start, arrive = ease(age / 0.25);
    const from = idx > 0 ? pts[idx - 1] : pts[idx], target = pts[idx];
    const cx = from.x + (target.x - from.x) * arrive, cy = from.y + (target.y - from.y) * arrive;
    const tone = colourFor(last), R = 24 * u * (1 + 0.12 * level), fl = Math.max(0.25, 1 - age / 0.6);
    const lh = R * (4 + 3 * fl), lv = lh * 0.85, thick = Math.max(1, u);
    const gh = c.createLinearGradient(cx - lh, cy, cx + lh, cy); [0, 0.85 * fl, 0].forEach((a, i) => gh.addColorStop(i / 2, rgba(GOLD, a)));
    c.fillStyle = gh; c.fillRect(cx - lh, cy - thick / 2, lh * 2, thick);
    const gv = c.createLinearGradient(cx, cy - lv, cx, cy + lv); [0, 0.85 * fl, 0].forEach((a, i) => gv.addColorStop(i / 2, rgba(GOLD, a)));
    c.fillStyle = gv; c.fillRect(cx - thick / 2, cy - lv, thick, lv * 2);
    c.strokeStyle = rgba(RING, 0.95); c.lineWidth = Math.max(1, 1.2 * u); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = rgba(RING, 0.9);
    for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2, dx = Math.cos(a), dy = Math.sin(a); c.beginPath(); c.moveTo(cx + dx * R * 1.15, cy + dy * R * 1.15); c.lineTo(cx + dx * R * 1.6, cy + dy * R * 1.6); c.stroke(); }
    c.save(); c.shadowColor = rgba(GLOW, 0.9); c.shadowBlur = 14 * u; sparkle(c, { x: cx, y: cy }, R * 0.7); c.fillStyle = rgba({ r: 1, g: 0.965, b: 0.84 }, 1); c.fill(); c.restore();
    if (!dim && idx > 0 && age < 0.35) { const q = ease(age / 0.35); c.globalAlpha = alpha * (1 - q) * 0.85; text(c, words[last - 1].text, from.x - R * 0.3, from.y + R * 2.1, (26 - 12 * q) * u, 800, rgba(colourFor(last - 1), 1)); }
    if (!dim) { c.globalAlpha = alpha * arrive; text(c, words[last].text, cx - R * 0.3, cy + R * 2.1 + (1 - arrive) * 10 * u, 26 * u, 800, rgba(tone, 1), 'center', { c: rgba({ r: 1, g: 0.69, b: 0.25 }, 0.85), blur: 14 * u }); }
    c.restore();
  }
}

// original glyphs for the Big Words picture (SF Symbols cannot ship); words without one simply have none
const GLYPH: Record<string, string> = {
  heart: 'M12 20.5C5 15 3 11.6 3 8.7A4.6 4.6 0 0 1 7.7 4c1.9 0 3.5 1 4.3 2.6C12.8 5 14.4 4 16.3 4A4.6 4.6 0 0 1 21 8.7c0 2.9-2 6.3-9 11.8z',
  star: 'M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6 6 20.9l1.3-6.7-5-4.7 6.8-.8z', moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zM11 20h2v3h-2zM1 11h3v2H1zM20 11h3v2h-3z', down: 'M11 4h2v12.2l4.6-4.6 1.4 1.4L12 20l-7-7 1.4-1.4 4.6 4.6z',
  up: 'M11 20h2V7.8l4.6 4.6 1.4-1.4L12 4l-7 7 1.4 1.4L11 7.8z', right: 'M4 11h12.2l-4.6-4.6L13 5l7 7-7 7-1.4-1.4 4.6-4.6H4z', note: 'M9 3v11.3A3.5 3.5 0 1 0 11 17.5V7h7V3z',
  drop: 'M12 2.5s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 9.5 12 2.5 12 2.5z', cloud: 'M7 18a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18z',
  bulb: 'M12 2a6.5 6.5 0 0 0-3.5 12v2.5h7V14A6.5 6.5 0 0 0 12 2zM9 18.5h6V20a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z', flame: 'M12 2s5 4.5 5 9.5a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8z',
};
const ALIAS: Record<string, string> = { sunrise: 'sun', moonstars: 'moon', rain: 'cloud', waves: 'drop' };
const glyphPath = new Map<string, Path2D>();
export const glyph = (name: string) => { const k = ALIAS[name] ?? name; if (!GLYPH[k]) return null; if (!glyphPath.has(k)) glyphPath.set(k, new Path2D(GLYPH[k])); return glyphPath.get(k)!; };

/** BigWordStage: a stack of single words; the front one is huge, the rest shrink away above and below. `cursor` is the animated position. */
export function drawBigWords(ctx: CanvasRenderingContext2D, W: number, H: number, chunks: AuraChunk[], cur: number, cursor: number, colourFor: (k: number) => RGB): void {
  if (chunks.length === 0) { text(ctx, 'No synced lyrics found', W / 2, H / 2, H * 0.04, 500, 'rgba(255,255,255,.7)'); return; }
  for (const c of bigWordWindow(chunks, cur)) {
    const f = bigWordFrame(cursor, c.id, c.text, W, H), colour = colourFor(c.id);
    const tone = f.front ? rgba(colour, 1) : f.isNext ? 'rgba(255,255,255,1)' : rgba(colour, 0.75);
    ctx.save();
    ctx.globalAlpha = f.fade; if (f.blur > 0.05) ctx.filter = `blur(${f.blur}px)`;
    ctx.translate(W / 2, H / 2 + f.y); ctx.scale(1, f.scaleY);
    ctx.font = `${f.isNext ? 'italic 700' : f.front ? '800' : '700'} ${f.fs}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${-f.fs * 0.03}px`;
    const icon = bigWordIcon(c.text), path = icon ? glyph(icon) : null, tw = ctx.measureText(c.text).width, isz = f.fs * 0.55, gap = f.fs * 0.18;
    const total = tw + (path ? gap + isz : 0), x0 = -total / 2;
    ctx.shadowColor = `rgba(0,0,0,${f.front ? 0.4 : 0.55})`; ctx.shadowBlur = f.fs * 0.12; ctx.shadowOffsetY = f.fs * 0.05;
    ctx.fillStyle = tone; ctx.fillText(c.text, x0, 0);
    if (path) { ctx.translate(x0 + tw + gap, -isz / 2); ctx.scale(isz / 24, isz / 24); ctx.fill(path); }
    ctx.restore();
  }
}
