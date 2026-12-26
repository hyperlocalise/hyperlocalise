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
/**
 * HTML preview bundles (`.hlpreview.zip`), as the CLI or a person makes them: a manifest that names
 * the string each marked element shows, and the page.
 */
import JSZip from "jszip";

import type { UploadFile } from "./screenshot-fixture";

/**
 * An element of the page: its node ID, the key of its string, the text it was captured with, and
 * the string's file when the capture names it.
 */
export type PreviewNode = { id: string; key: string; text: string; sourcePath?: string };

export type PreviewBundle = {
  screenId: string;
  title: string;
  /** What captured the page: a person's own HTML unless it says so. */
  source?: "html" | "storybook";
  nodes: readonly PreviewNode[];
  locale?: string;
  viewport?: { width: number; height: number };
  /** Changes the page's HTML, for a bundle that must be refused. */
  editHtml?: (html: string) => string;
};

/** A page with one paragraph for each node, zipped with its manifest. */
export async function previewBundle({
  screenId,
  title,
  source = "html",
  nodes,
  locale = "en-US",
  viewport = { width: 320, height: 480 },
  editHtml = (html) => html,
}: PreviewBundle): Promise<UploadFile> {
  const manifest = {
    format: "hlpreview",
    version: 1,
    source: { type: source, screenId, title },
    locale,
    direction: "ltr",
    viewport,
    nodes: nodes.map(({ id, key, sourcePath }) => ({ id, key, sourcePath })),
  };
  const body = nodes.map(({ id, text }) => `<p data-hl-node="${id}">${text}</p>`).join("\n");
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify(manifest));
  zip.file(
    "index.html",
    editHtml(`<!DOCTYPE html>\n<html lang="${locale}"><body>\n${body}\n</body></html>`),
  );
  return {
    name: `${screenId}.hlpreview.zip`,
    mimeType: "application/zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  };
}
