const { app, BrowserWindow } = require('electron'); const http = require('http'); const fs = require('fs'); const path = require('path');
app.disableHardwareAcceleration();
const { loadArtwork } = require('./artwork.cjs');
app.whenReady().then(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'image/png' }); r.end(fs.readFileSync('/tmp/shots/cover.png')); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
  const art = await loadArtwork(`http://127.0.0.1:${srv.address().port}/c.png`);
  console.log('tint', JSON.stringify(art.tint), 'mean', JSON.stringify(art.mean));
  const w = new BrowserWindow({ width: 960, height: 540, show: true, useContentSize: true, webPreferences: { preload: path.join(__dirname, 'preload-test.js'), contextIsolation: true } });
  await w.loadFile(path.join(__dirname, '../renderer/glow.html'));
  const base = { glowStyle: 0, glowColorMode: 0, glowR: 1, glowG: .4, glowB: .3, glowIntensity: 1, glowThickness: 6, glowBlur: 12, glowBPM: 100, glowMotion: 1 };
  w.webContents.executeJavaScript('document.body.style.background="#15171c"');
  const out = {};
  for (const style of [0, 1]) {
    w.webContents.send('spindle:glow', { settings: { ...base, glowStyle: style }, playing: true, locked: false, glowOnlyWhilePlaying: true, tint: art.tint, audioLevel: 0, audioAgeMs: 1e9 });
    await new Promise(r => setTimeout(r, 900));
    fs.writeFileSync(`/tmp/shots/e2e_${style}.png`, (await w.webContents.capturePage()).toPNG());
  }
  w.webContents.send('spindle:glow', { settings: base, playing: false, locked: false, glowOnlyWhilePlaying: true, tint: art.tint, audioLevel: 0, audioAgeMs: 1e9 });
  await new Promise(r => setTimeout(r, 1200));
  fs.writeFileSync('/tmp/shots/e2e_paused.png', (await w.webContents.capturePage()).toPNG());
  srv.close(); app.quit();
});
