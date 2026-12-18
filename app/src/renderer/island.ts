import { notchPath, islandLook, Spring } from '../core/notch';
import { livePosition, mmss } from '../core/lockmetrics';
import { AppState, RTrack, h, css, icon, ICON, FONT, Disc } from './shared';

/**
 * The notch island (IslandView.swift): attached to the top edge at the centre of the screen, where the camera sits.
 * Closed it is the notch itself (black), with a record and level bars in two wings when something plays. Opened (hover, or
 * click with "Open on click") it grows into the compact music card. Shape, sizes, radii and the spring come from the Swift.
 * Not built yet: the Now/Tray dashboard, weather / mirror / clipboard pages, pop-ups, glass material.
 */
const root = document.getElementById('root') as HTMLElement;
const NOTHING: RTrack = { title: 'Nothing playing', artist: '', artworkURL: null, position: 0, duration: 1, isPlaying: false, polledAt: 0, source: '' };

const island = h('div', { position: 'absolute', top: 0, left: 0, pointerEvents: 'auto' });
const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.style.cssText = 'position:absolute;inset:0;overflow:visible';
const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('fill', '#000'); svg.append(path);
const content = h('div', { position: 'absolute', inset: 0, overflow: 'hidden', fontFamily: FONT, color: '#fff' });
island.append(svg, content); root.append(island);

