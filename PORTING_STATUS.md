# PORTING_STATUS

Updated: 2026-12-21. Source of truth: `sindle-main 4/Sources` (140 files, ~27.6K lines).
Legend: **done** = implemented and unit-tested here; **written** = code exists and type-checks but has never run; **todo** = not started; **decision** = blocked on the owner.
**Nothing has been run on Windows, and no visual or animation comparison with macOS has been possible.** No parity is claimed.

## Summary
- 134 unit tests (Node), type-check clean (core, renderer; the Electron main/preload files were not re-checked in the last session, see below), plus three headless Electron checks run on Linux/Chromium: 14 Settings-window interaction checks, a real-Web-Audio beat pipeline check, and a full compiled-app run (bridge, global shortcut, lock mode). All pass.
- A packaged Windows app (`Spindle.exe`, Electron 33, x64) builds from Linux as a zip. The NSIS installer cannot be built here (Wine crashes in this sandbox); the included GitHub Actions workflow builds it on a Windows runner.
- **Nothing has run on Windows.** Windows-only code paths (WASAPI loopback, the PowerShell media-session helper, tray, login item, hover polling, DWM transparency, NSIS installer, auto-update) are written but unverified. No pixel comparison with the Mac app has been possible.
- Settings: 119 settings in the model; 135 controls rendered from the macOS source; 49 take effect today, the other 86 are shown dimmed as "Coming soon" (docs/SETTINGS_PARITY.md).

## Verification evidence (how each claim was checked)
| Claim | Evidence |
|---|---|
| Settings model, lyrics, bridge, analysis, colour, geometry, media parsing, Aura drum, Smoky/Aura backdrop maths, Mist scene maths, Lens scene maths | `npm test` (134) |
| Aura, Smoky, Mist and Lens renders | `tools-shot/pw-lock.js`: the real lock page bundle in plain Chromium (Playwright, software GL) with a stubbed `window.spindle`; screenshots looked at. **No Electron, no GPU, no Mac comparison.** |
| Every Settings control type writes the right value (incl. boolean-as-index tiles, inverted heart, stepper, SOON tiles not selectable) | `tools-shot/settings-e2e.js`: 14/14 against a real SettingsStore |
| Audio to beat pipeline | `tools-shot/audio-e2e.js`: 8 synthetic kicks = 8 beats, energy in bass band, none in treble (real AudioContext) |
| Notch, lock mode, global shortcut, bridge in the real compiled app | `tools-shot/e2e-app.py` under Xvfb + simulated keys; lock window pixels captured from inside the app (`docs/screenshots/real-app-lock-window.png`) |
| Windows packaging contents | asar listing checked for every runtime file; helper and extension are unpacked |

