"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const beatglow_1 = require("./beatglow");
require("./shared"); // declares window.spindle
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let state = null;
let stateAt = performance.now();
const fit = () => { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; };
addEventListener('resize', fit);
fit();
window.spindle.onGlowState((s) => { state = s; stateAt = performance.now(); });
// 30 fps like the macOS TimelineView: a full-screen stroke does not need the display's refresh rate.
let last = 0;
let hiddenSince = null;
function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 1000 / 30 - 1)
        return;
    last = now;
    const s = state;
    if (!s)
        return;
    const visible = !s.locked && (s.glowOnlyWhilePlaying ? s.playing : true);
    canvas.style.opacity = visible ? '1' : '0'; // CSS ease-out fade, like .animation(.easeOut(duration: 0.4))
    if (visible)
        hiddenSince = null;
    else
        hiddenSince ??= now;
    if (hiddenSince !== null && now - hiddenSince > 500) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
    } // faded out: stop drawing
    const t = Date.now() / 1000;
    const age = (s.audioAgeMs + (now - stateAt)) / 1000;
    ctx.save();
    ctx.scale(devicePixelRatio, devicePixelRatio);
    (0, beatglow_1.drawGlow)(ctx, innerWidth, innerHeight, s.settings, (0, beatglow_1.beatLevel)(s.settings, t, s.audioLevel, age), t, s.tint);
    ctx.restore();
}
requestAnimationFrame(frame);
