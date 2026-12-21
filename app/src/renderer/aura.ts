import { AuraChunk, drumFont, drumFrame, drumWindow, perspectiveDistance } from '../core/aura';
import type { RGB } from '../core/okcolor';
import { FONT, h, css, rgbCss } from './shared';

/**
 * AuraDrum (LockEffects.swift): one huge word at a time on a turning 3D drum. Built from DOM elements with CSS 3D so the
 * tilt is a real perspective projection, as rotation3DEffect is. Modifier order from the Swift (inner to outer):
 * scale, rotation3D(x axis, perspective 0.55), offset, blur, opacity. The blur and opacity sit on an outer layer so the
 * blur happens after the tilt, in screen space, as in SwiftUI.
 */
const measure = document.createElement('canvas').getContext('2d')!;
const widths = new Map<string, number>();
function textWidth(text: string, fs: number): number {
  const key = `${text}|${fs.toFixed(1)}`; let w = widths.get(key);
  if (w === undefined) {
    measure.font = `900 ${fs}px ${FONT}`; (measure as unknown as { letterSpacing: string }).letterSpacing = `${-fs * 0.045}px`;
    w = measure.measureText(text).width; widths.set(key, w); if (widths.size > 400) widths.clear();
  }
  return w;
}

export class AuraDrumView {
  readonly el = h('div', { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2, overflow: 'hidden' });
  private words = new Map<number, { outer: HTMLElement; inner: HTMLElement }>();
  private empty = h('div', { position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)', textAlign: 'center', fontWeight: 500, color: 'rgba(255,255,255,.6)', display: 'none' }, 'No synced lyrics found');
  constructor() { this.el.append(this.empty); }

  /** `cur` is the chunk being sung (updated on the 0.15 s timeline tick), `cursor` the spring-animated position of the drum. */
  update(W: number, H: number, chunks: AuraChunk[], cur: number, cursor: number, colourFor: (k: number) => RGB): void {
    this.empty.style.display = chunks.length === 0 ? 'block' : 'none'; this.empty.style.fontSize = `${H * 0.04}px`;
    const visible = new Set<number>();
    for (const c of drumWindow(chunks, cur)) {
      visible.add(c.id);
      let w = this.words.get(c.id);
      if (!w) {
        const inner = h('div', { position: 'absolute', left: 0, top: 0, width: '100%', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 900, lineHeight: 1.2 }, c.text);
        const outer = h('div', { position: 'absolute', left: '5%', width: '90%', top: '50%' }); outer.append(inner); this.el.append(outer);
        w = { outer, inner }; this.words.set(c.id, w);
      }
      const fs0 = drumFont(c.text, W, H), avail = W * 0.9, tw = textWidth(c.text, fs0);
      const fs = tw > avail ? fs0 * Math.max(0.3, avail / tw) : fs0;      // minimumScaleFactor(0.3); lineLimit(1) truncates below it
      const f = drumFrame(c.id, cursor, H * 0.42), D = perspectiveDistance(avail, fs * 1.2);
      css(w.outer, { height: fs * 1.2, marginTop: -fs * 0.6, transform: `translateY(${f.y}px)`, opacity: f.fade, filter: f.blur > 0.05 ? `blur(${f.blur}px)` : 'none', display: f.fade <= 0.001 ? 'none' : 'block' });
      css(w.inner, {
        fontSize: fs, letterSpacing: `${-fs * 0.045}px`, color: rgbCss(colourFor(c.id)), height: fs * 1.2, overflow: tw * (fs / fs0) > avail * 1.001 ? 'hidden' : 'visible', textOverflow: 'ellipsis',
        textShadow: `0 ${fs * 0.04}px ${fs * 0.12}px rgba(0,0,0,.35)`,        // shadow(radius fs*0.06 = blur 2x, y fs*0.04)
        transform: `perspective(${D}px) rotateX(${f.angle}deg) scale(${f.scale})`, transformOrigin: '50% 50%',
      });
      w.inner.style.color = rgbCss(colourFor(c.id));
    }
    for (const [id, w] of this.words) if (!visible.has(id)) { w.outer.remove(); this.words.delete(id); }
  }
  clear(): void { for (const w of this.words.values()) w.outer.remove(); this.words.clear(); this.empty.style.display = 'none'; }
}
