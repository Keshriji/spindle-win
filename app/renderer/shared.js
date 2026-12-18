"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Disc = exports.ICON = exports.rgbCss = exports.css = exports.FONT = void 0;
exports.h = h;
exports.icon = icon;
exports.FONT = `"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif`; // SF is not licensed for Windows
const css = (el, s) => {
    for (const [k, v] of Object.entries(s))
        el.style[k] = typeof v === 'number' && !/opacity|zIndex|fontWeight|flex|lineHeight/.test(k) ? `${v}px` : String(v);
    return el;
};
exports.css = css;
function h(tag, s = {}, text) {
    const e = document.createElement(tag);
    (0, exports.css)(e, s);
    if (text !== undefined)
        e.textContent = text;
    return e;
}
const rgbCss = (c, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
exports.rgbCss = rgbCss;
/** Original transport glyphs (filled shapes), 24x24 viewBox. */
exports.ICON = {
    play: 'M7 4.5v15l12-7.5z',
    pause: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z',
    next: 'M5 5v14l9-7zM15.5 5h3v14h-3z',
    prev: 'M19 5v14l-9-7zM5.5 5h3v14h-3z',
    heart: 'M12 20.5C5 15 3 11.6 3 8.7A4.6 4.6 0 0 1 7.7 4c1.9 0 3.5 1 4.3 2.6C12.8 5 14.4 4 16.3 4A4.6 4.6 0 0 1 21 8.7c0 2.9-2 6.3-9 11.8z',
};
function icon(path, size, color = '#fff') {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', String(size));
    s.setAttribute('height', String(size));
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', path);
    p.setAttribute('fill', color);
    s.append(p);
    return s;
}
/** SpinningRecord (LockScreen.swift): near-black disc, 26 grooves, an angular sheen, the cover in the middle, a centre hole. Turns 100 deg/s while playing. */
class Disc {
    size;
    el;
    disc;
    art;
    base = 0;
    anchor = performance.now();
    playing = false;
    constructor(size) {
        this.size = size;
        this.el = h('div', { position: 'absolute', borderRadius: '50%', overflow: 'hidden' });
        this.disc = h('div', { position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgb(14,13,13)' });
        const grooves = Array.from({ length: 26 }, (_, i) => `radial-gradient(circle at 50% 50%, transparent calc(${(0.32 + i * 0.026) * 50}% - 0.5px), rgba(255,255,255,0.035) calc(${(0.32 + i * 0.026) * 50}% - 0.5px), rgba(255,255,255,0.035) ${(0.32 + i * 0.026) * 50}%, transparent ${(0.32 + i * 0.026) * 50}%)`);
        this.disc.style.background = `conic-gradient(rgba(255,255,255,.10), transparent 25%, rgba(255,255,255,.05) 50%, transparent 75%, rgba(255,255,255,.10)), ${grooves.join(',')}, rgb(14,13,13)`;
        this.art = h('div', { position: 'absolute', left: '33%', top: '33%', width: '34%', height: '34%', borderRadius: '50%', backgroundSize: 'cover', backgroundPosition: 'center', background: 'rgb(64,64,64)' });
        const hole = h('div', { position: 'absolute', left: '47.75%', top: '47.75%', width: '4.5%', height: '4.5%', borderRadius: '50%', background: '#000' });
        const rim = h('div', { position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: 'inset 0 0 0 0.8px rgba(255,255,255,.08)' });
        this.disc.append(this.art, hole, rim);
        this.el.append(this.disc);
        this.resize(size);
    }
    resize(size) { this.size = size; (0, exports.css)(this.el, { width: size, height: size }); }
    setArt(url) { this.art.style.background = url ? `center / cover url("${url.replace(/"/g, '%22')}")` : 'rgb(64,64,64)'; }
    setPlaying(p) {
        if (p === this.playing)
            return;
        if (p)
            this.anchor = performance.now();
        else
            this.base = (this.base + ((performance.now() - this.anchor) / 1000) * 100) % 360;
        this.playing = p;
    }
    tick(now = performance.now()) {
        const a = this.playing ? (this.base + ((now - this.anchor) / 1000) * 100) % 360 : this.base;
        this.disc.style.transform = `rotate(${a}deg)`;
    }
}
exports.Disc = Disc;
