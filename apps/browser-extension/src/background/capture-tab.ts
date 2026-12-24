import { base64ToText } from "../bytes";
import { fetchAll, fetchFile, type FetchedFile } from "../capture/fetch-in-page";
import type { InjectedApi } from "../capture/injected";
import type {
  Box,
  Capture,
  CaptureMode,
  CaptureProblem,
  PageSnapshot,
  Screenshot,
} from "../capture/types";

import { stitchTiles, type Tile } from "./stitch";

/** Chrome allows two screenshots a second. */
const SCREENSHOT_INTERVAL_MS = 550;
/** The longest side the public API takes for a screenshot. */
const MAX_IMAGE_SIDE = 10_000;
/** Files of one capture together, below the 25 MB a bundle may have. */
const MAX_TOTAL_BASE64 = 30 * 1024 * 1024;

export class CaptureError extends Error {}

/** Calls one function of the script injected into the tab. */
async function inTab<Name extends keyof InjectedApi>(
  tabId: number,
  name: Name,
  ...args: Parameters<InjectedApi[Name]>
): Promise<Awaited<ReturnType<InjectedApi[Name]>>> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (fn: string, values: unknown[]) => {
      const injected = (
        globalThis as unknown as {
          __hyperlocaliseCapture: Record<string, (...input: unknown[]) => unknown>;
        }
      ).__hyperlocaliseCapture;
      return injected[fn]!(...values);
    },
    args: [name, args],
  });
  return result?.result as Awaited<ReturnType<InjectedApi[Name]>>;
}

/** True for a page Chrome lets extensions read. */
export function canCapture(url: string | undefined): boolean {
  return /^(https?|file):/i.test(url ?? "");
}

export async function captureTab(tab: chrome.tabs.Tab, mode: CaptureMode): Promise<Capture | null> {
  const tabId = tab.id;
  if (tabId === undefined || !canCapture(tab.url)) {
    throw new CaptureError("Chrome does not let extensions read this page. Open a website first.");
  }
  await chrome.scripting.executeScript({ target: { tabId }, files: ["capture-page.js"] });

  let part: Box | null = null;
  let nameHints: Capture["nameHints"] = null;
  if (mode === "area" || mode === "element") {
    const picked = await inTab(tabId, "pick", mode);
    if (!picked) return null;
    part = picked.box;
    nameHints = picked.nameHints;
  }

  const info = await inTab(tabId, "info");
  let screenshot: Screenshot | null;
  let measure;
  if (mode === "whole-page") {
    try {
      await inTab(tabId, "prepareTile", 0, true);
      measure = await inTab(tabId, "measure");
      screenshot = await wholePageScreenshot(tabId, tab.windowId, measure.pageSize);
    } finally {
      await inTab(tabId, "restoreTiles");
    }
  } else {
    // The picture first: a menu that closes on its own is still in it.
    const dataUrl = await screenshotOf(tab.windowId);
    measure = await inTab(tabId, "measure");
    screenshot = dataUrl ? { dataUrl, area: await inTab(tabId, "covered") } : null;
    if (screenshot && part) screenshot = await stitchTiles([screenshot], part, MAX_IMAGE_SIDE);
  }
  if (!screenshot && mode !== "preview") {
    throw new CaptureError("Chrome could not take a picture of this page. Try again.");
  }

  return {
    id: crypto.randomUUID(),
    mode,
    tabId,
    capturedAt: new Date().toISOString(),
    info,
    nameHints,
    measure,
    screenshot,
    snapshot: mode === "preview" ? await snapshotOf(tabId) : null,
  };
}

async function screenshotOf(windowId: number): Promise<string | null> {
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  } catch {
    return null;
  }
}

async function wholePageScreenshot(
  tabId: number,
  windowId: number,
  page: { width: number; height: number },
): Promise<Screenshot | null> {
  const tiles: Tile[] = [];
  let next = 0;
  while (next < page.height) {
    const { y } = await inTab(tabId, "prepareTile", next, tiles.length === 0);
    if (tiles.length > 0) await new Promise((done) => setTimeout(done, SCREENSHOT_INTERVAL_MS));
    const dataUrl = await screenshotOf(windowId);
    if (!dataUrl) return null;
    const area = await inTab(tabId, "covered");
    tiles.push({ dataUrl, area });
    const reached = y + area.height;
    if (reached <= next) break;
    next = reached;
    if (next >= MAX_IMAGE_SIDE) break;
  }
  const first = tiles[0];
  if (!first) return null;
  const height = Math.min(page.height, Math.max(...tiles.map(({ area }) => area.y + area.height)));
  return stitchTiles(tiles, { x: 0, y: 0, width: first.area.width, height }, MAX_IMAGE_SIDE);
}

function originOf(url: string): string | null {
  try {
    const { origin, protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? origin : null;
  } catch {
    return null;
  }
}

/** Reads files in the page first, then, where the person allowed it, from the extension. */
async function readFiles(tabId: number, urls: string[]): Promise<FetchedFile[]> {
  if (urls.length === 0) return [];
  const files = await inTab(tabId, "fetchFiles", urls);
  const missing = files.filter((file) => file.base64 === null).map((file) => file.url);
  const allowed: string[] = [];
  for (const url of missing) {
    const origin = originOf(url);
    if (origin && (await chrome.permissions.contains({ origins: [`${origin}/*`] }))) {
      allowed.push(url);
    }
  }
  const again = await fetchAll(allowed, (url) => fetchFile(url, { credentials: "omit" }));
  const found = new Map(again.map((file) => [file.url, file]));
  return files.map((file) => found.get(file.url) ?? file);
}

async function snapshotOf(tabId: number): Promise<PageSnapshot> {
  const stylesheets: Record<string, string> = {};
  const unread: string[] = [];
  let page = await inTab(tabId, "snapshot", stylesheets);
  if (page.wantedStylesheets.length > 0) {
    for (const file of await readFiles(tabId, page.wantedStylesheets)) {
      if (file.base64 === null) unread.push(file.url);
      else stylesheets[file.url] = base64ToText(file.base64);
    }
    if (Object.keys(stylesheets).length > 0) page = await inTab(tabId, "snapshot", stylesheets);
  }

  const problems: CaptureProblem[] = [...page.problems];
  const files = new Map(
    (
      await readFiles(
        tabId,
        page.resources.map(({ url }) => url),
      )
    ).map((file) => [file.url, file]),
  );
  let total = 0;
  let overLimit = 0;
  const resources = page.resources.map(({ url, token, kind }) => {
    let base64 = files.get(url)?.base64 ?? null;
    if (base64 === null) {
      unread.push(url);
    } else if (total + base64.length > MAX_TOTAL_BASE64) {
      overLimit += 1;
      base64 = null;
    } else {
      total += base64.length;
    }
    return { token, kind, base64 };
  });
  if (overLimit > 0) {
    problems.push({
      code: "assets_too_large",
      message: `${overLimit} pictures or fonts were left out because the page is over 25 MB.`,
    });
  }
  const blockedOrigins = [...new Set(unread.map(originOf).filter((origin) => origin !== null))];
  return { files: page.files, resources, nodes: page.nodes, problems, blockedOrigins };
}
