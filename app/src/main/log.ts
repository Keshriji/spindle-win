import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

/** A small rolling log (%APPDATA%\Spindle\logs\spindle.log, 512 kB, one backup) plus crash capture. */
const MAX = 512 * 1024;
let file = '';
export function initLog(): (m: string) => void {
  const dir = path.join(app.getPath('userData'), 'logs'); fs.mkdirSync(dir, { recursive: true }); file = path.join(dir, 'spindle.log');
  const write = (m: string) => {
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX) fs.renameSync(file, file + '.1');
      fs.appendFileSync(file, `${new Date().toISOString()} ${m}\n`);
    } catch { /* logging must never crash the app */ }
  };
  process.on('uncaughtException', (e) => write(`uncaughtException: ${e.stack ?? e}`));
  process.on('unhandledRejection', (e) => write(`unhandledRejection: ${(e as Error)?.stack ?? e}`));
  app.on('render-process-gone', (_e, _w, d) => write(`renderer gone: ${d.reason}`));
  app.on('child-process-gone', (_e, d) => write(`child process gone: ${d.type} ${d.reason}`));
  write(`Spindle ${app.getVersion()} started on ${process.platform} ${process.getSystemVersion?.() ?? ''}`);
  return write;
}
