import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { windowFrame, hitBox, contains } from '../core/geometry';

/**
 * The Windows IslandPanel: a fixed-size, transparent, frameless, always-on-top window pinned top-centre of the primary
 * display. Like the macOS panel it ignores the mouse except while the pointer is on the island itself (polled every
 * 100 ms; macOS used 200 ms), so the large transparent area never blocks the taskbar-less top of other windows.
 * STATUS: written against the Electron API and type-checked; not yet run on Windows.
 */
export class IslandWindow {
  readonly win: BrowserWindow;
  private hit = { width: 200, height: 40 };
  private inside = false;
  private timer: NodeJS.Timeout;

  constructor() {
    const d = screen.getPrimaryDisplay().bounds;
    const f = windowFrame(d);
    this.win = new BrowserWindow({
      ...f, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      skipTaskbar: true, focusable: true, show: false, alwaysOnTop: true, backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    this.win.setAlwaysOnTop(true, 'screen-saver');          // above full-screen apps, like .statusBar + fullScreenAuxiliary
    this.win.setVisibleOnAllWorkspaces(true);
    this.win.setIgnoreMouseEvents(true, { forward: true });
    this.win.show();
    this.win.loadFile(path.join(__dirname, '../../renderer/island.html'))
      .then(() => this.win.showInactive())
      .catch((e) => { console.error('island load failed', e); this.win.show(); });
    this.timer = setInterval(() => this.track(), 100);
    screen.on('display-metrics-changed', () => this.reposition());
    screen.on('display-added', () => this.reposition());
    screen.on('display-removed', () => this.reposition());
  }

  /** The island reports its current size so only that area takes the pointer (IslandPanel.fit). */
  fit(width: number, height: number): void { this.hit = { width, height }; this.track(); }

  reposition(): void { this.win.setBounds(windowFrame(screen.getPrimaryDisplay().bounds)); }

  private track(): void {
    if (this.win.isDestroyed()) return;
    const d = screen.getPrimaryDisplay().bounds;
    const inside = contains(hitBox(d, this.hit), screen.getCursorScreenPoint());
    if (inside !== this.inside) {
      this.inside = inside;
      this.win.setIgnoreMouseEvents(!inside, { forward: true });
      this.win.webContents.send('spindle:pointer', inside);   // a click-through window cannot report hovering by itself
    }
  }

  destroy(): void { clearInterval(this.timer); if (!this.win.isDestroyed()) this.win.destroy(); }
}
