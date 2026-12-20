import { BrowserWindow, desktopCapturer, ipcMain, session } from 'electron';
import path from 'node:path';

export interface AudioFrame { bands: number[]; level: number; at: number; attention: boolean }

/** Hears what the PC plays (WASAPI loopback through Chromium) and keeps the latest analysed frame. */
export class AudioCapture {
  latest: AudioFrame = { bands: new Array(8).fill(0), level: 0, at: 0, attention: false };
  status = 'starting';
  private win: BrowserWindow;
  constructor() {
    const ses = session.fromPartition('spindle-audio');
    ses.setDisplayMediaRequestHandler((_req, cb) => {
      desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0], audio: 'loopback' })).catch(() => cb({}));
    });
    this.win = new BrowserWindow({ show: false, webPreferences: { session: ses, preload: path.join(__dirname, '../preload/audioPreload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    ipcMain.on('spindle:audio', (e, bands: unknown, level: unknown, attention: unknown) => {
      if (e.sender.id !== this.win.webContents.id || !Array.isArray(bands) || bands.length !== 8 || !bands.every((b) => typeof b === 'number' && b >= 0 && b <= 1) || typeof level !== 'number') return;
      this.latest = { bands: bands as number[], level: Math.min(1, Math.max(0, level)), at: Date.now(), attention: attention === true };
    });
    ipcMain.on('spindle:audioStatus', (e, s: unknown) => { if (e.sender.id === this.win.webContents.id && typeof s === 'string') this.status = s.slice(0, 120); });
    void this.win.loadFile(path.join(__dirname, '../../renderer/audio.html'));
  }
  get ageMs(): number { return this.latest.at ? Date.now() - this.latest.at : 1e9; }
  configure(sensitivity: number, hasMusic: boolean): void { if (!this.win.isDestroyed()) this.win.webContents.send('spindle:audioConfig', { sensitivity, hasMusic }); }
}
