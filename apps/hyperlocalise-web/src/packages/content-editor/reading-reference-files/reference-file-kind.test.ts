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
import { describe, expect, it } from "vite-plus/test";

import { referenceFileViewer } from "./reference-file-kind";

describe("referenceFileViewer", () => {
  it.each([
    ["Brief.PDF", "pdf"],
    ["checkout.v2.png", "image"],
    ["tour.mp4", "video"],
    ["brief.docx", "office"],
    ["terms.xlsx", "office"],
    ["deck.pptx", "office"],
    ["tone.md", "markdown"],
    ["notes.txt", "text"],
    ["terms.csv", "text"],
    ["en.json", "text"],
  ])("shows %s as %s", (filename, type) => {
    expect(referenceFileViewer(filename)?.type).toBe(type);
  });

  it.each(["old.doc", "archive.zip", "page.html", "LICENSE", "constructor", "font.toString"])(
    "only offers %s as a download",
    (filename) => {
      expect(referenceFileViewer(filename)).toBeNull();
    },
  );
});
