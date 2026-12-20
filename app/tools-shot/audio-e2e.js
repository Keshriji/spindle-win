const { app, BrowserWindow, ipcMain } = require('electron'); const path = require('path');
app.disableHardwareAcceleration(); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(async () => {
  const frames = [];
  const w = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, '../dist/preload/audioPreload.js'), contextIsolation: true, sandbox: false } });
  ipcMain.on('spindle:audio', (e, bands, level) => frames.push({ bands, level }));
  ipcMain.on('spindleAudioStatus', () => {});
  await w.loadFile(path.join(__dirname, '../renderer/audio.html'), { search: 'manual' });
  await w.webContents.executeJavaScript(`(async () => {
    const ctx = new AudioContext({ sampleRate: 48000 }); await ctx.resume();
    const osc = ctx.createOscillator(); osc.frequency.value = 70; const g = ctx.createGain(); g.gain.value = 0; osc.connect(g); osc.start();
    for (let i = 0; i < 8; i++) { const t = ctx.currentTime + 0.3 + i * 0.5; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.8, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); }
    window.__attach(ctx, g); return ctx.state + ' ' + ctx.sampleRate;
  })()`).then((r) => console.log('ctx', r));
  await new Promise((r) => setTimeout(r, 4800));
  const beats = frames.filter((f, i) => f.level === 1 && (i === 0 || frames[i - 1].level !== 1)).length;
  const peakBass = Math.max(0, ...frames.map((f) => f.bands[0]));
  const peakHigh = Math.max(0, ...frames.map((f) => f.bands[7]));
  console.log('frames', frames.length, 'beats', beats, 'bass peak', peakBass.toFixed(2), 'treble peak', peakHigh.toFixed(2));
  console.log(frames.length > 20 && beats >= 4 && peakBass > 0.3 && peakHigh < 0.1 ? 'PASS audio pipeline: kicks become beats, energy lands in the bass band' : 'FAIL');
  app.exit(0);
});
