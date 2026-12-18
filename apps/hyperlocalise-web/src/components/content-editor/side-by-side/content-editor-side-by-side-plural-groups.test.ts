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

import type { ContentEditorSegment } from "@/components/content-editor/shared/types";

import {
  groupSideBySidePluralForms,
  sideBySideListItemSegmentIds,
} from "./content-editor-side-by-side-plural-groups";

function segment(id: string, extra: Partial<ContentEditorSegment> = {}) {
  return {
    id,
    key: id,
    sourceText: id,
    targetText: "",
    targetLocale: "pl-PL",
    status: "pending",
    ...extra,
  } as ContentEditorSegment;
}

function form(id: string, category: string, base = "files") {
  return segment(id, { key: `${base}.${category}`, pluralBase: base, pluralCategory: category });
}

describe("groupSideBySidePluralForms", () => {
  it("joins neighbouring forms of one plural into a row in CLDR order", () => {
    const items = groupSideBySidePluralForms([
      segment("title"),
      form("other", "other"),
      form("one", "one"),
      form("few", "few"),
      segment("footer"),
    ]);
    expect(items.map(sideBySideListItemSegmentIds)).toEqual([
      ["title"],
      ["one", "few", "other"],
      ["footer"],
    ]);
    expect(items[1].segment.id).toBe("one");
  });

  it("keeps a lone form and separate plurals in rows of their own", () => {
    const items = groupSideBySidePluralForms([
      form("a-one", "one", "a"),
      segment("between"),
      form("a-other", "other", "a"),
      form("b-one", "one", "b"),
      form("b-other", "other", "b"),
    ]);
    expect(items.map(sideBySideListItemSegmentIds)).toEqual([
      ["a-one"],
      ["between"],
      ["a-other"],
      ["b-one", "b-other"],
    ]);
    expect(items[0].pluralForms).toBeUndefined();
  });

  it("does not join forms from different files", () => {
    const items = groupSideBySidePluralForms([
      { ...form("one", "one"), sourcePath: "a.xml" },
      { ...form("other", "other"), sourcePath: "b.xml" },
    ]);
    expect(items).toHaveLength(2);
  });
});
