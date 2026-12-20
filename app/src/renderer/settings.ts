import layout from '../../../shared/settings.layout.json';
import { AppState, h, css, FONT } from './shared';
import { drawGlow, beatLevel, GlowSettings } from './beatglow';

/**
 * The Settings window, generated from the macOS SettingsUI.swift (shared/settings.layout.json): same 12 panes, cards, labels,
 * ranges, options, footers and visibility rules. A control whose setting nothing in the Windows build reads yet is dimmed and
 * tagged "Coming soon" instead of pretending to work. Window 920 x 640, sidebar 240, radius 20, cards 13, rows 13/11 pt.
 */
interface Item { kind: string; label?: string; caption?: string; binding?: string; bindings?: string[]; min?: number; max?: number; format?: string; options?: (string | { title: string; caption: string })[]; value?: string; url?: string; action?: string; implemented: boolean; enabledOptions?: number[]; mode?: 'direct' | 'bool_as_index' | 'invert'; railKey?: string; conditions: Cond[] }
interface Cond { key: string; op: string; value?: number; dynamic?: boolean }
interface Card { title: string; footer: string; conditions: Cond[]; items: Item[] }
const L = layout as unknown as { panes: { id: string; title: string; icon: string; section: string; keywords: string }[]; layout: Record<string, Card[]> };
declare const __VERSION__: string;
type S = Record<string, number | boolean | string[]>;
let state: AppState | null = null, S: S = {}, pane = 'nowPlaying', query = '';
let tint = { r: 0.04, g: 0.52, b: 1 }, shownTint = { ...tint };
const root = document.getElementById('root') as HTMLElement;
document.body.style.fontFamily = FONT;
const TINT = () => `rgb(${Math.round(shownTint.r * 255)},${Math.round(shownTint.g * 255)},${Math.round(shownTint.b * 255)})`;
const tintA = (a: number) => `rgba(${Math.round(shownTint.r * 255)},${Math.round(shownTint.g * 255)},${Math.round(shownTint.b * 255)},${a})`;

// original line icons for the 12 panes (SF Symbols cannot ship on Windows), 24x24, stroke based
const ICONS: Record<string, string> = {
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', capsule: 'M7 8h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', window: 'M3.5 5h17v14h-17zM3.5 9h17', quote: 'M5 17c0-4 1-7 4-9M13 17c0-4 1-7 4-9M5 17h4v-4H5zM13 17h4v-4h-4z',
  speaker: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11', light: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  keyboard: 'M3 7h18v10H3zM6.5 10.5h1M10 10.5h1M13.5 10.5h1M17 10.5h1M7 14h10', headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5a1 1 0 1 0 0 .01', face: 'M4 8V5h3M17 4h3v3M20 16v3h-3M7 20H4v-3M9 10v1.5M15 10v1.5M9 15c1.5 1.4 4.5 1.4 6 0', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8',
};
function svgIcon(name: string, size: number, color = 'currentColor'): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[name]); p.setAttribute('fill', 'none'); p.setAttribute('stroke', color); p.setAttribute('stroke-width', '1.8'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); s.append(p); return s;
}

