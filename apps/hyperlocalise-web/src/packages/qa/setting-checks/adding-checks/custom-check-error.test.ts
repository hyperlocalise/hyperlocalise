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

import { qaCustomCheckError } from "./custom-check-error";

describe("qaCustomCheckError", () => {
  it("reads plain text literally", () => {
    expect(qaCustomCheckError({ kind: "forbidden", pattern: "(" })).toBeNull();
  });

  it("refuses expressions that go-svc cannot run", () => {
    const rule = { kind: "forbidden" as const, regex: true };
    expect(qaCustomCheckError({ ...rule, pattern: "\\bcheap\\b" })).toBeNull();
    expect(qaCustomCheckError({ ...rule, pattern: "(" })).toBe("pattern_invalid");
    expect(qaCustomCheckError({ ...rule, pattern: "a(?=b)" })).toBe("pattern_invalid");
    expect(qaCustomCheckError({ ...rule, pattern: "a", sourcePattern: "[" })).toBe(
      "source_invalid",
    );
  });

  it("refuses a forbidden expression that matches empty text", () => {
    expect(qaCustomCheckError({ kind: "forbidden", regex: true, pattern: "a*" })).toBe(
      "pattern_matches_empty",
    );
    expect(qaCustomCheckError({ kind: "required", regex: true, pattern: "a*" })).toBeNull();
  });
});
