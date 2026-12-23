# HANDOFF: continue the Spindle macOS to Windows port

Paste the **Prompt** below into a new Claude chat and attach the files listed under **Attach**. Everything else is in this repo.

## Attach (3 files)
1. `spindle-windows.zip`: the Windows project (source, docs, tests, screenshots, this file).
2. `sindle-main_5.zip`: the ORIGINAL macOS repo. The canonical source is `sindle-main 4/Sources` (+ `sindle-main 4/Resources`, `Extension`). The other nested copies are older. Needed again for extraction tools and for reading Swift before each port.
3. The original brief (the "PORT SPINDLE macOS TO WINDOWS" document, `.txt/.md`), if you still have it.
Optional, only for testing on a PC: `Spindle-0.1.0-win-x64.7z` or `.zip` (unsigned packaged app, never run on Windows). Not needed to continue development; it can be rebuilt.

## Prompt
```
You are continuing a project from a previous chat. I am porting my macOS app Spindle (SwiftUI/AppKit/Metal: a notch music island, synced lyrics visualisers, Beat Glow, lock-screen lyrics, settings) to Windows.

Attached: spindle-windows.zip (the Windows port so far), sindle-main_5.zip (the original macOS source, the single source of truth: use "sindle-main 4/Sources"), and my original brief.

FIRST: unzip both, read HANDOFF.md, PORTING_STATUS.md and docs/ARCHITECTURE.md in spindle-windows, then run the setup commands in HANDOFF.md and `npm test` to confirm the 186 tests pass. Do not rewrite anything that already works.

My requirements (unchanged): the Windows app must look, feel and behave like the macOS one. macOS is the source of truth. Port algorithms and constants 1:1 from the Swift (re-read the Swift file before porting each piece, never from memory). Do not invent controls or colours; no dummy settings; never claim parity without testing; be honest about what is unverified (nothing has ever run on Windows). The notch must sit at the top-centre of the screen under the camera (not a floating pill). Lock-screen mode is a full-screen mode toggled by a global shortcut (Ctrl+Alt+L).

Then continue from "Next steps" in HANDOFF.md, in this order unless I say otherwise: (1) the remaining 12 lyric styles, starting with Aura, Mist, Lens stage, Chrome; (2) the island dashboard + pages and pop-ups, plus the demo equaliser bars; (3) desktop widget / desktop lyrics; (4) wallpapers; (5) key sounds, headphones, edge bars (native); (6) licensing (needs my server to accept platform "windows"); (7) Face Unlock / Calendar decisions. After each piece: unit tests for the pure maths, a headless render/screenshot you actually look at, update PORTING_STATUS.md, regenerate the settings layout (tools/gen_layout.py) so the Settings window reflects what is now implemented, and rebuild the zip. Ask me before big product decisions (Windows Hello for Face Unlock, calendar source, licence server).
```

## State at handoff (2026-12-21)
- Stack: Electron 33 + TypeScript + Canvas2D/WebGL2; native helper = PowerShell script for the Windows media session. 186 unit tests pass; typecheck clean for core/renderer (main/preload not re-checked last session: no Electron types offline).
- Built: settings model (119 settings, macOS import/export, unknown fields kept); lyrics client; browser-extension bridge (extension reused unchanged); beat analysis + system-audio capture (Chromium loopback); artwork colours; Beat Glow (4 styles); notch island (closed wings + open compact card); lock screen mode (3 looks, Ctrl+Alt+L, shortcut recorder in Settings); Settings window (12 panes, 135 controls generated from SettingsUI.swift, 49 effective, the rest shown "Coming soon"); lyric styles 0-7, 13, 14 (Constellation default full-screen with its Smoky backdrop, Big Words, Focus, Terminal, Aura, Mist (WebGL2 fog shader), Lens stage, Web, Tideline, Polaris) their Classic backdrops, and the Fluid background (the default); media session helper; tray; login item; logging; updater; packaging (win-unpacked zip/7z; NSIS via CI workflow).
- NOT built: lyric styles 8-12 and 15 (8 Chrome, 9 Orbit, 10 Kinetic, 11 Spiral, 12 single-word Kinetic, 15 Globe: fall back to scrolling lines, tiles show "SOON"); island dashboard/pages/pop-ups/glass; demo equaliser bars (the Equalizer footer promises them); desktop widget; desktop lyrics; wallpapers + library + live wallpaper; key sounds; headphones; edge bars; Face Unlock; calendar; licensing/trial; clipboard/notes/timers; Settings tile previews; code signing; NSIS installer build here.
- NEVER RUN ON WINDOWS: WASAPI loopback path, `native/media.ps1`, tray, login item, hover polling (`screen.getCursorScreenPoint`), DWM transparency, packaged exe, updater.
- Open calibration/decisions: Hann window gain for beat analysis (`DEFAULT_HANN_GAIN`, needs a Mac-captured reference signal); licence server must accept `platform: "windows"` (macOS sends "mac" and checks "is a Mac key"); Face Unlock on Windows (Windows Hello?); calendar source; fonts (SF not licensed: Segoe UI Variable fallback); canvas vs CoreGraphics downscale difference in artwork colours.

## Where the last session stopped
Orbit (style 9): `core/orbit.ts` is ported and tested; the renderer, the ChromeBackdrop and the wiring are NOT done (see PORTING_STATUS.md). Remaining styles after that: Spiral (11), Kinetic (10), single-word Kinetic (12), Globe (15), Chrome (8, the largest). Then island, widgets, wallpapers, native features (see below).

