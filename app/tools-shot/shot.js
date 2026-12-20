// node_modules/.bin/electron tools-shot/shot.js  (under xvfb): renders each query string of preview.html to a PNG.
const { app, BrowserWindow } = require('electron'); const path = require('path'); const fs = require('fs');
app.disableHardwareAcceleration();
const jobs = JSON.parse(process.env.JOBS); const outDir = process.env.OUT;
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 960, height: 540, show: true, useContentSize: true });
  for (const [name, qs] of Object.entries(jobs)) {
    await w.loadFile(path.join(__dirname, 'preview.html'), { search: qs });
    await new Promise(r => setTimeout(r, 400));
    fs.writeFileSync(path.join(outDir, name + '.png'), (await w.webContents.capturePage()).toPNG());
  }
  app.quit();
});
