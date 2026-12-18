const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const src = path.join(root, 'app', 'dist', 'renderer');
const dst = path.join(root, 'app', 'renderer');
if (fs.existsSync(src)) {
  for (const f of fs.readdirSync(src)) {
    if (f.endsWith('.js') || f.endsWith('.js.map')) {
      fs.copyFileSync(path.join(src, f), path.join(dst, f));
    }
  }
}
console.log('copied renderer assets');
