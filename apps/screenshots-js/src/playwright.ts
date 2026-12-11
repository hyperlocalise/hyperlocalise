import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { collectKeysInPage, type CollectArgs } from "./collect";
import { toMarkers, type CollectedKeys, type MarkersFile, type ScreenshotMarker } from "./markers";

/** The default attributes that hold a key. */
export const DEFAULT_KEY_ATTRIBUTES = ["data-i18n-key", "data-hl-key"];
/** The default attribute that holds a key's source file. */
export const DEFAULT_FILE_ATTRIBUTE = "data-i18n-file";
/** The default output directory, unless HYPERLOCALISE_SCREENSHOTS_DIR is set. */
export const DEFAULT_OUTPUT_DIR = "hyperlocalise-screenshots";

interface ScreenshotTarget {
  screenshot(options: {
    path: string;
    fullPage?: boolean;
    animations?: "disabled" | "allow";
  }): Promise<unknown>;
}

/** The parts of a Playwright `Page` the helper uses. */
export interface PageLike extends ScreenshotTarget {
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  locator(selector: string): ScreenshotTarget;
}

export interface HyperlocaliseScreenshotOptions {
  /** Where to write images and markers. Default: HYPERLOCALISE_SCREENSHOTS_DIR or `hyperlocalise-screenshots`. */
  outputDir?: string;
  /** Capture the whole scrollable page. Default false. */
  fullPage?: boolean;
  /** Capture only this element. */
  selector?: string;
  /** Attributes that hold a key. Default `data-i18n-key` and `data-hl-key`. */
  keyAttributes?: string[];
  /** Attribute that holds a key's source file. Default `data-i18n-file`. */
  fileAttribute?: string;
  /** Read keys tagged with `@hyperlocalise/screenshots/tagging`. Default true. */
  textTags?: boolean;
  /** Source file for every key that does not name one. */
  filePath?: string;
}

export interface HyperlocaliseScreenshotResult {
  name: string;
  imagePath: string;
  markersPath: string;
  markers: ScreenshotMarker[];
}

/**
 * Takes a PNG screenshot and writes `<name>.markers.json` beside it, with a marker for every
 * visible element that carries a key. Upload both with `hyperlocalise screenshots upload`.
 *
 * ```ts
 * await hyperlocaliseScreenshot(page, "checkout");
 * ```
 */
export async function hyperlocaliseScreenshot(
  page: PageLike,
  name: string,
  options: HyperlocaliseScreenshotOptions = {},
): Promise<HyperlocaliseScreenshotResult> {
  const screenshotName = name.trim();
  if (!screenshotName) {
    throw new Error("hyperlocaliseScreenshot needs a screenshot name");
  }
  const outputDir =
    options.outputDir ?? process.env.HYPERLOCALISE_SCREENSHOTS_DIR ?? DEFAULT_OUTPUT_DIR;
  const base = path.join(outputDir, screenshotFileStem(screenshotName));
  const imagePath = `${base}.png`;
  const markersPath = `${base}.markers.json`;
  await mkdir(path.dirname(imagePath), { recursive: true });

  const args: CollectArgs = {
    keyAttributes: options.keyAttributes ?? DEFAULT_KEY_ATTRIBUTES,
    fileAttribute: options.fileAttribute ?? DEFAULT_FILE_ATTRIBUTE,
    textTags: options.textTags ?? true,
    fullPage: options.fullPage ?? false,
    selector: options.selector,
  };
  // Capture first, then measure. `animations: "disabled"` jumps finite animations and
  // transitions to their end state, which stays after the capture, so measuring afterwards
  // matches the pixels. Measuring first would record where entrance animations started.
  const target = options.selector ? page.locator(options.selector) : page;
  await target.screenshot({
    path: imagePath,
    animations: "disabled",
    ...(options.selector ? {} : { fullPage: args.fullPage }),
  });
  const collected = await page.evaluate<CollectedKeys, CollectArgs>(collectKeysInPage, args);

  let markers = toMarkers(collected);
  if (options.filePath) {
    markers = markers.map((marker) => ({
      ...marker,
      filePath: marker.filePath ?? options.filePath,
    }));
  }
  const file: MarkersFile = { name: screenshotName, markers };
  await writeFile(markersPath, `${JSON.stringify(file, null, 2)}\n`);
  return { name: screenshotName, imagePath, markersPath, markers };
}

/**
 * Turns a screenshot name into a safe relative file stem. Slashes make folders; anything
 * else outside letters, digits, `.`, `_` and `-` becomes `-`.
 */
export function screenshotFileStem(name: string): string {
  const segments = name
    .split("/")
    .map((segment) => trimStemSegment(segment.trim().replace(/[^A-Za-z0-9._-]+/g, "-")))
    .filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    throw new Error(`Screenshot name ${JSON.stringify(name)} has no usable characters`);
  }
  return segments.join("/");
}

/**
 * Drops leading `.` and `-` (so no segment is `..` or hidden) and trailing `-`. A loop
 * instead of a regex keeps this linear on long runs of `-`.
 */
function trimStemSegment(segment: string): string {
  let start = 0;
  while (start < segment.length && (segment[start] === "." || segment[start] === "-")) {
    start++;
  }
  let end = segment.length;
  while (end > start && segment[end - 1] === "-") {
    end--;
  }
  return segment.slice(start, end);
}
