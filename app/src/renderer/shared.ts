import type { SettingsData } from '../core/settings.generated';
import type { LyricLine } from '../core/lrc';
import type { RGB } from '../core/okcolor';

/** What the main process sends every window (channel `spindle:state`). */
export interface RTrack { title: string; artist: string; artworkURL: string | null; position: number; duration: number; isPlaying: boolean; polledAt: number; source: string }
export interface AppState { windows?: { lockShortcut: string; shortcutOk: boolean }; accent?: string; pane?: string; settings: SettingsData; track: RTrack | null; lyrics: LyricLine[]; tint: RGB; audioLevel: number; audioAgeMs: number; bands: number[] }

export interface SpindleApi {
  onState(cb: (s: AppState) => void): void;
  onGlowState(cb: (s: any) => void): void; // eslint-disable-line @typescript-eslint/no-explicit-any
  onPointer(cb: (inside: boolean) => void): void;
  fit(w: number, h: number): void;
  command(cmd: string): void;
  setLockStage(n: number): void;
  closeLock(): void;
  cover(url: string): Promise<string | null>;
  setSetting(key: string, value: number | boolean | string[]): void;
  action(id: string): void;
  openLink(url: string): void;
  setPane(id: string): void;
  windowAction(a: 'close' | 'minimize'): void;
  setShortcut(accelerator: string): void;
}
declare global { interface Window { spindle: SpindleApi } }

export const FONT = `"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif`; // SF is not licensed for Windows
export const css = (el: HTMLElement, s: Record<string, string | number>): HTMLElement => {
  for (const [k, v] of Object.entries(s)) (el.style as unknown as Record<string, string>)[k] = typeof v === 'number' && !/opacity|zIndex|fontWeight|flex|lineHeight/.test(k) ? `${v}px` : String(v);
  return el;
};
export function h(tag: string, s: Record<string, string | number> = {}, text?: string): HTMLElement {
  const e = document.createElement(tag); css(e, s); if (text !== undefined) e.textContent = text; return e;
}
export const rgbCss = (c: RGB, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;

/** Original transport glyphs (filled shapes), 24x24 viewBox. */
export const ICON = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z',
  next: 'M5 5v14l9-7zM15.5 5h3v14h-3z',
  prev: 'M19 5v14l-9-7zM5.5 5h3v14h-3z',
  heart: 'M12 20.5C5 15 3 11.6 3 8.7A4.6 4.6 0 0 1 7.7 4c1.9 0 3.5 1 4.3 2.6C12.8 5 14.4 4 16.3 4A4.6 4.6 0 0 1 21 8.7c0 2.9-2 6.3-9 11.8z',
};
export function icon(path: string, size: number, color = '#fff'): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', path); p.setAttribute('fill', color); s.append(p);
  return s;
}

/** SpinningRecord (LockScreen.swift): near-black disc, 26 grooves, an angular sheen, the cover in the middle, a centre hole. Turns 100 deg/s while playing. */
export class Disc {
  readonly el: HTMLElement; private disc: HTMLElement; private art: HTMLElement;
  private base = 0; private anchor = performance.now(); private playing = false;
  constructor(public size: number) {
    this.el = h('div', { position: 'absolute', borderRadius: '50%', overflow: 'hidden' });
    this.disc = h('div', { position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgb(14,13,13)' });
    const grooves = Array.from({ length: 26 }, (_, i) => `radial-gradient(circle at 50% 50%, transparent calc(${(0.32 + i * 0.026) * 50}% - 0.5px), rgba(255,255,255,0.035) calc(${(0.32 + i * 0.026) * 50}% - 0.5px), rgba(255,255,255,0.035) ${(0.32 + i * 0.026) * 50}%, transparent ${(0.32 + i * 0.026) * 50}%)`);
    this.disc.style.background = `conic-gradient(rgba(255,255,255,.10), transparent 25%, rgba(255,255,255,.05) 50%, transparent 75%, rgba(255,255,255,.10)), ${grooves.join(',')}, rgb(14,13,13)`;
    this.art = h('div', { position: 'absolute', left: '33%', top: '33%', width: '34%', height: '34%', borderRadius: '50%', backgroundSize: 'cover', backgroundPosition: 'center', background: 'rgb(64,64,64)' });
    const hole = h('div', { position: 'absolute', left: '47.75%', top: '47.75%', width: '4.5%', height: '4.5%', borderRadius: '50%', background: '#000' });
    const rim = h('div', { position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: 'inset 0 0 0 0.8px rgba(255,255,255,.08)' });
    this.disc.append(this.art, hole, rim); this.el.append(this.disc); this.resize(size);
  }
  resize(size: number): void { this.size = size; css(this.el, { width: size, height: size }); }
  setArt(url: string | null): void { this.art.style.background = url ? `center / cover url("${url.replace(/"/g, '%22')}")` : 'rgb(64,64,64)'; }
  setPlaying(p: boolean): void {
    if (p === this.playing) return;
    if (p) this.anchor = performance.now(); else this.base = (this.base + ((performance.now() - this.anchor) / 1000) * 100) % 360;
    this.playing = p;
  }
  tick(now = performance.now()): void {
    const a = this.playing ? (this.base + ((now - this.anchor) / 1000) * 100) % 360 : this.base;
    this.disc.style.transform = `rotate(${a}deg)`;
  }
}
