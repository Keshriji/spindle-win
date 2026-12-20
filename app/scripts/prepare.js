// Copies the browser extension next to the app so it ships in the installer (cross-platform: works on a Windows dev machine too).
const fs = require('fs'), path = require('path');
const from = path.join(__dirname, '..', '..', 'extension'), to = path.join(__dirname, '..', 'extension');
fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(from, to, { recursive: true });
console.log('extension copied');