// ---- conditions ------------------------------------------------------------------------------------
function holds(c: Cond): boolean {
  if (c.dynamic) return false;                         // face.enrolled and friends: the feature is not built yet
  const v = S[c.key] as number | boolean;
  switch (c.op) { case '==': return v === c.value; case '!=': return v !== c.value; case '>': return (v as number) > (c.value as number); case '<': return (v as number) < (c.value as number); case 'truthy': return !!v; default: return false; }
}
const visible = (cs: Cond[]) => cs.every(holds);
const fmt = (f: string, v: number) => f.replace(/%%/g, '\u0001').replace(/%\.(\d)f/, (_m, d) => v.toFixed(Number(d))).replace(/%d/, String(Math.round(v))).replace(/%f/, v.toFixed(6)).replace(/\u0001/g, '%');
/** A boolean bound through asInt($s.flag) reads as index 0/1 and writes back a real boolean; an inverted binding (heart: on = index 0) flips it. */
const selIndex = (it: Item): number => (it.mode === 'bool_as_index' ? (S[it.binding!] ? 1 : 0) : it.mode === 'invert' ? (S[it.binding!] ? 0 : 1) : (S[it.binding!] as number));
const pick = (it: Item, i: number): void => set(it.binding!, it.mode === 'bool_as_index' ? i === 1 : it.mode === 'invert' ? i === 0 : i);
const set = (k: string, v: number | boolean | string[]) => { S[k] = v; window.spindle.setSetting(k, v); render(); };
const disabledStyle = (it: Item): Record<string, string | number> => (it.implemented ? {} : { opacity: 0.42, pointerEvents: 'none' });

