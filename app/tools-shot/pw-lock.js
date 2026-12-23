// Headless render of the lock page in plain Chromium (Playwright), without Electron.
// usage: node pw-lock.js '<json steps>'   steps: [{name, settings:{}, pos, playing, level, wait, w, h, live}]
const { chromium } = require('/opt/npm-global/lib/node_modules/playwright');
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const S = Object.fromEntries(JSON.parse(fs.readFileSync(path.resolve(root, '../shared/settings.schema.json'))).settings.map((s) => [s.name, s.default]));
const cover = 'data:image/png;base64,' + fs.readFileSync(process.env.COVER || path.join(__dirname, 'fixtures/test-cover.png')).toString('base64');
const texts = ['Driving through the quiet town', 'Lights are low and the road is wide', 'Nothing left to say tonight', 'We keep the radio on', 'Hold the line hold the line', 'Dawn is coming up behind us', 'And the song goes on and on', 'Counting stars on the dashboard', 'Wherever the highway leads', 'Bring me home before the sun'];
const lines = texts.map((s, i) => ({ t: i * 4, s }));
(async () => {
  const steps = JSON.parse(process.argv[2]); const out = process.env.OUT || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
  for (const st of steps) {
    const W = st.w || 1600, H = st.h || 900;
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text()); }); page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.addInitScript(() => { window.__cb = null; window.spindle = new Proxy({ onState(cb) { window.__cb = cb; }, onGlowState() {}, onPointer() {}, command() {}, setLockStage() {}, closeLock() {} }, { get: (t, k) => (k in t ? t[k] : () => {}) }); });
    await page.goto('file://' + path.join(root, 'renderer/lock.html'));
    const mk = (pos) => ({ settings: { ...S, lockStage: 2, lyricStyle: 0, glowOn: false, ...st.settings }, track: { title: 'Midnight Drive', artist: 'The Test Band', artworkURL: cover, position: pos, duration: 215, isPlaying: !!st.playing, polledAt: Date.now(), source: 'Spotify' }, lyrics: lines, tint: st.tint || { r: 1, g: 0.45, b: 0.5 }, audioLevel: st.level ?? 0, audioAgeMs: st.live ? 0 : 1e9, bands: [st.level ?? 0, 0, 0, 0, 0, 0, 0, 0] });
    const send = (pos) => page.evaluate((s) => window.__cb(s), mk(pos));
    // a timeline of positions: [[pos, waitMs, shotName?], ...] or a single pos
    const tl = st.timeline || [[st.pos ?? 13.3, st.wait ?? 2500, st.name]];
    for (const [pos, wait, name] of tl) { await send(pos); await page.waitForTimeout(wait); if (name) { if (st.js) console.log("js:", JSON.stringify(await page.evaluate(st.js))); await page.screenshot({ path: path.join(out, name + '.png') }); console.log('shot', name); } }
    await page.close();
  }
  await browser.close();
})();