// ---- closed wings ----------------------------------------------------------------------------------
const wingL = h('div', { position: 'absolute', left: 0, top: 0, width: 28, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' });
const wingR = h('div', { position: 'absolute', right: 0, top: 0, width: 28, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 });
const miniRec = new Disc(20); wingL.append(h('div', { position: 'relative', width: 20, height: 20 })); (wingL.firstChild as HTMLElement).append(miniRec.el);
const miniBars = Array.from({ length: 4 }, () => { const b = h('div', { width: 3, height: 3, borderRadius: 2, background: '#fff', transition: 'height .08s' }); wingR.append(b); return b; });
const closed = h('div', { position: 'absolute', inset: 0, transition: 'opacity .2s' }); closed.append(wingL, wingR); content.append(closed);

// ---- open compact card -----------------------------------------------------------------------------
const card = h('div', { position: 'absolute', left: 10, right: 10, top: 26, bottom: 8, padding: '0 14px', opacity: 0, transition: 'opacity .18s', display: 'flex', flexDirection: 'column', gap: 5, boxSizing: 'border-box' });
const top = h('div', { display: 'flex', alignItems: 'center', gap: 10 });
const cover = new Disc(44); cover.el.style.position = 'relative'; cover.el.style.flex = '0 0 44px';
const flatCover = h('div', { width: 44, height: 44, flex: '0 0 44px', borderRadius: '18%', background: 'rgba(128,128,128,.3) center / cover' });
const texts = h('div', { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 });
const title = h('div', { fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
const artist = h('div', { fontSize: 12, color: 'rgba(255,255,255,.65)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 1 });
texts.append(title, artist);
const eq = h('div', { display: 'flex', alignItems: 'flex-end', gap: 2, height: 18, width: 5 * 5 });
top.append(cover.el, flatCover, texts, eq);
const prog = h('div', { display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, fontVariantNumeric: 'tabular-nums', color: 'rgba(255,255,255,.7)', height: 14 });
const tEl = h('span', {}, '0:00'), tRem = h('span', {}, '0:00');
const barBox = h('div', { flex: 1, height: 14, position: 'relative', cursor: 'pointer' });
const barBg = h('div', { position: 'absolute', left: 0, right: 0, top: '50%', height: 4, marginTop: -2, borderRadius: 2, background: 'rgba(255,255,255,.22)', transition: 'height .1s, margin .1s' });
const barFg = h('div', { position: 'absolute', left: 0, top: 0, bottom: 0, width: '0%', borderRadius: 2, background: 'rgba(255,255,255,.92)' });
barBg.append(barFg); barBox.append(barBg); prog.append(tEl, barBox, tRem);
const ctlRow = h('div', { position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 30, height: 26 });
const mkBtn = (p: string, size: number, cmd: () => void): HTMLElement => {
  const b = h('button', { all: 'unset', cursor: 'pointer', width: 30, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'transform .1s' });
  b.append(icon(p, size)); b.onmousedown = () => (b.style.transform = 'scale(.88)'); b.onmouseup = b.onmouseleave = () => (b.style.transform = ''); b.onclick = cmd; return b;
};
const bPrev = mkBtn(ICON.prev, 18, () => window.spindle.command('previous track'));
const bPlay = mkBtn(ICON.pause, 22, () => window.spindle.command('playpause'));
const bNext = mkBtn(ICON.next, 18, () => window.spindle.command('next track'));
ctlRow.append(bPrev, bPlay, bNext);
card.append(top, prog, ctlRow); content.append(card);

// ---- seek by dragging the bar (DragGesture on the capsule) -------------------------------------------
let scrub: number | null = null;
const frac = (e: MouseEvent) => { const r = barBox.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(r.width, 1))); };
barBox.onmousedown = (e) => {
  if (!state?.track?.source) return;
  scrub = frac(e);
  const move = (ev: MouseEvent) => { scrub = frac(ev); };
  const up = (ev: MouseEvent) => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); const t = state?.track; if (t) window.spindle.command(`seek:${(frac(ev) * t.duration).toFixed(2)}`); scrub = null; };
  addEventListener('mousemove', move); addEventListener('mouseup', up);
};

// ---- state, open/close, animation --------------------------------------------------------------------
let state: AppState | null = null;
let open = false, inside = false, closeTimer: number | undefined;
const wS = new Spring(190), hS = new Spring(32), earS = new Spring(4), topS = new Spring(14), botS = new Spring(14), liftS = new Spring(0);
let lastFit = '', lastArt: string | null | undefined, lastRef = performance.now();

window.spindle.onState((s) => { state = s; });
const setOpen = (v: boolean) => { open = v; };
window.spindle.onPointer((v) => {
  inside = v;
  if (!state) return;
  if (state.settings.openOnClick) { if (!v) schedule(false); else clearTimeout(closeTimer); }
  else if (v) { clearTimeout(closeTimer); setOpen(true); } else schedule(false);
});
function schedule(v: boolean) { clearTimeout(closeTimer); closeTimer = window.setTimeout(() => setOpen(v), 160); }
island.addEventListener('click', (e) => {
  if (!state?.settings.openOnClick || (e.target as HTMLElement).closest('button,[data-bar]')) return;
  if (!open) setOpen(true);
});

function paint(now: number): void {
  requestAnimationFrame(paint);
  const dt = (now - lastRef) / 1000; lastRef = now;
  if (!state) return;
  const s = state.settings, t = state.track;
  const resp = 0.42 / s.animSpeed;
  for (const sp of [wS, hS, earS, topS, botS, liftS]) sp.setResponse(resp);
  const look = islandLook({ open, hasTrack: !!t, floating: s.floatingIsland });
  wS.target = look.w; hS.target = look.h; earS.target = look.ear; topS.target = look.top; botS.target = look.bottom; liftS.target = look.lift;
  const w = wS.step(dt), hh = hS.step(dt), ear = earS.step(dt), tp = topS.step(dt), bt = botS.step(dt), lift = liftS.step(dt);
  css(island, { width: w, height: hh, left: (innerWidth - w) / 2, top: lift });
  path.setAttribute('d', notchPath(w, hh, ear, tp, bt));
  content.style.clipPath = `path("${notchPath(w, hh, ear, tp, bt)}")`;
  const key = `${Math.round(w)}x${Math.round(hh)}`;
  if (key !== lastFit) { lastFit = key; window.spindle.fit(w, hh + lift); }
  // hide when idle: fade the whole island if nothing plays
  island.style.opacity = s.hideWhenIdle && !t ? '0' : '1'; island.style.transition = 'opacity .4s';
  closed.style.opacity = open ? '0' : '1'; card.style.opacity = open && hh > 100 ? '1' : '0';
  card.style.pointerEvents = open ? 'auto' : 'none';
  const tr = t ?? NOTHING;
  // closed wings
  const playing = !!t?.isPlaying;
  wingL.style.display = wingR.style.display = t ? 'flex' : 'none';
  miniRec.setPlaying(playing); miniRec.tick(now);
  if (tr.artworkURL !== lastArt) { lastArt = tr.artworkURL; miniRec.setArt(tr.artworkURL); cover.setArt(tr.artworkURL); flatCover.style.background = tr.artworkURL ? `center / cover url("${tr.artworkURL}")` : 'rgba(128,128,128,.3)'; }
  miniBars.forEach((b, i) => { b.style.height = `${Math.max(3, Math.min(14, 3 + (state!.bands[i * 2] ?? 0) * 11))}px`; });
  // open card
  cover.el.style.display = s.turntable ? 'block' : 'none'; flatCover.style.display = s.turntable ? 'none' : 'block';
  cover.setPlaying(playing); cover.tick(now);
  title.textContent = tr.title; artist.textContent = tr.artist;
  const real = tr.source !== '';
  const pos = Math.min(tr.duration, livePosition(tr, Date.now(), 0));
  const f = scrub ?? Math.min(1, pos / Math.max(tr.duration, 1));
  barFg.style.width = `${f * 100}%`; barBg.style.height = scrub === null ? '4px' : '6px'; barBg.style.marginTop = scrub === null ? '-2px' : '-3px';
  tEl.textContent = real ? mmss(f * tr.duration) : '–:––'; tRem.textContent = real ? '-' + mmss(tr.duration - f * tr.duration) : '–:––';
  bPlay.replaceChildren(icon(tr.isPlaying ? ICON.pause : ICON.play, 22));
  // equaliser (eqOn / eqBars / eqSensitivity / eqColorMode)
  eq.style.display = s.eqOn ? 'flex' : 'none';
  if (eq.childElementCount !== s.eqBars) { eq.replaceChildren(...Array.from({ length: s.eqBars }, () => h('div', { width: 3, height: 2, borderRadius: 2, background: '#fff', transition: 'height .08s' }))); }
  Array.from(eq.children).forEach((b, i) => {
    const lv = playing ? Math.min(1, (state!.bands[Math.floor((i * 8) / s.eqBars)] ?? 0) * s.eqSensitivity) : 0;
    (b as HTMLElement).style.height = `${2 + lv * 16}px`; (b as HTMLElement).style.background = s.eqColorMode === 1 ? `hsl(${(i / s.eqBars) * 300},85%,62%)` : '#fff';
  });
}
requestAnimationFrame(paint);
