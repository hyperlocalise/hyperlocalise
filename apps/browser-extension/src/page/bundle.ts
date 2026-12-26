import { createZip, type ZipEntry } from "../../../figma-plugin/src/zip-archive";
import { placeResources } from "../capture/page-capture";
import type { Capture } from "../capture/types";

import type { BuiltPage } from "./build-page";
import type { BundleFile } from "./resources";
import type { CoveredImage } from "./screenshot";

/** go-svc's limits for one bundle. */
export const MAX_BUNDLE_BYTES = 25 * 1024 * 1024;
const MAX_NODES = 5_000;
const MAX_VIEWPORT_SIDE = 10_000;
const MAX_ID_LENGTH = 200;

/** The part of a capture's identity its name gives: the same name updates the same capture. */
export function screenIdOf(name: string): string {
  const slug = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return Array.from(slug).slice(0, MAX_ID_LENGTH).join("").replace(/-+$/, "") || "page";
}

export function bundleFileName(name: string): string {
  return `${screenIdOf(name).slice(0, 80)}.hlpreview.zip`;
}

function clampSide(side: number): number {
  return Math.min(MAX_VIEWPORT_SIDE, Math.max(1, Math.round(side)));
}

/** Zips the reviewed page, in the same format as the bundles CI makes. */
export async function buildBundle(input: {
  capture: Capture;
  page: BuiltPage;
  resources: readonly BundleFile[];
  screenshot: CoveredImage | null;
  name: string;
  locale: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const { capture, page, screenshot } = input;
  if (page.nodes.length > MAX_NODES) {
    throw new Error(`A preview can hold ${MAX_NODES.toLocaleString("en")} strings at most.`);
  }
  const used = new Set(page.tokens);
  const kept = input.resources.filter(({ token }) => used.has(token));
  const files = placeResources(
    page.files,
    Object.fromEntries(kept.map(({ token, path, density }) => [token, { path, density }])),
  );

  const screenshotPath = screenshot ? `screenshot.${screenshot.extension}` : null;
  const manifest = {
    format: "hlpreview",
    version: 1,
    source: { type: "extension", screenId: screenIdOf(input.name), title: input.name },
    locale: input.locale,
    direction: capture.info.direction,
    viewport: {
      width: clampSide(capture.measure.viewport.width),
      height: clampSide(capture.measure.viewport.height),
    },
    ...(screenshotPath ? { screenshot: screenshotPath } : {}),
    nodes: page.nodes,
    capturedAt: capture.capturedAt,
  };
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [
    { path: "manifest.json", bytes: encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`) },
    ...Object.entries(files).map(([path, text]) => ({
      path,
      bytes: encoder.encode(withoutCaptureMarks(text)),
    })),
    ...kept.map(({ path, bytes }) => ({ path, bytes })),
  ];
  if (screenshot && screenshotPath) {
    entries.push({
      path: screenshotPath,
      bytes: new Uint8Array(await screenshot.blob.arrayBuffer()),
    });
  }
  const zip = createZip(entries) as Uint8Array<ArrayBuffer>;
  if (zip.length > MAX_BUNDLE_BYTES) {
    throw new Error("The preview is over 25 MB. Hide pictures or remove parts of the page.");
  }
  return zip;
}

function withoutCaptureMarks(text: string): string {
  return text.replace(/ data-hl-capture-[a-z-]+="[^"]*"/g, "");
}
