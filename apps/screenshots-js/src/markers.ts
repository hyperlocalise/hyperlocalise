/** A box in percent of the screenshot, as the Hyperlocalise public API takes it. */
export interface MarkerBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A marker in the public API's shape: a key, its file when ambiguous, and its box. */
export interface ScreenshotMarker {
  key: string;
  filePath?: string;
  marker: MarkerBox;
}

/** The markers file the CLI reads beside each image. */
export interface MarkersFile {
  name: string;
  markers: ScreenshotMarker[];
}

/** Where a tagged key rendered, in CSS pixels relative to the captured area. */
export interface RawKeyRect {
  key: string;
  filePath?: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What the in-page collector returns. */
export interface CollectedKeys {
  width: number;
  height: number;
  rects: RawKeyRect[];
}

/** The public API's per-screenshot limit. */
export const MAX_MARKERS = 1000;

const round = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * Turns pixel rectangles into percent markers. It clips each box to the captured area, drops
 * boxes outside it, and keeps the first box for a key that renders more than once, since a
 * screenshot holds one marker per string.
 */
export function toMarkers(collected: CollectedKeys): ScreenshotMarker[] {
  const { width, height } = collected;
  if (!(width > 0) || !(height > 0)) {
    return [];
  }
  const seen = new Set<string>();
  const markers: ScreenshotMarker[] = [];
  for (const rect of collected.rects) {
    const key = rect.key.trim();
    if (!key) {
      continue;
    }
    const identity = `${rect.filePath ?? ""}\n${key}`;
    if (seen.has(identity)) {
      continue;
    }
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(width, rect.left + rect.width);
    const bottom = Math.min(height, rect.top + rect.height);
    if (right <= left || bottom <= top) {
      continue;
    }
    const box: MarkerBox = {
      left: round((left / width) * 100),
      top: round((top / height) * 100),
      width: round(((right - left) / width) * 100),
      height: round(((bottom - top) / height) * 100),
    };
    // Rounding can push an edge past 100 or a size to 0.
    box.width = Math.max(0.0001, Math.min(box.width, 100 - box.left));
    box.height = Math.max(0.0001, Math.min(box.height, 100 - box.top));
    if (box.left >= 100 || box.top >= 100) {
      continue;
    }
    seen.add(identity);
    markers.push(
      rect.filePath ? { key, filePath: rect.filePath, marker: box } : { key, marker: box },
    );
  }
  if (markers.length > MAX_MARKERS) {
    throw new Error(
      `A screenshot holds at most ${MAX_MARKERS} markers, but ${markers.length} keys are visible. Capture a smaller area.`,
    );
  }
  return markers;
}
