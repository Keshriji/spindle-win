# PORTING_STATUS

Updated: 2026-12-19. Source of truth: `sindle-main 4/Sources` (140 files, ~27.6K lines).
Legend: **done** = implemented and unit-tested here; **written** = code exists and type-checks but has never run; **todo** = not started; **decision** = blocked on the owner.
**Nothing has been run on Windows, and no visual or animation comparison with macOS has been possible.** No parity is claimed.

## Summary
- 84 unit tests (Node), type-check clean, plus three headless Electron checks run on Linux/Chromium: 14 Settings-window interaction checks, a real-Web-Audio beat pipeline check, and a full compiled-app run (bridge, global shortcut, lock mode). All pass.
- A packaged Windows app (`Spindle.exe`, Electron 33, x64) builds from Linux as a zip. The NSIS installer cannot be built here (Wine crashes in this sandbox); the included GitHub Actions workflow builds it on a Windows runner.
- **Nothing has run on Windows.** Windows-only code paths (WASAPI loopback, the PowerShell media-session helper, tray, login item, hover polling, DWM transparency, NSIS installer, auto-update) are written but unverified. No pixel comparison with the Mac app has been possible.
- Settings: 119 settings in the model; 135 controls rendered from the macOS source; 46 take effect today, the other 89 are shown dimmed as "Coming soon" (docs/SETTINGS_PARITY.md).

## Verification evidence (how each claim was checked)
| Claim | Evidence |
|---|---|
| Settings model, lyrics, bridge, analysis, colour, geometry, media parsing | `npm test` (84) |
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
| **Lock screen mode** on a global shortcut (Ctrl+Alt+L) | LockScreen.swift, LockEffects.swift | `core/lockmetrics.ts`, `renderer/lock.ts`, `main/lock.ts`; see docs/LOCK_SCREEN_MODE.md | LockMetrics rects, card layout, lyric helpers, scroll maths ported 1:1 | written + rendered | unit tests for metrics/colour/scroll; 3 modes rendered; real app opened and closed it with simulated Ctrl+Alt+L | not a real lock (documented); Fluid/Aura/Stars/Lens/Terminal/Big-word styles, star field, glass-digit shader todo; shortcut has no Settings page yet; not run on Windows |
| Tray menu | buildMenu | `main/tray.ts` | same items | written | no | run; icon asset |
| Launch at login | SMAppService | `setLoginItemSettings` | - | written | no | run |
| Single instance, tray lifetime | NSApplication | main.ts | - | written | no | run |
| Island UI (compact, dashboard, cards) | IslandView + modules | - | - | todo | - | everything |
| Lyric styles (16) | SwiftUI + Metal | WebGL2/Canvas | - | todo | - | each style; shader translation |
| Beat Glow (4 styles: Rim, Edges, Corners, Sides; colour modes album/custom/rainbow) | GlowPanel, GlowView, GlowRim, GlowEdges, GlowCorners | `renderer/beatglow.ts` (Canvas2D), `renderer/glow.ts`, `main/glow.ts`, `main/artwork.ts` | formulas, strokes, alphas, masks ported 1:1 | written + rendered | 4 formula tests; headless render of all 4 styles; end-to-end cover to tint to overlay; pause fade | not yet seen on a real Windows desktop or beside macOS; live audio feed needs the WASAPI helper (until then the steady BPM pulse is used, as macOS does without permission); `glowOnLock` cannot work on Windows (secure lock desktop): overlay hides while locked; Settings preview + controls todo |
| Equaliser, key sounds, headphones, status | various | - | - | todo | - | |
| Weather / clipboard / notes / timers / mini apps | Weather, Clipboard, Tools, MiniApps | - | - | todo | - | |
| Wallpapers + library + live wallpaper | Wallpapers*, WallpaperLibrary* | - | 25 assets reusable | todo | - | |
| Desktop lyrics + widget | DesktopLyrics, Widget | - | - | todo | - | |
| Licensing + trial | Licensing.swift, TrialNotice | - | protocol read | decision | - | server must accept platform "windows" |
| Lock-screen lyrics over the real lock screen | LockLyrics (private SkyLight) | impossible on Windows | - | decided: shortcut-activated mode above | - | n/a |
| Face Unlock | Vision | - | - | decision | - | Windows Hello? |
| Calendar | EventKit | - | - | decision | - | |

## Known limitations so far
See `docs/ARCHITECTURE.md` (differences and calibration items) and `docs/PLATFORM_MAP.md`.