## Next steps (detail)
1. Lyric styles (next: Chrome, then the rest): sources are `OrbitLyricsStageView.swift`, `Chrome/`, `Globe/`, `Polaris/`, `Spiral/`, `Tideline/`, `Well/` etc. in `Sources`. Add each to `STAGE_STYLES` (and `STYLE_BACKDROPS` if its Classic backdrop is drawn) in `src/renderer/lock.ts` only when it renders, then add its index to `enabledOptions` in `tools/gen_layout.py`. Pattern used for Aura/Mist/Lens: pure maths in `src/core/<style>.ts` with tests derived from the Swift, drawing in `src/renderer/<style>.ts`, a headless render with `tools-shot/pw-lock.js` that you actually look at. Their Metal shaders (14, runtime-compiled MSL) port to GLSL ES 3.0/WebGL2.
2. Island: read `IslandView.swift` (dashboard, pages, toasts, glass); extend `src/renderer/island.ts` and `src/core/notch.ts`.
3. Anything with native hooks: Electron has no key-hook/volume/brightness API; use PowerShell/WMI helpers like `native/media.ps1` or a prebuilt native module, and mark unverified.

## Setup commands (a fresh sandbox has none of this)
```
unzip spindle-windows.zip && unzip sindle-main_5.zip -d src
MAC_SOURCES="$PWD/src/sindle-main/sindle-main 4/Sources"
cd spindle-windows/app && npm install        # downloads Electron (needs github.com access)
npm run typecheck && npm test                 # expect 186 pass
npm run build                                 # tsc + esbuild bundles renderer/*.js
# headless UI checks (Linux): 
apt-get install -y xvfb xcompmgr x11-xserver-utils && pip install pillow python-xlib --break-system-packages
xvfb-run -a -s "-screen 0 1280x800x24" node_modules/.bin/electron --no-sandbox --disable-gpu tools-shot/settings-e2e.js   # 14 checks
xvfb-run -a ... node_modules/.bin/electron --no-sandbox --disable-gpu tools-shot/audio-e2e.js                              # beat pipeline
python3 tools-shot/e2e-app.py                  # full compiled app + shortcut + bridge (needs `npm run build` first)
python3 tools-shot/lock-shots.py ; python3 tools-shot/style-shots.py ; python3 tools-shot/settings-shots.py   # screenshots to /tmp/shots
# regenerate everything derived from the Swift source:
python3 tools/extract_settings.py "$MAC_SOURCES" && python3 tools/extract_controls.py "$MAC_SOURCES" && python3 tools/gen_settings_ts.py
python3 tools/gen_layout.py && python3 tools/gen_docs.py "$MAC_SOURCES"
```
Packaging: `npm run dist` on Windows (NSIS + latest.yml; CI in `.github/workflows/windows.yml`). On Linux only `npx electron-builder --win dir --x64` works (Wine segfaults in the sandbox); archive with `node_modules/7zip-bin/linux/x64/7za` (`-t7z -mx=9 -m0=lzma2 -md=128m -mfb=64 -ms=on`).

## Working without Electron / network (what the last session had)
`npm install` can fail offline. Unit tests need only `tsx` (`tsx --test test/*.test.ts`). Renderer bundles: `esbuild src/renderer/{glow,island,lock,settings,audio}.ts --bundle --format=iife --outdir=renderer --define:__VERSION__=\"0.1.0\"`. Headless render of the lock page in plain Chromium (Playwright), no Electron: `node tools-shot/pw-lock.js '[{"name":"x","settings":{"lyricStyle":6,"lyricBgStyle":0},"timeline":[[11.0,2000,"shot_name"]]}]'` (positions are playback seconds + the default 0.35 s lyric offset; screenshots go to `$OUT`, default /tmp/shots; `js` can run a snippet before the shot). `lyricBgStyle` must be 0 (Classic) to see a style's own backdrop.

## Lessons learned (do not repeat)
- Verify against the right evidence. X-root screenshots of transparent windows under Xvfb/xcompmgr can show a blank cover even when the page is correct; capture the window's own pixels (`SPINDLE_SHOT_DIR=/dir` writes `lock-window.png`) instead. Electron's `getCursorScreenPoint()` is stale on Xvfb, so hover cannot be tested on Linux. `SPINDLE_DEBUG=1` mirrors renderer console to stdout.
- Code inside `#if false` in the Swift (e.g. part of `OrbitGlowSupport.swift`) is dead; the live versions are elsewhere (`Tideline/AlbumColorTransitionAnimator.swift`, `AlbumArtworkColorAnalyzer`).
- macOS full-screen lyric stages (`fullStage()` in `LockScreen.swift`) hide the big cover and the column; the album picture goes into the card slot.
- `asInt($s.flag)` bindings are booleans shown as index 0/1 (`mode: bool_as_index`); the heart button is inverted. The Settings window and `tools/extract_controls.py` already handle these.
- A setting counts as "implemented" only if code in `app/src/{main,renderer}` (comments, `tray.ts`, `settings.ts` excluded) actually reads it; `gen_layout.py` computes that automatically. Keep it honest.
- The tool call time limit is ~300 s; long jobs (7z, installer) must be split. Background processes are killed when a call returns.
- Fix the test only when the Swift proves the test wrong: re-derive expectations from the Swift source (this caught several wrong test expectations, and several real extractor bugs).
- The default `lyricBgStyle` is 1 (Fluid), not 0: set it to 0 in renders when checking a style's own Classic backdrop, or you will be looking at the Fluid gradient.
- When a test fails, check the Swift before changing code: of the 6 failing test runs this session, all 6 were wrong test expectations (floating-point wrap at a schedule boundary, a clamp I forgot, a miscounted word length), none a port bug; but never assume it.
- Canvas shadows/filters are in device pixels and ignore the transform: multiply by devicePixelRatio (Mist and Lens do; `stages.ts` still does not).
