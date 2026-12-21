import { contextBridge, ipcRenderer } from 'electron';
/** The only surface the renderer gets: no Node, no filesystem. Commands are whitelisted again in the main process. */
contextBridge.exposeInMainWorld('spindle', {
  onState: (cb: (s: unknown) => void) => ipcRenderer.on('spindle:state', (_e, v) => cb(v)),
  onGlowState: (cb: (s: unknown) => void) => ipcRenderer.on('spindle:glow', (_e, v) => cb(v)),
  onPointer: (cb: (inside: boolean) => void) => ipcRenderer.on('spindle:pointer', (_e, v: boolean) => cb(v)),
  fit: (w: number, h: number) => ipcRenderer.send('spindle:fit', w, h),
  command: (c: string) => ipcRenderer.send('spindle:command', c),
  setLockStage: (n: number) => ipcRenderer.send('spindle:lockStage', n),
  closeLock: () => ipcRenderer.send('spindle:closeLock'),
  cover: (url: string) => ipcRenderer.invoke('spindle:cover', url) as Promise<string | null>,
  setSetting: (k: string, v: unknown) => ipcRenderer.send('spindle:set', k, v),
  action: (id: string) => ipcRenderer.send('spindle:action', id),
  openLink: (url: string) => ipcRenderer.send('spindle:link', url),
  setPane: (id: string) => ipcRenderer.send('spindle:pane', id),
  setShortcut: (a: string) => ipcRenderer.send('spindle:shortcut', a),
  windowAction: (a: string) => ipcRenderer.send('spindle:window', a),
});
