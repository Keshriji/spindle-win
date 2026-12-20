// xvfb electron tools-shot/ui.js : renders renderer/<page>.html with mock state and screenshots steps.
// env: PAGE, W, H, BG, STEPS=[{name, state?, pointer?, wait?, js?}]  OUT=dir
const { app, BrowserWindow } = require('electron'); const path = require('path'); const fs = require('fs');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const [W, H] = [Number(process.env.W), Number(process.env.H)];
  const w = new BrowserWindow({ width: W, height: H, show: true, useContentSize: true, ...(process.env.TRANSPARENT ? { frame: false, transparent: true, backgroundColor: '#00000000' } : {}), webPreferences: { preload: path.join(__dirname, 'preload-test.js'), contextIsolation: true } });
  await w.loadFile(path.join(__dirname, '../renderer/' + process.env.PAGE + '.html'));
  w.webContents.on('console-message', (e, l, msg) => console.log('PAGE:', msg));
  if (process.env.BG) await w.webContents.executeJavaScript(`document.body.style.background=${JSON.stringify(process.env.BG)}`);
  for (const s of JSON.parse(process.env.STEPS)) {
    if (s.state) w.webContents.send('spindle:state', s.state);
    if (s.pointer !== undefined) w.webContents.send('spindle:pointer', s.pointer);
    if (s.js) await w.webContents.executeJavaScript(s.js);
    await new Promise(r => setTimeout(r, s.wait ?? 1200));
    fs.writeFileSync(path.join(process.env.OUT, s.name + '.png'), (await w.webContents.capturePage()).toPNG());
  }
  app.quit();
});