## Features
| Feature | macOS implementation | Windows implementation | Reused | Status | Tested | Remaining |
|---|---|---|---|---|---|---|
| Settings model (119) | `SettingsStore`, UserDefaults `s.*` | `core/settings.ts`, JSON in %APPDATA% | schema extracted from Swift | done | 14 tests | none for the model |
| Settings UI (12 panes, 114 controls) | SettingsUI.swift | renderer | control list extracted | todo | - | all UI; see docs/SETTINGS_PARITY.md |
| macOS settings import/export | n/a | `importMac` / `exportMac` | - | done | yes | real-device export check |
| Lyrics fetch + cache | Lyrics.swift (LRCLIB) | `core/lyrics.ts` | logic ported 1:1 | done | 13 tests | none |
| Browser bridge | BrowserBridge.swift + Extension | `core/bridge.ts` + same extension | protocol and extension unchanged | done | 15 tests (HTTP) | test with real Chrome/Edge/Firefox |
| Beat detection + spectrum | AudioLevel.swift | `core/analysis.ts` | algorithm ported | done (logic) | synthetic signals | **Hann gain calibration** vs Mac; WASAPI capture todo |
| Artwork colours + palettes | ArtworkExtraction, OKColor, animator | `core/okcolor.ts`, `artwork.ts` | ported 1:1 | done (logic) | synthetic covers | canvas downscale vs CoreGraphics compare |
| Beat Glow colour from artwork | Extras.swift `GlowView.tint` | `glowTint()` (no hardcoded colour) | ported | done (logic) | yes | Beat Glow window/renderer todo |
| Island window geometry | IslandPanel.swift | `core/geometry.ts`, `main/island.ts` | constants ported | written | geometry tested | run on Windows, multi-monitor, DPI |
| **Notch island** (attached to the top edge at the screen centre, camera position; closed = notch, wings with record + bars when playing; opens to the compact music card) | IslandView.swift, NotchShape.swift | `core/notch.ts` (exact NotchShape curves, sizes, radii, ear, spring), `renderer/island.ts` | shape, sizes, radii, ear flare, spring response 0.42 / damping 0.74, closed/open rules ported | written + rendered | 14 unit tests; rendered idle / playing / open in headless Chromium; real compiled app launched under Xvfb and showed the notch fed by a bridge report | hover polling and click-open not verifiable on Linux (Electron cursor API); Now/Tray dashboard, weather / mirror / clipboard pages, pop-ups, glass material, Floating-oval look not exercised; SF fonts/symbols replaced by Segoe + original icons |
| **Settings window** (12 panes, 135 controls generated from SettingsUI.swift) | SettingsUI.swift | `renderer/settings.ts`, `main/settingsWindow.ts`, `tools/gen_layout.py` | pane list, cards, labels, ranges, options, footers, visibility rules, component sizes | written + rendered + interaction-tested | 14 interaction checks; all 12 panes screenshotted | previews for Island/Lyrics/Desktop tiles (SwiftUI mini-renders), acrylic/Mica, window shadow; 17 wording changes for Windows logged in shared/settings.layout.json |
| **System audio to beat** (bars, Beat Glow follow the music) | Core Audio tap + vDSP (AudioLevel.swift) | `renderer/audio.ts`, `main/audio.ts`, `core/analysis.ts`; WASAPI loopback via Chromium `getDisplayMedia(audio:'loopback')` | analyser ported 1:1 | written; analysis verified | pipeline test with real Web Audio | loopback itself unverified on Windows; Hann gain still needs Mac calibration; island demo-bar pattern (when no audio) not built |
| **Windows media session** (Spotify, Apple Music, other desktop players) | AppleScript (NowPlaying.swift) | `native/media.ps1` (GlobalSystemMediaTransportControls via PowerShell 5.1), `core/media.ts`, `main/media.ts` | source selection / merging logic new | written; parsing and selection tested | 6 tests for parser, mapping, source choice, command whitelist | the PowerShell script has never executed (no Windows here) |
| Logging and crash capture | n/a | `main/log.ts` (rolling log in %APPDATA%\Spindle\logs) | - | written | no | run on Windows |
| Auto-update | Updater.swift (unused on macOS in this snapshot) | `main/updater.ts` (electron-updater, same `latest-build` release) | same release channel | written | no | needs the release workflow to publish latest.yml |
| Installer, icon, packaging | n/a | electron-builder NSIS config, `assets/icon.ico`, `.github/workflows/windows.yml` | brand PNGs from macOS Resources | packaged app built; NSIS not buildable here | asar contents checked | build on a Windows runner; code signing not set up |
| **Lyric styles 0-3**: Constellation (the default, full screen), Big Words, Focus, Terminal; star burst; constellation behind Big Words | LockEffects.swift (ConstellationGraph, AuraTimeline), LockBigWords.swift, LockScreen.swift (LockScreenLyrics) | `core/aura.ts`, `renderer/stages.ts`, `renderer/lock.ts` | word timing, deterministic layout/links, reference points, ring/flare/label maths, Big Words stack maths ported 1:1; fullStage behaviour (cover and column step aside, slot cover in the card) | written + rendered | 10 unit tests; each style rendered; real app opened with the Constellation default | 12 styles still to build (Aura, Mist, Lens stage, Web, Chrome, Orbit, Fly Through 2, Spiral, Plunge, Tideline, Polaris, Globe): they fall back to the scrolling lines; Fluid backdrop; SF Symbol icons in Big Words replaced by 12 original glyphs (other words have none) |
| **Lock screen mode** on a global shortcut (Ctrl+Alt+L) | LockScreen.swift, LockEffects.swift | `core/lockmetrics.ts`, `renderer/lock.ts`, `main/lock.ts`; see docs/LOCK_SCREEN_MODE.md | LockMetrics rects, card layout, lyric helpers, scroll maths ported 1:1 | written + rendered | unit tests for metrics/colour/scroll; 3 modes rendered; real app opened and closed it with simulated Ctrl+Alt+L | not a real lock (documented); Fluid/Aura/Stars/Lens/Terminal/Big-word styles, star field, glass-digit shader todo; shortcut has no Settings page yet; not run on Windows |
| **Lyric style 4: Aura** (turning drum of words + dark-heart backdrop) | LockEffects.swift (AuraDrum, DrumWord, AuraBackdrop) | `core/aura.ts` (drumFont/drumFrame/drumWindow/auraHeart), `renderer/aura.ts` (DOM + CSS 3D), `renderer/backdrops.ts` | formulas, spring (0.4/0.76), 0.15 s tick ported 1:1 | written + maths done | 5 tests; rendered headless | **perspective formula and rotation sign are guesses about SwiftUI** (`perspectiveDistance`); saturation/blur/shadow radius mappings; compare on a Mac |
| **Smoky backdrop** (Classic background of Constellation, the default style) | LockEffects.swift (SmokyBackdrop, BreathTrail, Specks, SoftCover) | `core/backdrops.ts`, `renderer/backdrops.ts` | maths + SplitMix64 specks (seed 42) ported 1:1 | written + maths done | 6 tests (SplitMix64 reference vectors); rendered headless | **found missing in the previous port** (default style showed a blurred cover). `Double.random` derivation is from memory of the Swift stdlib; additive `.brightness` goes through an SVG filter |
| **Lyric style 5: Mist** (huge words flying in on a 3D camera; fog shader) | LockMist.swift | `core/mist.ts` (spec, fog schedule, layout, camera, pose, uniforms), `renderer/mist.ts` (Canvas2D words with 18-sample motion blur; WebGL2 port of the Metal shader), `main/artwork.ts fetchCover` + `spindle:cover` IPC | all constants and curves 1:1; shader translated line by line (smoothstep spelled out because GLSL leaves reversed edges undefined) | written + maths done | 17 tests (hand-derived from the Swift); rendered headless in software GL | **fetchCover/IPC never ran (no Electron here)**; SF Symbol pictures replaced by 12 original glyphs (words without one get no picture and no extra width); AppKit weight 0.59 mapped to CSS 850 (font-dependent); no texture-sampling comparison with Metal (mip bias / filtering) |
| **Lyric style 6: Lens stage** (portrait column of three words; glass streak with warm fringe; last word of a line cracks and shatters; lens backdrop) | LockLens.swift | `core/lens.ts` (words, timings, slots, change frame, shards, cracks, backdrop geometry), `renderer/lens.ts` (Canvas2D), `renderer/hicover.ts` | constants, curves, shard grid and RNG salts ported 1:1 | written + maths done | 12 tests (hand-derived from the Swift); rendered headless: held, mid-streak, cracks, shards | no Mac comparison; the streak redraws 8x12 text slices per word (not profiled); SF Symbol pictures replaced by original glyphs (words without one get no picture and no extra width); canvas `blur()`/`saturate()`/`overlay` vs SwiftUI `.blur`/`.saturation`/`.blendMode(.overlay)` are assumed equivalent; Lens setting `lensBend` is not used by the Swift either (only fog, weight, shake are read) |
| Tray menu | buildMenu | `main/tray.ts` | same items | written | no | run; icon asset |
| Launch at login | SMAppService | `setLoginItemSettings` | - | written | no | run |
| Single instance, tray lifetime | NSApplication | main.ts | - | written | no | run |
| Island UI (compact, dashboard, cards) | IslandView + modules | - | - | todo | - | everything |
| Lyric styles 7-15 (Web, Chrome, Orbit, Fly, Spiral, Plunge, Tideline, Polaris, Globe) | SwiftUI + Metal | WebGL2/Canvas | - | todo | - | each style; shader translation. Their tiles show "SOON" and the lock screen falls back to scrolling lines |
| Beat Glow (4 styles: Rim, Edges, Corners, Sides; colour modes album/custom/rainbow) | GlowPanel, GlowView, GlowRim, GlowEdges, GlowCorners | `renderer/beatglow.ts` (Canvas2D), `renderer/glow.ts`, `main/glow.ts`, `main/artwork.ts` | formulas, strokes, alphas, masks ported 1:1 | written + rendered | 4 formula tests; headless render of all 4 styles; end-to-end cover to tint to overlay; pause fade | not yet seen on a real Windows desktop or beside macOS; live audio feed needs the WASAPI helper (until then the steady BPM pulse is used, as macOS does without permission); `glowOnLock` cannot work on Windows (secure lock desktop): overlay hides while locked; Settings preview + controls todo |
| Equaliser, key sounds, headphones, status | various | - | - | todo | - | |
| Weather / clipboard / notes / timers / mini apps | Weather, Clipboard, Tools, MiniApps | - | - | todo | - | |
| Wallpapers + library + live wallpaper | Wallpapers*, WallpaperLibrary* | - | 25 assets reusable | todo | - | |
| Desktop lyrics + widget | DesktopLyrics, Widget | - | - | todo | - | |
| Licensing + trial | Licensing.swift, TrialNotice | - | protocol read | decision | - | server must accept platform "windows" |
| Lock-screen lyrics over the real lock screen | LockLyrics (private SkyLight) | impossible on Windows | - | decided: shortcut-activated mode above | - | n/a |
| Face Unlock | Vision | - | - | decision | - | Windows Hello? |
| Calendar | EventKit | - | - | decision | - | |

## Defects found and fixed this session
- `renderer/lock.ts` never set `lastStamp`, so after ~1.5 s the lock screen considered audio stale and never followed the music (Beat Glow window was unaffected). One line; no dedicated test.
- The default style's backdrop (Smoky) was missing; see the row above.

## Open items found this session (not fixed)
- **The default Lyrics background is Fluid (`lyricBgStyle` = 1), which is still not built**: most users see the blurred-cover fallback, not any style's own backdrop. Probably the most visible remaining gap.
- Canvas `shadowBlur` and `ctx.filter` lengths are in device pixels, not scaled by the context transform: in `renderer/stages.ts` (Constellation glow, Big Words shadow/blur) they are not multiplied by devicePixelRatio, so at 125-200% Windows scaling they will look smaller than designed. Mist's own shadow is dpr-aware.
- This session had no network and no Electron: `npm install` failed, the Electron end-to-end scripts could not run, and `src/main`/`src/preload` could not be type-checked (no Electron types). Re-run `npm install && npm run typecheck && npm test` and the e2e scripts on a machine with network.

## Known limitations so far
See `docs/ARCHITECTURE.md` (differences and calibration items) and `docs/PLATFORM_MAP.md`.
