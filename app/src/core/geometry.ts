/** Island sizing, ported from IslandPanel.swift / IslandView.swift constants. All values in device-independent pixels (macOS "points"). */
export const WINDOWS_NOTCH_WIDTH = 190; // IslandPanel.notchWidth's own fallback when a screen has no notch: Windows never has one
export const DASH_SCALE = 0.72;
export const DASH_WIDTH = 600 * DASH_SCALE;
export const DASH_HEIGHT = 220 * DASH_SCALE;
export const COMPACT_HEIGHT = 130;
export const LICENCE_SCALE = 0.6;
export const LICENCE_WIDTH = 305;
export const LICENCE_HEIGHT = 620 * LICENCE_SCALE;
export const WING = 28;
export const TRIAL_WING = 76;

export const compactWidth = (notch = WINDOWS_NOTCH_WIDTH) => Math.min(Math.max(notch + 120, 310), 360);

/** The window never resizes: it is as large as the biggest island plus room for a pop-up, pinned top-centre (IslandPanel.fixedSize). */
export function fixedSize(notch = WINDOWS_NOTCH_WIDTH): { width: number; height: number } {
  const widest = Math.max(DASH_WIDTH, compactWidth(notch), LICENCE_WIDTH, notch + 260);
  const tallest = Math.max(DASH_HEIGHT, LICENCE_HEIGHT) + 10;
  return { width: Math.ceil(widest * 1.3 + 48), height: Math.ceil(tallest * 1.3 + 28) };
}

export interface Rect { x: number; y: number; width: number; height: number }

/** Window frame for a display: centred horizontally on its bounds, flush with the top edge. */
export function windowFrame(display: Rect, notch = WINDOWS_NOTCH_WIDTH): Rect {
  const s = fixedSize(notch);
  return { x: Math.round(display.x + display.width / 2 - s.width / 2), y: display.y, width: s.width, height: s.height };
}

/** The area that catches the pointer: the island itself, 6 px of slack all round (trackPointer). */
export function hitBox(display: Rect, island: { width: number; height: number }): Rect {
  return { x: display.x + display.width / 2 - island.width / 2 - 6, y: display.y - 6, width: island.width + 12, height: island.height + 12 };
}
export const contains = (r: Rect, p: { x: number; y: number }) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
