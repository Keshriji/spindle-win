import { LockMetrics, LockMode, nextMode, lyricColour, lineHeight, scrollOffset, livePosition, dimAlpha, mmss, vividColour } from '../core/lockmetrics';
import { indexAt } from '../core/lrc';
import { auraBuild, auraCurrent, lineProgress, terminalText, AuraChunk } from '../core/aura';
import { Spring } from '../core/notch';
import { drawConstellation, drawBigWords } from './stages';
import { AuraDrumView } from './aura';
import { MistBackdrop, mistTimeline, drawMistStage, upgradedCoverURL } from './mist';
import { MistPlayhead } from '../core/mist';
import { LensStage, LensBackdropPainter } from './lens';
import { WebStage, WebBackdropPainter } from './web';
import { loadHiCover, glowPaletteFromCover } from './hicover';
import { PolarisView } from './polaris';
import { TidelineView } from './tideline';
import { FluidBackdrop } from './fluid';
import { fluidDim } from '../core/fluid';
import { SoftCover, SmokyBackdrop, drawAuraBackdrop } from './backdrops';
import { auraLevel } from '../core/aura';
import type { RGB } from '../core/okcolor';
import { drawGlow, beatLevel } from './beatglow';
import { AppState, h, css, icon, ICON, FONT, Disc, rgbCss } from './shared';

/**
 * Lock screen mode (LockScreen.swift). On macOS this draws over the system lock screen. Windows cannot draw on its secure
 * lock desktop, so here it is a full-screen mode that a global shortcut turns on and off, with the same three looks
 * (record, cover, lyrics), the same layout (percent-of-width units), and the same card.
 * Not built yet: the Fluid / Aura / Stars / Lens / Terminal / Big-word lyric styles and backdrops (they fall back to the
 * scrolling lines and the blurred cover), the star field, the glass clock shader (approximated with CSS).
 */
const EASE = 'cubic-bezier(.32,.72,0,1)';      // timingCurve(0.32, 0.72, 0, 1)
const root = document.getElementById('root') as HTMLElement;
document.body.style.fontFamily = FONT;

