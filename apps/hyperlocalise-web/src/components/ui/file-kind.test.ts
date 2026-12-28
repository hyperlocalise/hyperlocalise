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

import { getSupportedSourceUploadAccept } from "@/lib/translation/file-formats";

import { fileKindOf } from "./file-kind";

describe("fileKindOf", () => {
  it("knows every file the app can translate", () => {
    const extensions = getSupportedSourceUploadAccept()
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.startsWith("."));
    expect(extensions.length).toBeGreaterThan(30);
    expect(extensions.filter((extension) => fileKindOf(`a${extension}`) === "other")).toEqual([]);
  });

  it("reads the last extension, in any case", () => {
    expect(fileKindOf("legal/v1.2/Contract.final.DOCX")).toBe("document");
    expect(fileKindOf("slides.pptx/notes")).toBe("other");
  });

  it("uses the platform's format when the name says nothing", () => {
    expect(fileKindOf("Home page", "json")).toBe("text");
    expect(fileKindOf("Home page", null)).toBe("other");
  });
});
