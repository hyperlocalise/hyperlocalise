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

import { memoryEntryContextKey } from "./memory-entry-context";

describe("memoryEntryContextKey", () => {
  it("hashes the key and context note as the database and go-svc do", () => {
    // The same vector as memoryinterchange.ContextKey in Go.
    expect(memoryEntryContextKey({ segmentKey: "key", context: "note" })).toBe(
      "fabf8fad3edc70801b4116653fe2dd15",
    );
  });

  it("is empty for a unit with neither key nor context", () => {
    expect(memoryEntryContextKey(null)).toBe("");
    expect(memoryEntryContextKey({ segmentKey: "", context: null })).toBe("");
  });

  it("tells two senses of a homograph apart", () => {
    expect(memoryEntryContextKey({ segmentKey: "dialog.close", context: "Button" })).not.toBe(
      memoryEntryContextKey({ segmentKey: "distance.close", context: "Adjective" }),
    );
  });
});
