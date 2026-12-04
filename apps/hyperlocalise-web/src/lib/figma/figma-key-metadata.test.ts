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

import {
  buildFigmaKeyMetadata,
  FIGMA_KEY_METADATA_FIELD,
  isFigmaPluginSourcePath,
  mergeFigmaKeyMetadataIntoEntries,
  parseFigmaKeyMetadata,
} from "./figma-key-metadata";

const segment = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  nodeId: "1:1",
  regionIndex: 0,
  text: "Pay now",
  ...extra,
});

describe("buildFigmaKeyMetadata", () => {
  it("keeps context and limits for keys in the file, and clean labels", () => {
    const metadata = buildFigmaKeyMetadata(
      [
        segment("figma.k.A", { context: " Checkout › Payment ", maxLength: 12.7 }),
        segment("figma.k.B", { context: "dropped" }),
        segment("figma.k.C"),
      ],
      { "figma.k.A": "Pay now", "figma.k.C": "Back" },
      ["checkout", "bad label", "checkout", "release-12"],
    );
    expect(metadata).toEqual({
      entries: { "figma.k.A": { context: "Checkout › Payment", maxLength: 12 } },
      tags: ["checkout", "release-12"],
    });
  });

  it("returns null when there is nothing to keep", () => {
    expect(buildFigmaKeyMetadata([segment("figma.k.A")], { "figma.k.A": "x" })).toBeNull();
  });
});

describe("parseFigmaKeyMetadata", () => {
  it("round-trips through stored file metadata and drops bad values", () => {
    const stored = {
      sourcePath: "figma/files/x/y.json",
      [FIGMA_KEY_METADATA_FIELD]: {
        entries: {
          "figma.k.A": { context: "Home", maxLength: 10 },
          "figma.k.B": { maxLength: -1 },
          "figma.k.C": "nope",
        },
        tags: ["ok", 3, "not ok"],
      },
    };
    expect(parseFigmaKeyMetadata(stored)).toEqual({
      entries: { "figma.k.A": { context: "Home", maxLength: 10 } },
      tags: ["ok"],
    });
    expect(parseFigmaKeyMetadata({})).toBeNull();
    expect(parseFigmaKeyMetadata(null)).toBeNull();
  });
});

describe("mergeFigmaKeyMetadataIntoEntries", () => {
  it("fills context and limits the file did not carry", () => {
    const entries = [
      { key: "figma.k.A", text: "Pay now", context: null, type: "string" },
      { key: "figma.k.B", text: "Back", context: "From file", type: "string", maxLength: 5 },
    ];
    expect(
      mergeFigmaKeyMetadataIntoEntries(entries, {
        entries: {
          "figma.k.A": { context: "Checkout", maxLength: 12 },
          "figma.k.B": { context: "Ignored", maxLength: 99 },
        },
        tags: [],
      }),
    ).toEqual([
      { key: "figma.k.A", text: "Pay now", context: "Checkout", type: "string", maxLength: 12 },
      entries[1],
    ]);
  });

  it("matches only plugin upload paths", () => {
    expect(isFigmaPluginSourcePath("figma/files/a/b.json")).toBe(true);
    expect(isFigmaPluginSourcePath("src/figma/files.json")).toBe(false);
  });
});