// ---- widgets -----------------------------------------------------------------------------------------
function rowBase(title: string, subtitle: string | undefined, it: Item, trailing?: HTMLElement): HTMLElement {
  const r = h('div', { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', ...disabledStyle(it) });
  const t = h('div', { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 });
  t.append(h('div', { fontSize: 13 }, title));
  if (subtitle) t.append(h('div', { fontSize: 11, color: 'rgba(235,235,245,.6)' }, subtitle));
  r.append(t); if (!it.implemented) r.append(h('span', { fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 99, background: 'rgba(255,255,255,.14)', color: 'rgba(255,255,255,.8)', whiteSpace: 'nowrap', pointerEvents: 'none' }, 'COMING SOON'));
  if (trailing) r.append(trailing); return r;
}
function toggle(key: string): HTMLElement {
  const on = !!S[key];
  const sw = h('div', { width: 38, height: 22, borderRadius: 11, background: on ? TINT() : 'rgba(255,255,255,.18)', position: 'relative', cursor: 'pointer', transition: 'background .15s', flex: '0 0 38px' });
  sw.append(h('div', { position: 'absolute', top: 2, left: on ? 18 : 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.4)', transition: 'left .15s' }));
  sw.onclick = () => set(key, !S[key]); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(on)); sw.dataset.key = key; return sw;
}
/** Click, then press the new combination (at least one of Ctrl / Alt / Shift plus a key). Esc cancels. */
function accelFrom(e: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean) as string[];
  const k = e.key.length === 1 ? e.key.toUpperCase() : /^F\d{1,2}$/.test(e.key) ? e.key : null;
  return mods.length && k ? [...mods, k].join('+') : null;
}
function shortcutBox(): HTMLElement {
  const cur = state?.windows?.lockShortcut ?? 'Control+Alt+L';
  const b = h('div', { fontSize: 12, padding: '4px 10px', borderRadius: 7, background: 'rgba(255,255,255,.12)', cursor: 'pointer', minWidth: 90, textAlign: 'center' }, cur.replace(/\+/g, ' + '));
  b.dataset.shortcut = cur;
  b.onclick = () => {
    b.textContent = 'Press the keys…'; b.style.background = TINT();
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { removeEventListener('keydown', onKey, true); render(); return; }
      const a = accelFrom(e); if (!a) return;
      removeEventListener('keydown', onKey, true); window.spindle.setShortcut(a);
    };
    addEventListener('keydown', onKey, true);
  }; return b;
}
function toggleRaw(on: boolean, fn: (on: boolean) => void): HTMLElement {
  const sw = h('div', { width: 38, height: 22, borderRadius: 11, background: on ? TINT() : 'rgba(255,255,255,.18)', position: 'relative', cursor: 'pointer', flex: '0 0 38px' });
  sw.append(h('div', { position: 'absolute', top: 2, left: on ? 18 : 2, width: 18, height: 18, borderRadius: '50%', background: '#fff' })); sw.onclick = () => fn(!on); return sw;
}
function slider(it: Item): HTMLElement {
  const key = it.binding!, min = it.min ?? 0, max = it.max ?? 1, v = typeof S[key] === 'number' ? (S[key] as number) : min;
  const box = h('div', { display: 'flex', alignItems: 'center', gap: 10 });
  const inp = document.createElement('input'); inp.type = 'range'; inp.min = String(min); inp.max = String(max); inp.step = 'any'; inp.value = String(v); inp.dataset.key = key;
  inp.style.cssText = `width:220px;accent-color:${TINT()};cursor:pointer`;
  const val = h('div', { fontSize: 11, fontVariantNumeric: 'tabular-nums', color: 'rgba(235,235,245,.6)', width: 40, textAlign: 'right' }, fmt(it.format ?? '%.2f', v));
  inp.oninput = () => { const n = Number(inp.value); S[key] = n; val.textContent = fmt(it.format ?? '%.2f', n); window.spindle.setSetting(key, n); live(); };
  box.append(inp, val); return box;
}
function chips(it: Item): HTMLElement {
  const sel = selIndex(it), box = h('div', { display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' });
  (it.options as string[]).forEach((o, i) => {
    const b = h('button', { all: 'unset', cursor: 'pointer', fontSize: 12, fontWeight: 500, padding: '5px 11px', borderRadius: 99, background: sel === i ? TINT() : 'rgba(255,255,255,.10)', color: sel === i ? '#fff' : 'rgba(255,255,255,.8)', transition: 'background .15s' }, o);
    b.onclick = () => pick(it, i); b.dataset.key = it.binding!; b.dataset.index = String(i); box.append(b);
  }); return box;
}
function tiles(it: Item): HTMLElement {
  const sel = selIndex(it), grid = h('div', { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, padding: 14 });
  (it.options as { title: string; caption: string }[]).forEach((o, i) => {
    const ok = !it.enabledOptions || it.enabledOptions.includes(i);
    const t = h('div', { borderRadius: 11, padding: '10px 10px 9px', background: 'rgba(255,255,255,.06)', boxShadow: sel === i ? `inset 0 0 0 2px ${TINT()}` : 'inset 0 0 0 1px rgba(255,255,255,.08)', cursor: ok ? 'pointer' : 'default', opacity: ok ? 1 : 0.42, minHeight: 58, position: 'relative' });
    t.append(h('div', { fontSize: 12, fontWeight: 600 }, o.title), h('div', { fontSize: 10, color: 'rgba(235,235,245,.6)', marginTop: 2 }, o.caption));
    if (!ok) t.append(h('div', { position: 'absolute', top: 6, right: 6, fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: 99, background: 'rgba(255,255,255,.16)' }, 'SOON'));
    if (ok) { t.onclick = () => pick(it, i); t.dataset.key = it.binding!; t.dataset.index = String(i); }
    grid.append(t);
  }); return grid;
}
const to255 = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
function colour(it: Item): HTMLElement {
  const [r, g, b] = it.bindings!, inp = document.createElement('input'); inp.type = 'color';
  inp.value = `#${to255(S[r] as number)}${to255(S[g] as number)}${to255(S[b] as number)}`; inp.dataset.key = r;
  inp.style.cssText = 'width:44px;height:24px;border:none;background:none;padding:0;cursor:pointer';
  inp.oninput = () => { const n = parseInt(inp.value.slice(1), 16); for (const [k, sh] of [[r, 16], [g, 8], [b, 0]] as [string, number][]) { S[k] = ((n >> sh) & 255) / 255; window.spindle.setSetting(k, S[k] as number); } live(); };
  return inp;
}
function stepper(it: Item): HTMLElement {
  const key = it.binding!, v = S[key] as number, box = h('div', { display: 'flex', alignItems: 'center', gap: 8 });
  const btn = (t: string, d: number) => { const b = h('button', { all: 'unset', cursor: 'pointer', width: 22, height: 22, borderRadius: 6, background: 'rgba(255,255,255,.12)', textAlign: 'center', lineHeight: '22px', fontSize: 14 }, t); b.onclick = () => set(key, Math.min(it.max!, Math.max(it.min!, v + d))); return b; };
  box.append(btn('−', -1), h('div', { fontSize: 13, fontVariantNumeric: 'tabular-nums', minWidth: 18, textAlign: 'center' }, String(v)), btn('+', 1)); return box;
}
function button(it: Item): HTMLElement {
  const b = h('div', { padding: '10px 14px', fontSize: 13, color: TINT(), cursor: 'pointer', ...disabledStyle(it) }, it.label);
  if (!it.implemented) b.append(h('span', { marginLeft: 10, fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 99, background: 'rgba(255,255,255,.14)', color: 'rgba(255,255,255,.8)' }, 'COMING SOON'));
  b.onclick = () => { if (it.action) window.spindle.action(it.action); }; b.dataset.action = it.action ?? ''; return b;
}
function item(it: Item): HTMLElement {
  switch (it.kind) {
    case 'toggle': return rowBase(it.label!, it.caption || undefined, it, toggle(it.binding!));
    case 'slider': return rowBase(it.label!, undefined, it, slider(it));
    case 'chips': return rowBase(it.label!, undefined, it, chips(it));
    case 'shortcut': return rowBase(it.label!, state?.windows && !state.windows.shortcutOk ? 'Already used by another app: pick a different one' : it.caption, it, shortcutBox());
    case 'tiles': return tiles(it);
    case 'rail': { const hidden = (S.railHidden as string[]) ?? []; return rowBase(it.label!, undefined, it, toggleRaw(!hidden.includes(it.railKey!), (on) => set('railHidden', on ? hidden.filter((x) => x !== it.railKey) : [...hidden, it.railKey!]))); }
    case 'colour': return rowBase(it.label!, undefined, it, colour(it));
    case 'stepper': return rowBase(it.label!, undefined, it, stepper(it));
    case 'button': return button(it);
    case 'link': { const r = rowBase(it.label!, it.caption || undefined, it, h('span', { fontSize: 12, color: TINT(), cursor: 'pointer' }, 'Open Settings')); r.onclick = () => window.spindle.openLink(it.url!); r.style.cursor = 'pointer'; return r; }
    default: return rowBase(it.label!, it.caption || undefined, it, it.value ? h('div', { fontSize: 12, color: 'rgba(235,235,245,.6)' }, it.value === '@version' ? __VERSION__ : it.value) : undefined);
  }
}
function card(c: Card): HTMLElement {
  const w = h('div', { paddingBottom: 16 }); const col = h('div', { display: 'flex', flexDirection: 'column', gap: 7 });
  if (c.title) col.append(h('div', { fontSize: 12, fontWeight: 600, color: 'rgba(235,235,245,.6)', paddingLeft: 4 }, c.title));
  const body = h('div', { borderRadius: 13, background: 'rgba(255,255,255,.07)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)', overflow: 'hidden' });
  const items = c.items.filter((i) => visible(i.conditions));
  items.forEach((it, n) => { if (n > 0 && it.kind !== 'tiles') { body.append(h('div', { height: 1, background: 'rgba(255,255,255,.18)', opacity: 0.18, marginLeft: 14 })); } body.append(item(it)); });
  if (items.length) col.append(body);
  if (c.footer) col.append(h('div', { fontSize: 11, color: 'rgba(235,235,245,.6)', padding: '0 4px', lineHeight: 1.35 }, c.footer));
  w.append(col); return w;
}

// ---- Beat Glow preview (the real renderer on a miniature screen) -----------------------------------------
let previewCanvas: HTMLCanvasElement | null = null;
function previewCard(): HTMLElement {
  const w = h('div', { paddingBottom: 16 });
  const frame = h('div', { borderRadius: 13, background: '#15171c', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)', overflow: 'hidden', height: 190 });
  previewCanvas = document.createElement('canvas'); previewCanvas.width = 560; previewCanvas.height = 190; previewCanvas.style.cssText = 'width:100%;height:100%;display:block'; frame.append(previewCanvas);
  w.append(h('div', { fontSize: 12, fontWeight: 600, color: 'rgba(235,235,245,.6)', paddingLeft: 4, paddingBottom: 7 }, 'Preview'), frame,
    h('div', { fontSize: 11, color: 'rgba(235,235,245,.6)', padding: '7px 4px 0' }, 'The real glow on a miniature screen. Style, colour, thickness and motion change it as you move them.')); return w;
}
const glowLayer = document.createElement('canvas'); glowLayer.width = 560; glowLayer.height = 190;
function live(): void {
  if (!previewCanvas || !state) return;
  const g = previewCanvas.getContext('2d')!; const t = Date.now() / 1000, st = S as unknown as GlowSettings;
  const album = state.track?.artworkURL ? state.tint : { r: 1, g: 0.4, b: 0.3 };
  drawGlow(glowLayer.getContext('2d')!, 560, 190, st, beatLevel(st, t, 0, 9), t, album);   // the real renderer, at the miniature's own size
  g.fillStyle = '#15171c'; g.fillRect(0, 0, 560, 190); g.drawImage(glowLayer, 0, 0);
}

// ---- chrome ------------------------------------------------------------------------------------------------
const win = h('div', { position: 'absolute', inset: 0, borderRadius: 20, overflow: 'hidden', background: 'rgba(30,30,34,.92)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.14)', color: '#fff', transform: 'scale(.97)', opacity: 0, transition: 'transform .45s cubic-bezier(.2,.9,.3,1), opacity .3s' });
const bg = h('div', { position: 'absolute', inset: 0, transition: 'background .9s ease' }); const drag = h('div', { position: 'absolute', left: 0, right: 0, top: 0, height: 40, zIndex: 5 }); (drag.style as unknown as Record<string, string>).webkitAppRegion = 'drag';
const dots = h('div', { position: 'absolute', left: 14, top: 12, display: 'flex', gap: 8, zIndex: 6 });
const dot = (c: string, on: boolean, fn?: () => void) => { const d = h('div', { width: 12, height: 12, borderRadius: '50%', background: on ? c : 'rgba(255,255,255,.2)', cursor: on ? 'pointer' : 'default' }); if (fn) d.onclick = fn; return d; };
dots.append(dot('#ff5f57', true, () => window.spindle.windowAction('close')), dot('#febc2e', true, () => window.spindle.windowAction('minimize')), dot('#28c840', false));
const side = h('div', { position: 'absolute', left: 0, top: 0, bottom: 0, width: 240, display: 'flex', flexDirection: 'column' }); const detail = h('div', { position: 'absolute', left: 240, top: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column' });
win.append(bg, side, detail, drag, dots); root.append(win);

function sidebar(): void {
  side.replaceChildren();
  const box = h('div', { display: 'flex', alignItems: 'center', gap: 6, margin: '46px 14px 12px', padding: '7px 10px', borderRadius: 9, background: 'rgba(255,255,255,.09)' });
  const inp = document.createElement('input'); inp.placeholder = 'Search'; inp.value = query; inp.style.cssText = 'all:unset;font-size:13px;flex:1;min-width:0'; inp.id = 'q';
  inp.oninput = () => { query = inp.value; sidebar(); (document.getElementById('q') as HTMLInputElement).focus(); (document.getElementById('q') as HTMLInputElement).setSelectionRange(query.length, query.length); };
  box.append(inp); side.append(box);
  const match = (p: typeof L.panes[0]) => !query.trim() || p.title.toLowerCase().includes(query.trim().toLowerCase()) || p.keywords.includes(query.trim().toLowerCase());
  const status = (id: string) => ({ island: 'islandOn', lockScreen: 'lockLyricsOn', desktop: 'widgetOn', sound: 'eqOn', beatGlow: 'glowOn', keys: 'keySoundsOn' } as Record<string, string>)[id];
  const rowEl = (p: typeof L.panes[0]) => {
    const r = h('div', { display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 9, cursor: 'pointer', fontSize: 13, fontWeight: 500, background: pane === p.id ? 'rgba(255,255,255,.16)' : 'transparent', color: pane === p.id ? '#fff' : 'rgba(255,255,255,.78)' });
    const ic = h('div', { width: 20, display: 'flex', justifyContent: 'center' }); ic.append(svgIcon(p.icon, 15)); r.append(ic, h('span', {}, p.title));
    if (p.id === 'faceUnlock') r.append(h('span', { fontSize: 8, fontWeight: 700, padding: '2px 4px', borderRadius: 99, background: 'rgba(255,255,255,.16)' }, 'BETA'));
    r.append(h('div', { flex: 1 })); const st = status(p.id); if (st) r.append(h('span', { fontSize: 11, color: 'rgba(235,235,245,.6)' }, S[st] ? 'On' : 'Off'));
    r.onclick = () => { pane = p.id; window.spindle.setPane(p.id); render(); }; r.dataset.pane = p.id; return r;
  };
  const sec = (name: string) => L.panes.filter((p) => p.section === name && match(p));
  const scroll = h('div', { flex: 1, overflowY: 'auto', padding: '0 10px' }); sec('top').forEach((p) => scroll.append(rowEl(p)));
  const feat = sec('features'); if (feat.length) { scroll.append(h('div', { fontSize: 10, fontWeight: 600, color: 'rgba(235,235,245,.6)', padding: '14px 0 4px 12px' }, 'FEATURES')); feat.forEach((p) => scroll.append(rowEl(p))); }
  const bottom = h('div', { padding: '0 10px 14px' }); sec('bottom').forEach((p) => bottom.append(rowEl(p))); side.append(scroll, bottom);
}
function render(): void {
  if (!state) return;
  S = state.settings as unknown as S; const accent = state.accent ?? '#0a84ff';
  const base = state.track?.artworkURL ? state.tint : hex(accent); tint = base;
  shownTint = base;
  const p = L.panes.find((x) => x.id === pane) ?? L.panes[0]; const idx = L.panes.findIndex((x) => x.id === pane);
  bg.style.background = [`linear-gradient(135deg, ${tintA(0.46)}, ${tintA(0.14)}, transparent)`, `radial-gradient(460px circle at 88% ${10 + idx * 7}%, ${tintA(0.34)}, transparent)`, `radial-gradient(380px circle at 10% ${95 - idx * 4}%, ${tintA(0.22)}, transparent)`, 'rgba(0,0,0,.28)'].join(',');
  sidebar(); previewCanvas = null;
  const head = h('div', { display: 'flex', alignItems: 'center', gap: 10, padding: '40px 28px 14px' }); head.append(svgIcon(p.icon, 18), h('div', { fontSize: 20, fontWeight: 700 }, p.title));
  const body = h('div', { flex: 1, overflowY: 'auto', padding: '0 28px 24px' }); body.id = 'body';
  const keep = (document.getElementById('body') as HTMLElement | null)?.scrollTop ?? 0;
  for (const c of L.layout[pane]) { if (!visible(c.conditions)) continue; if (c.title === 'Preview' && c.items.length === 0) { if (pane === 'beatGlow') body.append(previewCard()); continue; } body.append(card(c)); }
  detail.replaceChildren(head, body); body.scrollTop = keep; live();
}
const hex = (s: string) => { const n = parseInt(s.replace('#', '').slice(0, 6), 16); return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }; };
window.spindle.onState((s) => { const first = !state; state = s; if (first) { pane = s.pane ?? pane; win.style.transform = 'none'; win.style.opacity = '1'; } if (!dragging()) render(); });
const dragging = () => !!document.querySelector('input[type=range]:active, input[type=color]:focus');
setInterval(live, 100);
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.spindle.windowAction('close'); });
