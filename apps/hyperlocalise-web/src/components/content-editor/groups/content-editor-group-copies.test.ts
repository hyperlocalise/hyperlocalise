/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import type { CatGroupOccurrence } from "@/lib/go-svc/go-svc-cat-groups.types";

import {
  copyCharacterLimit,
  flattenCatGroupCopies,
  groupCopiesByContextNote,
  strictestMaxLength,
} from "./content-editor-group-copies";

const copy = (id: string, key: string, extra: Partial<CatGroupOccurrence> = {}) => ({
  id,
  key,
  sourcePath: "a.json",
  isLocked: false,
  ...extra,
});

describe("flattenCatGroupCopies", () => {
  it("lists every copy across variants by file then key", () => {
    const copies = flattenCatGroupCopies([
      { text: "A", isApproved: false, occurrences: [copy("2", "z", { sourcePath: "b.json" })] },
      { text: "", isApproved: false, occurrences: [copy("1", "y"), copy("3", "x")] },
    ]);
    expect(copies.map((c) => c.id)).toEqual(["3", "1", "2"]);
  });
});

describe("groupCopiesByContextNote", () => {
  it("shows copies with the same note once", () => {
    const groups = groupCopiesByContextNote([
      copy("1", "header.cta", { context: "Header button" }),
      copy("2", "footer.cta", { context: "Footer link" }),
      copy("3", "nav.cta", { context: " Header button " }),
    ]);
    expect(groups).toEqual([
      {
        note: "Header button",
        copies: [expect.objectContaining({ id: "1" }), expect.objectContaining({ id: "3" })],
      },
      { note: "Footer link", copies: [expect.objectContaining({ id: "2" })] },
    ]);
  });

  it("puts copies without a note last", () => {
    const groups = groupCopiesByContextNote([
      copy("1", "a", { context: null }),
      copy("2", "b", { context: "  " }),
      copy("3", "c", { context: "Note" }),
    ]);
    expect(groups.map((group) => [group.note, group.copies.length])).toEqual([
      ["Note", 1],
      [null, 2],
    ]);
  });

  it("keeps one group when every copy shares a note", () => {
    expect(groupCopiesByContextNote([copy("1", "a"), copy("2", "b")])).toHaveLength(1);
  });
});

describe("copyCharacterLimit", () => {
  it("ignores missing and non-positive limits", () => {
    expect(copyCharacterLimit(copy("1", "a", { maxLength: 12 }))).toBe(12);
    expect(copyCharacterLimit(copy("1", "a", { maxLength: 0 }))).toBeUndefined();
    expect(copyCharacterLimit(copy("1", "a"))).toBeUndefined();
  });
});

describe("strictestMaxLength", () => {
  it("takes the smallest limit there is", () => {
    expect(strictestMaxLength(14, 8)).toBe(8);
    expect(strictestMaxLength(8, 14)).toBe(8);
    expect(strictestMaxLength(undefined, 8)).toBe(8);
    expect(strictestMaxLength(14, undefined)).toBe(14);
  });

  it("ignores missing and non-positive limits", () => {
    expect(strictestMaxLength(0, null)).toBeUndefined();
    expect(strictestMaxLength(-1, 8)).toBe(8);
  });
});
