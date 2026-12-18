import fs from 'node:fs';
import path from 'node:path';
import type { Persistence } from '../core/settings';

/** Atomic file persistence: write a temp file then rename, so a crash mid-write can never corrupt the user's settings. */
export function fileStore(file: string): Persistence & { file: string } {
  return {
    file,
    read() { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } },
    write(text) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, text); fs.renameSync(tmp, file);
    },
  };
}
