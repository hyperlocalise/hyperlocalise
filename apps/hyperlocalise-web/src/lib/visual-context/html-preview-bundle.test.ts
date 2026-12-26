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
import { describe, expect, it } from "vite-plus/test";

import { isErr, isOk } from "@/lib/primitives/result/results";

import { readHtmlPreviewBundle, resolveHtmlPreviewPath } from "./html-preview-bundle";

const manifest = {
  format: "hlpreview",
  version: 1,
  source: { type: "html", screenId: "pricing-card", title: "Pricing card" },
  locale: "ar",
  direction: "rtl",
  viewport: { width: 375, height: 667 },
  screenshot: "shot.png",
  nodes: [{ id: "plan-cta", key: "pricing.cta" }],
};

async function zipOf(files: Record<string, string | Uint8Array>) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
}

describe("resolveHtmlPreviewPath", () => {
  it("resolves relative and root-relative references inside the bundle", () => {
    expect(resolveHtmlPreviewPath("icons/arrow.png", "assets")).toBe("assets/icons/arrow.png");
    expect(resolveHtmlPreviewPath("../fonts/a.woff2", "assets/css")).toBe("assets/fonts/a.woff2");
    expect(resolveHtmlPreviewPath("/images/a%20b.png?v=1#x", "assets")).toBe("images/a b.png");
    expect(resolveHtmlPreviewPath("./a.png", "")).toBe("a.png");
  });

  it("refuses anything that is not a plain path inside the bundle", () => {
    for (const raw of [
      "https://evil.example/a.png",
      "//evil.example/a.png",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "../a.png",
      "a\\b.png",
      "#fragment",
      "",
      "%E0%A4%A",
    ]) {
      expect(resolveHtmlPreviewPath(raw, "")).toBeNull();
    }
  });
});

describe("readHtmlPreviewBundle", () => {
  it("reads the manifest and every supported file", async () => {
    const result = await readHtmlPreviewBundle(
      await zipOf({
        "manifest.json": JSON.stringify(manifest),
        "index.html": "<!DOCTYPE html><html><body></body></html>",
        "shot.png": new Uint8Array([1, 2, 3]),
        "fonts/plex.woff2": new Uint8Array([4]),
        "notes.txt": "skipped",
      }),
    );

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.manifest).toMatchObject({
      locale: "ar",
      direction: "rtl",
      screenshot: "shot.png",
      nodes: [{ id: "plan-cta", key: "pricing.cta" }],
    });
    expect([...result.value.files.keys()].sort()).toEqual([
      "fonts/plex.woff2",
      "index.html",
      "manifest.json",
      "shot.png",
    ]);
    expect(result.value.files.get("fonts/plex.woff2")).toMatchObject({
      kind: "font",
      contentType: "font/woff2",
    });
  });

  it("refuses a bundle without a page or with a broken manifest", async () => {
    const noPage = await readHtmlPreviewBundle(
      await zipOf({ "manifest.json": JSON.stringify(manifest) }),
    );
    expect(isErr(noPage) && noPage.error).toEqual({ code: "not_a_bundle" });

    const broken = await readHtmlPreviewBundle(
      await zipOf({ "manifest.json": "{", "index.html": "<html></html>" }),
    );
    expect(isErr(broken) && broken.error).toEqual({ code: "manifest_invalid" });

    const notZip = await readHtmlPreviewBundle(new Blob(["not a zip"]));
    expect(isErr(notZip) && notZip.error).toEqual({ code: "not_a_bundle" });
  });
});
