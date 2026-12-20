import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('spindleAudio', {
  frame: (bands: number[], level: number, attention: boolean) => ipcRenderer.send('spindle:audio', bands, level, attention),
  status: (s: string) => ipcRenderer.send('spindle:audioStatus', s),
  onConfig: (cb: (c: unknown) => void) => ipcRenderer.on('spindle:audioConfig', (_e, v) => cb(v)),
});