// backdrop ---------------------------------------------------------------------------------------------
const svgNS = 'http://www.w3.org/2000/svg';
root.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute"><filter id="sub" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear" slope="1" intercept="-0.38"/><feFuncG type="linear" slope="1" intercept="-0.38"/><feFuncB type="linear" slope="1" intercept="-0.38"/></feComponentTransfer></filter></svg>`); // .brightness(-0.38) is additive
const backdrop = h('div', { position: 'absolute', inset: 0, overflow: 'hidden' });
const bdImg = h('div', { position: 'absolute', backgroundSize: 'cover', backgroundPosition: 'center', transition: 'opacity 1.6s ease-in-out' });
const bdDirect = h('div', { position: 'absolute', inset: 0, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0, transition: 'opacity 1.6s ease-in-out' });
const bdSolid = h('div', { position: 'absolute', inset: 0, opacity: 0, transition: 'opacity .6s' });
const dim = h('div', { position: 'absolute', inset: 0, background: '#000', transition: 'opacity 1.6s ease-in-out' });
const shade = h('div', { position: 'absolute', inset: 0, background: 'linear-gradient(rgba(0,0,0,.35),transparent,rgba(0,0,0,.4))', opacity: 0, transition: 'opacity 1s' });
// the style's own backdrop (Classic background): Aura's dark heart, the smoky cover of Constellation
const styleBg = document.createElement('canvas'); css(styleBg, { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, transition: 'opacity 1.6s ease-in-out' });
const mistCanvas = document.createElement('canvas'); css(mistCanvas, { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, transition: 'opacity 1.6s ease-in-out' });   // Mist's cover and fog (WebGL2)
backdrop.append(bdImg, bdDirect, bdSolid, styleBg, mistCanvas, dim, shade); root.append(backdrop);
const fluidCanvas = document.createElement('canvas'); css(fluidCanvas, { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, transition: 'opacity .6s ease-in-out' });   // the Fluid background (WebGL2)
backdrop.insertBefore(fluidCanvas, styleBg);
const fluidGL = new FluidBackdrop(fluidCanvas); let lastFluidT = 0, fluidCoverFor: string | null | undefined;
const mistGL = new MistBackdrop(mistCanvas), mistHead = new MistPlayhead();
let mistCoverFor: string | null | undefined, wasMistBg = false, lastMistT = 0;
const lensStage = new LensStage(), lensBg = new LensBackdropPainter(), webStage = new WebStage(), webBg = new WebBackdropPainter(), polaris = new PolarisView(), tideline = new TidelineView();
let lensCover: HTMLCanvasElement | null = null, lensCoverFor: string | null | undefined;
async function loadMistCover(url: string | null): Promise<void> {
  if (!url) { await mistGL.setCover(null); return; }
  const big = upgradedCoverURL(url);
  const data = url.startsWith('data:') ? url : ((await window.spindle.cover(big)) ?? (big !== url ? await window.spindle.cover(url) : null));
  if (url === mistCoverFor) await mistGL.setCover(data);
}
const soft = new SoftCover(), smoky = new SmokyBackdrop();
let lastBgT = 0;

// clock --------------------------------------------------------------------------------------------------
const clock = h('div', { position: 'absolute', transform: 'translate(-50%,-50%)', textAlign: 'center', pointerEvents: 'none', zIndex: 2 });
const clockDate = h('div', { fontWeight: 600 }), clockTime = h('div', { fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1 });
clock.append(clockDate, clockTime); root.append(clock);

// cover, record, lyrics, card -----------------------------------------------------------------------------
const T = (extra: Record<string, string | number> = {}) => ({ position: 'absolute', transition: `left .8s ${EASE}, top .8s ${EASE}, width .8s ${EASE}, height .8s ${EASE}, border-radius .8s ${EASE}, opacity .5s`, ...extra });
const cover = h('div', T({ overflow: 'hidden', cursor: 'pointer', background: 'linear-gradient(#404040,#1f1f1f)', zIndex: 3 }));
const coverImg = h('div', { position: 'absolute', inset: 0, backgroundSize: 'cover', backgroundPosition: 'center' });
const sheen = h('div', { position: 'absolute', inset: 0, mixBlendMode: 'screen', pointerEvents: 'none', background: 'linear-gradient(135deg,transparent,rgba(255,255,255,.13),transparent),radial-gradient(circle at 0 0,rgba(255,255,255,.2),transparent 80%),linear-gradient(rgba(255,255,255,.07),transparent 30%)' });
cover.append(coverImg, sheen); root.append(cover);

const lyricsBox = h('div', T({ overflow: 'hidden', zIndex: 4, pointerEvents: 'none', transition: 'opacity .5s' }));
lyricsBox.style.webkitMaskImage = lyricsBox.style.maskImage = 'linear-gradient(transparent 0%,#000 16%,#000 84%,transparent 100%)';
const lyricsList = h('div', { position: 'absolute', left: 0, top: 0, width: '100%', transition: `transform .9s ${EASE}` });
const noLyrics = h('div', { position: 'absolute', inset: 0, display: 'none', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.6)', fontWeight: 500 }, 'No synced lyrics found');
const focusBox = h('div', { position: 'absolute', inset: 0, display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' });
const termBox = h('div', { position: 'absolute', inset: 0, display: 'none', whiteSpace: 'pre-wrap', overflow: 'hidden', color: '#30d158', textAlign: 'left' });
const burstBox = h('div', { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, pointerEvents: 'none' });
lyricsBox.append(lyricsList, noLyrics, focusBox, termBox, burstBox); root.append(lyricsBox);
// Full-screen stages (Constellation, Big Words) and the album picture that moves into the card's slot while they show
const stage = document.createElement('canvas'); css(stage, { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2, transition: 'opacity .5s' }); root.append(stage);
const auraView = new AuraDrumView(); root.append(auraView.el);
const slotCover = h('div', { position: 'absolute', zIndex: 10.5, cursor: 'pointer', backgroundSize: 'cover', backgroundPosition: 'center', background: 'linear-gradient(#404040,#1f1f1f)', boxShadow: 'inset 0 0 0 .8px rgba(255,255,255,.18)', transition: 'opacity .4s' });
root.append(slotCover);

const card = h('div', T({ zIndex: 10, overflow: 'hidden', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.22), 0 8px 30px rgba(0,0,0,.25)' }));
const cardTitle = h('div', T({ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }));
const cardArtist = h('div', T({ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }));
const tl = h('div', T({ fontWeight: 500, fontVariantNumeric: 'tabular-nums' })), tr = h('div', T({ fontWeight: 500, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }));
const barBox = h('div', T({ cursor: 'pointer' })); const barBg = h('div', { position: 'absolute', left: 0, right: 0, top: '50%', borderRadius: 99, background: 'rgba(255,255,255,.22)' }); const barFg = h('div', { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 99, background: 'rgba(255,255,255,.92)' });
barBg.append(barFg); barBox.append(barBg);
const mk = (p: string, cmd: string) => { const b = h('div', T({ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' })); b.append(icon(p, 20)); b.onclick = () => window.spindle.command(cmd); return b; };
const bPrev = mk(ICON.prev, 'previous track'), bPlay = mk(ICON.pause, 'playpause'), bNext = mk(ICON.next, 'next track');
card.append(cardTitle, cardArtist, tl, barBox, tr, bPrev, bPlay, bNext); root.append(card);

const disc = new Disc(100); css(disc.el, T({ zIndex: 11, cursor: 'pointer', filter: 'drop-shadow(0 .4vw .8vw rgba(0,0,0,.4))', overflow: 'visible' })); root.append(disc.el);
const glow = document.createElement('canvas'); css(glow, { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 50 }); root.append(glow);

// state --------------------------------------------------------------------------------------------------
let state: AppState | null = null;
let local: LockMode | null = null;       // optimistic stage while the main process saves lockStage
let lastArt: string | null | undefined, lastLines: unknown, lastStamp = 0;
window.spindle.onState((s) => { state = s; lastStamp = performance.now(); if (local === s.settings.lockStage) local = null; });
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.spindle.closeLock(); });
const advance = () => { if (!state) return; const m = nextMode((local ?? state.settings.lockStage) as LockMode); local = m; window.spindle.setLockStage(m); };
for (const el of [cover, cardTitle, cardArtist, disc.el, slotCover]) el.addEventListener('click', advance);
barBox.addEventListener('mousedown', (e) => { const t = state?.track; if (!t?.source) return; const r = barBox.getBoundingClientRect(); window.spindle.command(`seek:${(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * t.duration).toFixed(2)}`); });

/** SwiftUI's lineLimit(1) + minimumScaleFactor: shrink the text to fit its box, down to `min` of the size, then truncate. Cached per text and width. */
function fit(el: HTMLElement, size: number, min: number): void {
  const key = `${size}|${el.clientWidth}|${el.textContent}`;
  if (el.dataset.fit === key) return;
  el.style.fontSize = `${size}px`;
  if (el.scrollWidth > el.clientWidth && el.clientWidth > 0) el.style.fontSize = `${size * Math.max(min, (el.clientWidth / el.scrollWidth) * 0.98)}px`;
  el.dataset.fit = key;
}
// ---- stage state ---------------------------------------------------------------------------------------
let chunks: AuraChunk[] = [], chunkKey = '';
const bigCursor = new Spring(0, 0.34, 0.82);        // .spring(response: 0.34, dampingFraction: 0.82)
let lastCur = -2, lastFrameT = performance.now(), lastStageT = 0, lastIdx: number | null | undefined;
const auraCursor = new Spring(0, 0.4, 0.76);     // .spring(response: 0.4, dampingFraction: 0.76)
let lastTick = 0, tickCur = -1, auraCur = -2, auraFresh = true;
/** The styles with a full-screen stage built so far. The others ( Web, Chrome, Orbit, Fly, Spiral, Plunge, Tideline, Polaris, Globe) fall back to the scrolling lines. */
const STAGE_STYLES = [0, 1, 4, 5, 6, 7, 13, 14];
/** Styles whose own backdrop is drawn (Classic background). The others show the blurred cover until theirs is ported. */
const STYLE_BACKDROPS = [0, 4, 5, 6, 7, 13, 14];
const mixWhite = (c: RGB): RGB => ({ r: (c.r + 1) / 2, g: (c.g + 1) / 2, b: (c.b + 1) / 2 });
/** lightBackgroundInput: on a white background the whole stage is drawn inverted, so colours are handed over inverted (and darkened for album / rainbow). */
function lightInput(c: RGB, mode: number): RGB { let { r, g, b } = c; if (mode === 0) r = g = b = 0.06; else if (mode !== 2) { r *= 0.62; g *= 0.62; b *= 0.62; } return { r: 1 - r, g: 1 - g, b: 1 - b }; }
function burst(u: number): void {
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 2 * Math.PI, sz = (0.9 + (i % 3) * 0.35) * u;
    const sp = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sp.setAttribute('viewBox', '-12 -12 24 24'); sp.setAttribute('width', String(sz * 2)); sp.setAttribute('height', String(sz * 2));
    sp.innerHTML = `<path d="M0-11 2.4-2.4 11 0 2.4 2.4 0 11-2.4 2.4-11 0-2.4-2.4z" fill="${i % 2 === 0 ? '#ffd60a' : '#fff'}"/>`;
    css(sp as unknown as HTMLElement, { position: 'absolute', left: -sz, top: -sz, transition: 'transform 1.1s cubic-bezier(.2,.7,.3,1), opacity 1.1s ease-out', opacity: 1 });
    burstBox.append(sp);
    requestAnimationFrame(() => requestAnimationFrame(() => { sp.style.transform = `translate(${Math.cos(a) * 14 * u}px,${Math.sin(a) * 7 * u}px) scale(.3)`; sp.style.opacity = '0'; }));
    setTimeout(() => sp.remove(), 1300);
  }
}

function glassFor(style: number): string {
  if (style === 1) return 'background:rgba(255,255,255,.2);backdrop-filter:blur(34px) saturate(1.4)';   // Frosted
  if (style === 2) return 'background:rgba(18,18,20,.62);backdrop-filter:blur(30px)';                    // Dark
  return 'background:linear-gradient(135deg,rgba(255,255,255,.2),rgba(255,255,255,.07));backdrop-filter:blur(22px) saturate(1.8) brightness(1.08)'; // Liquid
}
const clockFmt = () => {
  const d = new Date();
  const date = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatToParts(d).filter((p) => p.type !== 'dayPeriod' && !(p.type === 'literal' && /[\s\u202f]/.test(p.value) && p.value.trim() === ''));
  return { date, time: parts.map((p) => p.value).join('').trim() };
};

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!state) return;
  const S = state.settings, t = state.track;
  const W = innerWidth, H = innerHeight, m = new LockMetrics(W, H), u = m.u;
  const mode = (local ?? S.lockStage) as LockMode;
  const bg = S.lyricBgStyle, lyricsMode = mode === 2;
  const light = lyricsMode && bg === 3;
  const full = lyricsMode && STAGE_STYLES.includes(S.lyricStyle);          // fullStage(): the cover and the lines step aside, the stage fills the screen
  const ink = light ? '#141414' : '#fff';

  // backdrop: blurred cover (not in record mode); in lyrics mode Fluid, Direct, White or Black replace it (classicBackdrop: lyricsOver)
  const classic = !(lyricsMode && bg !== 0), fluidBg = lyricsMode && bg === 1;
  const ownBg = full && bg === 0 && STYLE_BACKDROPS.includes(S.lyricStyle);                     // LyricsBackdrop's Classic case: the style's own backdrop, with no extra dimming
  const bigWordsBg = lyricsMode && S.lyricStyle === 1 && classic;                               // BigWordsBackdrop: the cover full bleed, softened by 2 px
  if (bigWordsBg) css(bdImg, { left: 0, top: 0, width: W, height: H, filter: 'blur(2px)', opacity: 1 });
  else css(bdImg, { left: -0.06 * W, top: -0.06 * H, width: W * 1.12, height: H * 1.12, filter: `blur(${3.2 * u}px) saturate(1.25) url(#sub)`, opacity: mode === 0 || !classic || ownBg ? 0 : 1 });
  shade.style.opacity = bigWordsBg ? '1' : '0';
  bdDirect.style.opacity = lyricsMode && bg === 2 ? '1' : '0';
  bdSolid.style.background = bg === 3 ? '#fff' : '#000'; bdSolid.style.opacity = lyricsMode && (bg === 3 || bg === 4) ? '1' : '0';
  let overlay = bigWordsBg ? 0.16 : 0.30 + S.lockDim * 0.2; if (ownBg) overlay = 0; if (lyricsMode && bg === 2) overlay = S.lockDim * 0.45; if (lyricsMode && (bg === 3 || bg === 4)) overlay = 0; if (fluidBg) overlay = fluidDim(S.lockDim);
  dim.style.opacity = String(overlay);
  if (t?.artworkURL !== lastArt) { lastArt = t?.artworkURL; const u2 = t?.artworkURL ? `url("${t.artworkURL}")` : 'none'; bdImg.style.backgroundImage = bdDirect.style.backgroundImage = coverImg.style.backgroundImage = u2; disc.setArt(t?.artworkURL ?? null); }

  // clock
  const showClock = S.lockClockOn;
  clock.style.display = showClock ? 'block' : 'none';
  css(clock, { left: W / 2, top: H * 0.17 });
  const c = clockFmt();
  clockDate.textContent = c.date; css(clockDate, { fontSize: H * 0.021, color: light ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.62)', marginBottom: H * 0.002 });
  clockTime.textContent = c.time; css(clockTime, { fontSize: H * 0.125, color: light ? 'rgba(0,0,0,.72)' : 'rgba(255,255,255,.88)', textShadow: light ? 'none' : '0 2px 24px rgba(255,255,255,.18)' });  // the glass-digit shader is not ported: plain light digits

  // cover
  const cr = m.cover(mode);
  css(cover, { opacity: full ? 0 : 1, left: cr.x, top: cr.y, width: cr.w, height: cr.h, borderRadius: m.coverRadius(mode), boxShadow: `inset 0 0 0 1px rgba(255,255,255,.14), 0 ${0.4 * u}px ${(mode === 0 ? 0.2 : 1.4) * 2 * u}px rgba(0,0,0,${mode === 0 ? 0.2 : 0.35})` });

  // record: always in record mode, else only with "Small record in cover and lyrics"; in lyrics mode the slot holds nothing here
  const showRec = mode === 0 || (S.lockRecordOn && mode !== 2);
  const rr = m.recordRect(mode, S.lockRecordSize);
  css(disc.el, { left: rr.x, top: rr.y, width: rr.w, height: rr.h, opacity: showRec ? 1 : 0, pointerEvents: showRec ? 'auto' : 'none' });
  disc.resize(rr.w); disc.setPlaying(!!t?.isPlaying); disc.tick(now);

  // card
  const k = m.card(mode), p = m.paddings(mode), slot = m.slot(mode);
  css(card, { left: k.x, top: k.y, width: k.w, height: k.h, borderRadius: 1.3 * u });
  card.style.cssText += ';' + glassFor(S.lockGlass);
  const track = t, real = !!track?.source;
  const pos = track ? Math.min(track.duration, livePosition(track, Date.now(), 0)) : 0;
  const frac = track && track.duration > 0 ? Math.min(1, Math.max(0, pos / track.duration)) : 0;
  const titleX = p.side + slot + 0.8 * u;
  const show = S.lockTitleOn;
  css(cardTitle, { left: titleX, top: p.top + (slot - 1.02 * u * 1.2 - 0.18 * u - 0.88 * u * 1.2) / 2, width: k.w - titleX - p.side, fontSize: 1.02 * u, color: ink, opacity: show ? 1 : 0 });
  css(cardArtist, { left: titleX, top: p.top + (slot - 1.02 * u * 1.2 - 0.18 * u - 0.88 * u * 1.2) / 2 + 1.02 * u * 1.2 + 0.18 * u, width: k.w - titleX - p.side, fontSize: 0.88 * u, color: light ? 'rgba(20,20,20,.62)' : 'rgba(255,255,255,.62)', opacity: show ? 1 : 0 });
  cardTitle.textContent = track?.title || 'Nothing playing'; cardArtist.textContent = track?.artist ?? '';
  const pr = m.progressRect(mode);
  const lw = 2.1 * u;
  css(tl, { left: pr.x - k.x - 0.55 * u - lw, top: pr.y - k.y, width: lw, height: pr.h, lineHeight: `${pr.h}px`, fontSize: 0.66 * u, color: ink, opacity: 0.6 });
  css(tr, { left: pr.x - k.x + pr.w + 0.55 * u, top: pr.y - k.y, width: lw, height: pr.h, lineHeight: `${pr.h}px`, fontSize: 0.66 * u, color: ink, opacity: 0.6 });
  tl.textContent = real ? mmss(pos) : '–:––'; tr.textContent = real && track ? '-' + mmss(Math.max(0, track.duration - pos)) : '–:––';
  css(barBox, { left: pr.x - k.x, top: pr.y - k.y, width: pr.w, height: pr.h });
  css(barBg, { height: 0.24 * u, marginTop: -0.12 * u }); barFg.style.width = `${frac * 100}%`; barBg.style.background = light ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.22)'; barFg.style.background = light ? 'rgba(0,0,0,.85)' : 'rgba(255,255,255,.92)';
  const cc = m.controlCenters(mode);
  [bPrev, bPlay, bNext].forEach((b, i) => { css(b, { left: cc[i].x - k.x - 1.6 * u, top: cc[i].y - k.y - 0.75 * u, width: 3.2 * u, height: 1.5 * u, opacity: S.lockControlsOn ? 1 : 0, pointerEvents: S.lockControlsOn ? 'auto' : 'none' }); });
  bPlay.replaceChildren(icon(track?.isPlaying ? ICON.pause : ICON.play, 1.3 * u, ink));
  bPrev.replaceChildren(icon(ICON.prev, 1.1 * u, ink)); bNext.replaceChildren(icon(ICON.next, 1.1 * u, ink));

  // lyrics: a full-screen stage (Constellation, Big Words) or a column (Focus, Terminal, scrolling lines)
  const lr = m.lyrics(mode), lh = lineHeight(u), lines = state.lyrics, style = S.lyricStyle, colMode = lyricsMode && !full;
  const nowMs = Date.now(), lpos = livePosition(track, nowMs, S.lyricOffset);
  const idx = track ? indexAt(lines, lpos) : null;
  const custom = { r: S.lyricR, g: S.lyricG, b: S.lyricB };
  const wordColour = (k: number): RGB => { const c = lyricColour(light ? 0 : S.lyricColorMode, light ? { r: 1, g: 1, b: 1 } : state!.tint, custom, k); return light ? lightInput(c, S.lyricColorMode) : c; };
  const graphColour = (k: number): RGB => (S.lyricColorMode === 1 ? mixWhite(wordColour(k)) : wordColour(k));   // the network wants a lighter, creamier tone
  const cur = lyricColour(light ? 0 : S.lyricColorMode, light ? { r: 1, g: 1, b: 1 } : state.tint, custom, idx ?? 0);

  // slot cover: with a full-screen stage the big cover steps aside and the album picture sits in the card's own slot
  css(slotCover, { left: k.x + p.side, top: k.y + p.top, width: slot, height: slot, borderRadius: 0.6 * u, opacity: full ? 1 : 0, pointerEvents: full ? 'auto' : 'none' });
  if (t?.artworkURL) slotCover.style.background = `center / cover url("${t.artworkURL}")`;

  // the stage canvas, 40 frames a second
  const sdpr = devicePixelRatio;
  stage.style.opacity = full ? '1' : '0'; stage.style.filter = light ? 'invert(1)' : 'none';
  const dtS = Math.min(0.1, (now - lastFrameT) / 1000); lastFrameT = now;
  if (full) {
    const key = `${lines.length}:${lines[0]?.t}:${lines[lines.length - 1]?.t}:${lines[lines.length - 1]?.s.length}`;
    if (key !== chunkKey) { chunkKey = key; chunks = auraBuild(lines, false); lastCur = -2; mistHead.reset(); lensStage.configure(lines); webStage.configure(lines); polaris.configure(lines); tideline.configure(lines); }
    const c = auraCurrent(chunks, lpos);
    if (lastCur === -2) { bigCursor.value = c; bigCursor.velocity = 0; }
    if (c !== lastCur) { lastCur = c; bigCursor.target = c; }
    bigCursor.step(dtS);
    if (now - lastStageT >= 25) {
      lastStageT = now;
      if (stage.width !== W * sdpr) { stage.width = W * sdpr; stage.height = H * sdpr; }
      const sx = stage.getContext('2d')!; sx.setTransform(sdpr, 0, 0, sdpr, 0, 0); sx.clearRect(0, 0, W, H);
      const live = state.audioAgeMs + (now - lastStamp) < 1500, level = live ? state.audioLevel : 0.3, clockS = nowMs / 1000;
      if (style === 0) drawConstellation(sx, W, H, { words: chunks, pos: lpos, clock: clockS, level, colourFor: graphColour });
      else if (style === 13) tideline.draw(sx, W, H, lpos, nowMs / 1000 - 978307200);
      else if (style === 14) polaris.draw(sx, W, H, lpos, nowMs / 1000 - 978307200);
      else if (style === 7) webStage.draw(sx, W, H, webStage.head.filtered(lpos), nowMs / 1000, wordColour);
      else if (style === 6) lensStage.draw(sx, W, H, lensStage.head.filtered(lpos), S.lensWeight, S.lensShake, wordColour);
      else if (style === 5) drawMistStage(sx, W, H, mistTimeline(chunks, W, H, S.mistWeight), mistHead.filtered(lpos), S.mistCamera, S.mistWeight, wordColour);
      else {
        if (S.constellationBehind) drawConstellation(sx, W, H, { words: chunks, pos: lpos, clock: clockS, level, colourFor: wordColour, dim: true });
        if (style === 1) drawBigWords(sx, W, H, chunks, c, bigCursor.value, wordColour);
      }
    }
    if (style === 4) {                                                                                  // Aura: the drum is DOM (CSS 3D); the cursor follows the 0.15 s timeline tick
      if (now - lastTick >= 150 || lastTick === 0) { lastTick = now; tickCur = c; }
      if (tickCur !== auraCur) { auraCur = tickCur; auraCursor.target = tickCur; if (auraFresh) { auraCursor.value = tickCur; auraCursor.velocity = 0; auraFresh = false; } }
      auraCursor.step(dtS);
      auraView.el.style.display = 'block'; auraView.update(W, H, chunks, tickCur, auraCursor.value, wordColour);
    } else if (auraView.el.style.display !== 'none') { auraView.el.style.display = 'none'; auraView.clear(); auraFresh = true; }
    auraView.el.style.filter = light ? 'invert(1)' : 'none';
  } else {
    if (lastCur !== -2) { lastCur = -2; stage.getContext('2d')!.clearRect(0, 0, stage.width, stage.height); }
    if (auraView.el.style.display !== 'none') { auraView.el.style.display = 'none'; auraView.clear(); auraFresh = true; }
  }

  // Fluid: 30 frames a second, at half resolution on big screens (all soft gradient); not drawn when it is not showing
  fluidCanvas.style.opacity = fluidBg ? '1' : '0';
  if (fluidBg && now - lastFluidT >= 33) {
    lastFluidT = now; if ((t?.artworkURL ?? null) !== fluidCoverFor) { fluidCoverFor = t?.artworkURL ?? null; void fluidGL.setCover(fluidCoverFor); }
    const sc = W * sdpr > 1400 ? 0.5 : 1, fw = Math.max(1, Math.round(W * sdpr * sc)), fh = Math.max(1, Math.round(H * sdpr * sc));
    if (fluidCanvas.width !== fw || fluidCanvas.height !== fh) { fluidCanvas.width = fw; fluidCanvas.height = fh; }
    fluidGL.draw(now, S.fluidBlur);
  }

  // the style's own backdrop, 20 frames a second
  const mistBg = ownBg && S.lyricStyle === 5;
  styleBg.style.opacity = ownBg && !mistBg ? '1' : '0'; mistCanvas.style.opacity = mistBg ? '1' : '0';
  if (mistBg && !wasMistBg) mistGL.restart();                                                          // the fog schedule counts from when the screen opened
  wasMistBg = mistBg;
  if (mistBg && now - lastMistT >= 33) {                                                               // 30 frames a second
    lastMistT = now;
    if ((t?.artworkURL ?? null) !== mistCoverFor) { mistCoverFor = t?.artworkURL ?? null; void loadMistCover(mistCoverFor); }
    if (mistCanvas.width !== Math.round(W * sdpr)) { mistCanvas.width = Math.round(W * sdpr); mistCanvas.height = Math.round(H * sdpr); }
    mistGL.draw(now, lpos, mistTimeline(chunks, W, H, S.mistWeight), S.mistFog, S.mistCamera);
  }
  if (ownBg && !mistBg && now - lastBgT >= (S.lyricStyle === 6 || S.lyricStyle === 7 ? 33 : 50)) {
    lastBgT = now; soft.load(t?.artworkURL);
    if ((S.lyricStyle === 6 || S.lyricStyle === 7 || S.lyricStyle === 13 || S.lyricStyle === 14) && (t?.artworkURL ?? null) !== lensCoverFor) { const u = lensCoverFor = t?.artworkURL ?? null; void loadHiCover(u).then((c) => { if (u === lensCoverFor) { lensCover = c; { const gp = glowPaletteFromCover(c), ck = nowMs / 1000 - 978307200; polaris.setPalette(gp, ck); tideline.setPalette(gp, ck); } } }); }
    if (styleBg.width !== W * sdpr) { styleBg.width = W * sdpr; styleBg.height = H * sdpr; }
    const bx = styleBg.getContext('2d')!; bx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
    const ts = nowMs / 1000, live = state.audioAgeMs + (now - lastStamp) < 1500;
    if (S.lyricStyle === 7) webBg.draw(bx, W, H, (Date.now() / 1000 - 978307200) * S.webFlow, live ? state.audioLevel : 0, lensCover);
    else if (S.lyricStyle === 6) lensBg.draw(bx, W, H, ts, S.lensFog, live ? state.audioLevel : 0, lensCover);
    else if (S.lyricStyle === 4) drawAuraBackdrop(bx, W, H, ts, auraLevel(live, state.audioLevel, ts), state.tint, soft);
    else smoky.draw(bx, W, H, ts, live, state.audioLevel, state.bands[0] ?? 0, state.tint, soft);
  }

  // the column
  const scrolling = colMode && style !== 2 && style !== 3;
  css(lyricsBox, { left: lr.x, top: lr.y, width: lr.w, height: lr.h, opacity: colMode ? 1 : 0, transitionDelay: colMode ? '.25s' : '0s' });
  const mask = scrolling ? 'linear-gradient(transparent 0%,#000 16%,#000 84%,transparent 100%)' : 'none'; lyricsBox.style.webkitMaskImage = lyricsBox.style.maskImage = mask;
  lyricsList.style.display = scrolling ? 'block' : 'none'; focusBox.style.display = colMode && style === 2 ? 'flex' : 'none'; termBox.style.display = colMode && style === 3 ? 'block' : 'none';
  noLyrics.style.display = colMode && lines.length === 0 ? 'flex' : 'none'; css(noLyrics, { fontSize: 1.4 * u });
  if (idx !== lastIdx) { lastIdx = idx; if (scrolling && lines.length) burst(u); }                // LockBurst: a shower of sparkles on every new line
  if (lines !== lastLines) {
    lastLines = lines;
    lyricsList.replaceChildren(...lines.map((l) => h('div', { fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', transition: 'color .4s' }, l.s === '' ? '♪' : l.s)));
  }
  if (scrolling) {
    Array.from(lyricsList.children).forEach((el, i) => {
      const e = el as HTMLElement; css(e, { height: lh, lineHeight: `${lh}px` }); fit(e, 1.78 * u, 0.55);
      e.style.color = idx !== null && i === idx ? rgbCss(cur) : `rgba(${light ? '0,0,0' : '255,255,255'},${dimAlpha(S.lockNextLineOn)})`;
    });
    lyricsList.style.transform = `translateY(${scrollOffset(lr.h, idx ?? 0, lh)}px)`;
  } else if (colMode && style === 2 && lines.length) {                                                // Focus: five lines, the one being sung sharp and large
    if (focusBox.childElementCount !== 5) focusBox.replaceChildren(...Array.from({ length: 5 }, () => h('div', { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', textAlign: 'center', transition: 'filter .45s, opacity .45s' })));
    css(focusBox, { gap: 0.7 * u });
    Array.from(focusBox.children).forEach((el, n) => {
      const d = n - 2, e = el as HTMLElement, txt = lines[(idx ?? -1) + d]?.s ?? '';
      e.textContent = txt === '' ? '\u00a0' : txt; e.style.fontWeight = d === 0 ? '800' : '500'; fit(e, (d === 0 ? 3.2 : 1.8) * u, 0.5); css(e, { color: `rgba(255,255,255,${d === 0 ? 1 : 0.55 - Math.abs(d) * 0.15})`, filter: `blur(${Math.abs(d) * (0.04 + 0.32 * S.lensBend) * u}px)` });
    });
  } else if (colMode && style === 3 && lines.length) {                                               // Terminal: typed out in green
    const line = lines[idx ?? -1]?.s ?? '', on = Math.floor(nowMs / 500) % 2 === 0;
    termBox.textContent = '> ' + terminalText(line, lineProgress(lines, idx, lpos)) + (on ? '▌' : ' ');
    css(termBox, { fontFamily: '"Cascadia Mono",Consolas,"Courier New",monospace', fontSize: 2.2 * u, fontWeight: 500, textShadow: `0 0 ${0.6 * u}px rgba(48,209,88,.7)`, lineHeight: 1.25 });
    termBox.style.webkitLineClamp = '3';
  }

  // Beat Glow over the lock screen (glowOn && glowOnLock)
  const g = glow; const dpr = devicePixelRatio;
  if (g.width !== W * dpr) { g.width = W * dpr; g.height = H * dpr; }
  const gx = g.getContext('2d')!;
  if (S.glowOn && S.glowOnLock && (!S.glowOnlyWhilePlaying || t?.isPlaying)) {
    gx.save(); gx.scale(dpr, dpr);
    const tt = Date.now() / 1000;
    drawGlow(gx, W, H, S, beatLevel(S, tt, state.audioLevel, (state.audioAgeMs + (now - lastStamp)) / 1000), tt, state.tint);
    gx.restore();
  } else gx.clearRect(0, 0, g.width, g.height);
}
requestAnimationFrame(frame);
