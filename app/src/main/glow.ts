import { BrowserWindow, screen } from 'electron';
import path from 'node:path';

/** GlowPanel: a full-screen, transparent, click-through window above everything that draws Beat Glow. */
export class GlowWindow {
  readonly win: BrowserWindow;
  constructor() {
    const b = screen.getPrimaryDisplay().bounds;
    this.win = new BrowserWindow({
      ...b, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, skipTaskbar: true, focusable: false,
      show: false, alwaysOnTop: true, backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    this.win.setAlwaysOnTop(true, 'screen-saver', 1);     // one above the island, like screenSaver + 1 on macOS
    this.win.setIgnoreMouseEvents(true);
    this.win.loadFile(path.join(__dirname, '../../renderer/glow.html'));
    const fit = () => this.win.setBounds(screen.getPrimaryDisplay().bounds);
    screen.on('display-metrics-changed', fit); screen.on('display-added', fit); screen.on('display-removed', fit);
  }
  setVisible(on: boolean): void { if (on) this.win.showInactive(); else this.win.hide(); }
  send(channel: string, payload: unknown): void { if (!this.win.isDestroyed()) this.win.webContents.send(channel, payload); }
}
