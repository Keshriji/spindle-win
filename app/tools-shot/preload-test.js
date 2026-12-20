const { contextBridge, ipcRenderer } = require('electron');
const on = (ch) => (cb) => ipcRenderer.on(ch, (_e, v) => cb(v));
const send = (ch) => (...a) => ipcRenderer.send(ch, ...a);
contextBridge.exposeInMainWorld('spindle', {
  onState: on('spindle:state'), onGlowState: on('spindle:glow'), onPointer: on('spindle:pointer'),
  fit: () => {}, command: send('cmd'), setLockStage: () => {}, closeLock: () => {},
  setSetting: send('set'), action: send('action'), openLink: () => {}, setPane: () => {}, windowAction: () => {},
});
