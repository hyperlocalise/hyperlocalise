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
import JSZip from "jszip";

import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";
import {
  parsePreviewBundleManifest,
  PREVIEW_BUNDLE_MAX_BYTES,
  type PreviewBundleManifest,
} from "@/lib/visual-context/preview-bundle-manifest";

/**
 * A sanitized HTML preview bundle, unpacked in the browser for the Content Editor. go-svc
 * validated and rewrote it when it was uploaded (see the portable HTML preview bundles ADR);
 * the renderer still treats every file as untrusted.
 */

/** go-svc's expanded-size limit for a bundle. */
export const HTML_PREVIEW_MAX_EXPANDED_BYTES = 50 * 1024 * 1024;
/** go-svc's entry limit for a bundle. */
export const HTML_PREVIEW_MAX_ENTRIES = 2000;

export type HtmlPreviewFileKind = "html" | "css" | "image" | "font" | "json";

const FILE_TYPES: Record<string, { kind: HtmlPreviewFileKind; contentType: string }> = {
  html: { kind: "html", contentType: "text/html" },
  htm: { kind: "html", contentType: "text/html" },
  css: { kind: "css", contentType: "text/css" },
  json: { kind: "json", contentType: "application/json" },
  png: { kind: "image", contentType: "image/png" },
  jpg: { kind: "image", contentType: "image/jpeg" },
  jpeg: { kind: "image", contentType: "image/jpeg" },
  gif: { kind: "image", contentType: "image/gif" },
  webp: { kind: "image", contentType: "image/webp" },
  avif: { kind: "image", contentType: "image/avif" },
  woff: { kind: "font", contentType: "font/woff" },
  woff2: { kind: "font", contentType: "font/woff2" },
  ttf: { kind: "font", contentType: "font/ttf" },
  otf: { kind: "font", contentType: "font/otf" },
};

export type HtmlPreviewFile = {
  path: string;
  kind: HtmlPreviewFileKind;
  contentType: string;
  bytes: Uint8Array;
};

export type HtmlPreviewBundle = {
  manifest: PreviewBundleManifest;
  /** Files by archive path, `manifest.json` and `index.html` included. */
  files: ReadonlyMap<string, HtmlPreviewFile>;
};

export type HtmlPreviewBundleError =
  | { code: "too_large" }
  | { code: "not_a_bundle" }
  | { code: "manifest_invalid" };

/** The kind and content type a file is served as, from its extension. */
export function htmlPreviewFileType(path: string) {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return path.includes(".") ? (FILE_TYPES[extension] ?? null) : null;
}

/** The directory relative URLs in a file resolve against, "" for the root. */
export function htmlPreviewDirOf(path: string) {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/**
 * The archive path a URL in a bundle file names, or null when it is not a plain relative
 * reference to a path inside the archive: a scheme, a host, a backslash or a path that
 * leaves the bundle. Query and fragment are ignored.
 */
export function resolveHtmlPreviewPath(raw: string, baseDir: string): string | null {
  // Browsers drop tabs and newlines anywhere in a URL and trim surrounding spaces.
  const cleaned = raw.replace(/[\t\n\r]/g, "").trim();
  if (
    !cleaned ||
    cleaned.startsWith("#") ||
    /^[a-z][a-z0-9+.-]*:/i.test(cleaned) ||
    cleaned.startsWith("//") ||
    cleaned.includes("\\")
  ) {
    return null;
  }
  const pathPart = cleaned.split(/[?#]/, 1)[0] ?? "";
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    return null;
  }
  const segments = decoded.startsWith("/") ? [] : baseDir ? baseDir.split("/").filter(Boolean) : [];
  for (const segment of decoded.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return null;
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments.length > 0 ? segments.join("/") : null;
}

/**
 * Unpacks a sanitized bundle. Sizes are counted while reading, as go-svc does, so a bundle
 * that grew in storage cannot exhaust the browser.
 */
export async function readHtmlPreviewBundle(
  bundle: Blob,
): Promise<Result<HtmlPreviewBundle, HtmlPreviewBundleError>> {
  if (bundle.size > PREVIEW_BUNDLE_MAX_BYTES) return err({ code: "too_large" });
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await bundle.arrayBuffer());
  } catch {
    return err({ code: "not_a_bundle" });
  }
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > HTML_PREVIEW_MAX_ENTRIES) return err({ code: "too_large" });

  const files = new Map<string, HtmlPreviewFile>();
  let expanded = 0;
  for (const entry of entries) {
    const path = resolveHtmlPreviewPath(entry.name, "");
    const type = htmlPreviewFileType(entry.name);
    // The sanitized copy holds only supported files at clean paths; skip anything else.
    if (!path || path !== entry.name || !type) continue;
    let bytes: Uint8Array;
    try {
      bytes = await entry.async("uint8array");
    } catch {
      return err({ code: "not_a_bundle" });
    }
    expanded += bytes.byteLength;
    if (expanded > HTML_PREVIEW_MAX_EXPANDED_BYTES) return err({ code: "too_large" });
    files.set(path, { path, kind: type.kind, contentType: type.contentType, bytes });
  }

  const manifestFile = files.get("manifest.json");
  if (!manifestFile || !files.has("index.html")) return err({ code: "not_a_bundle" });
  const raw = safeJsonParse(new TextDecoder().decode(manifestFile.bytes));
  if (isErr(raw)) return err({ code: "manifest_invalid" });
  const manifest = parsePreviewBundleManifest(raw.value);
  return manifest ? ok({ manifest, files }) : err({ code: "manifest_invalid" });
}
