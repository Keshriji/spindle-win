# Spindle for Windows (work in progress)

A port of the macOS Spindle app. See `PORTING_STATUS.md` for exactly what exists, and `docs/ARCHITECTURE.md` for the decisions.

## Develop
```
cd app
npm install                 # Node 22+; set ELECTRON_SKIP_BINARY_DOWNLOAD=1 if you only want types
npm run typecheck
npm test                    # 84 tests, no Windows or Electron needed
```
Regenerate the schema and docs after the Swift source changes:
```
MAC_SOURCES="/path/to/mac/Sources" npm run gen:settings
python3 tools/gen_docs.py "/path/to/mac/Sources"
```
On Windows: `npm run dist` builds `release/Spindle-Setup-x.y.z.exe` (NSIS) and `latest.yml`. The packaged app has **not been run on Windows yet**. Headless checks: `xvfb-run electron tools-shot/settings-e2e.js`, `audio-e2e.js`, `python3 tools-shot/e2e-app.py` (Linux).

## Minimum Windows version
Target Windows 10 1809 or later (needed by the media-session API) and Windows 11 for Mica/Acrylic backdrops. Not yet verified on either.
