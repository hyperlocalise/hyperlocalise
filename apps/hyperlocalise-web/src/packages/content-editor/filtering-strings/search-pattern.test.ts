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

import { isSearchPattern, stringSearchMatcher } from "./search-pattern";

function found(search: string, options: Parameters<typeof stringSearchMatcher>[1], text: string) {
  return stringSearchMatcher(
    search,
    options,
  )?.(text).map(({ start, end }) => text.slice(start, end));
}

describe("stringSearchMatcher", () => {
  it("takes the search as text unless it is a regular expression", () => {
    expect(found("a.c", {}, "abc A.C")).toEqual(["A.C"]);
    expect(found("a.c", { regex: true }, "abc A.C")).toEqual(["abc", "A.C"]);
  });

  it("keeps only the whole words of a regular expression", () => {
    expect(found("fil\\w", { regex: true, wholeWord: true }, "file files 😀film")).toEqual([
      "file",
      "film",
    ]);
  });

  it("marks nothing for an empty match or an unfinished expression", () => {
    expect(found("x*", { regex: true }, "abc")).toEqual([]);
    expect(stringSearchMatcher("(", { regex: true })).toBeNull();
    expect(stringSearchMatcher(" ")).toBeNull();
  });
});

describe("isSearchPattern", () => {
  it("takes the largest single repeat, and not the many that go-svc refuses", () => {
    expect(isSearchPattern("^.{0,1000}$")).toBe(true);
    expect(isSearchPattern(".{0,999}".repeat(32))).toBe(false);
  });
});
