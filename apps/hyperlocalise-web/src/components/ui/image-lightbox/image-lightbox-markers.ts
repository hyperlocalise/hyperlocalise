/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/** A box on the image, in percentages of its width and height. */
export type MarkerBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type MarkerPoint = { x: number; y: number };

export type MarkerDragMode = "move" | "resize-nw" | "resize-ne" | "resize-sw" | "resize-se";

/** Smallest box side, so a box never collapses past what the API accepts. */
export const MIN_MARKER_PERCENT = 0.5;
/** A drawn box smaller than this on both sides counts as a click, not a box. */
export const MIN_DRAWN_MARKER_PERCENT = 0.8;
export const MARKER_NUDGE_PERCENT = 0.5;
export const MARKER_NUDGE_LARGE_PERCENT = 2;

const MARKER_DECIMALS = 3;
// A dropped string's box: about one line of UI text on a typical screenshot.
const DROP_CHAR_WIDTH_PX = 8;
const DROP_LINE_HEIGHT_PX = 24;
const DROP_FALLBACK_WIDTH_PERCENT = 20;
const DROP_FALLBACK_HEIGHT_PERCENT = 4;
const DROP_MIN_WIDTH_PERCENT = 4;
const DROP_MAX_WIDTH_PERCENT = 60;
const DROP_MAX_HEIGHT_PERCENT = 12;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function round(value: number) {
  const factor = 10 ** MARKER_DECIMALS;
  return Math.round(value * factor) / factor;
}

/** Keeps a box inside the image and at least the minimum size. */
export function clampMarker(marker: MarkerBox): MarkerBox {
  const width = clamp(marker.width, MIN_MARKER_PERCENT, 100);
  const height = clamp(marker.height, MIN_MARKER_PERCENT, 100);
  const left = clamp(marker.left, 0, 100 - width);
  const top = clamp(marker.top, 0, 100 - height);
  return { left: round(left), top: round(top), width: round(width), height: round(height) };
}

/** The box spanned by two corners, in either order. */
export function markerFromPoints(start: MarkerPoint, end: MarkerPoint): MarkerBox {
  const x1 = clamp(Math.min(start.x, end.x), 0, 100);
  const y1 = clamp(Math.min(start.y, end.y), 0, 100);
  const x2 = clamp(Math.max(start.x, end.x), 0, 100);
  const y2 = clamp(Math.max(start.y, end.y), 0, 100);
  return { left: round(x1), top: round(y1), width: round(x2 - x1), height: round(y2 - y1) };
}

export function isDrawnMarkerTooSmall(marker: MarkerBox) {
  return marker.width < MIN_DRAWN_MARKER_PERCENT && marker.height < MIN_DRAWN_MARKER_PERCENT;
}

/** Applies a pointer move, in percent, to a box being moved or resized from one corner. */
export function applyMarkerDrag(
  start: MarkerBox,
  mode: MarkerDragMode,
  delta: MarkerPoint,
): MarkerBox {
  if (mode === "move") {
    return clampMarker({ ...start, left: start.left + delta.x, top: start.top + delta.y });
  }
  const right = start.left + start.width;
  const bottom = start.top + start.height;
  let left = start.left;
  let top = start.top;
  let nextRight = right;
  let nextBottom = bottom;
  if (mode === "resize-nw" || mode === "resize-sw") {
    left = clamp(start.left + delta.x, 0, right - MIN_MARKER_PERCENT);
  } else {
    nextRight = clamp(right + delta.x, start.left + MIN_MARKER_PERCENT, 100);
  }
  if (mode === "resize-nw" || mode === "resize-ne") {
    top = clamp(start.top + delta.y, 0, bottom - MIN_MARKER_PERCENT);
  } else {
    nextBottom = clamp(bottom + delta.y, start.top + MIN_MARKER_PERCENT, 100);
  }
  return clampMarker({ left, top, width: nextRight - left, height: nextBottom - top });
}

export function nudgeMarker(marker: MarkerBox, key: string, large: boolean): MarkerBox | null {
  const step = large ? MARKER_NUDGE_LARGE_PERCENT : MARKER_NUDGE_PERCENT;
  switch (key) {
    case "ArrowLeft":
      return clampMarker({ ...marker, left: marker.left - step });
    case "ArrowRight":
      return clampMarker({ ...marker, left: marker.left + step });
    case "ArrowUp":
      return clampMarker({ ...marker, top: marker.top - step });
    case "ArrowDown":
      return clampMarker({ ...marker, top: marker.top + step });
    default:
      return null;
  }
}

/**
 * A box for a string dropped onto the image, centred on the drop point and sized to fit
 * one line of its text. Without the image's pixel size it falls back to a fixed box.
 */
export function markerForDrop(
  point: MarkerPoint,
  text: string,
  imageSize?: { width: number; height: number } | null,
): MarkerBox {
  const characters = Math.max(1, Array.from(text.trim()).length);
  let width = DROP_FALLBACK_WIDTH_PERCENT;
  let height = DROP_FALLBACK_HEIGHT_PERCENT;
  if (imageSize && imageSize.width > 0 && imageSize.height > 0) {
    width = clamp(
      ((characters * DROP_CHAR_WIDTH_PX) / imageSize.width) * 100,
      DROP_MIN_WIDTH_PERCENT,
      DROP_MAX_WIDTH_PERCENT,
    );
    height = clamp(
      (DROP_LINE_HEIGHT_PX / imageSize.height) * 100,
      MIN_MARKER_PERCENT * 2,
      DROP_MAX_HEIGHT_PERCENT,
    );
  }
  return clampMarker({
    left: point.x - width / 2,
    top: point.y - height / 2,
    width,
    height,
  });
}

/** Where a client point falls on an element, in percent, clamped to the element. */
export function pointInRect(
  rect: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): MarkerPoint {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: clamp(((clientX - rect.left) / rect.width) * 100, 0, 100),
    y: clamp(((clientY - rect.top) / rect.height) * 100, 0, 100),
  };
}
