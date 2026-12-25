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

import { describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import {
  approveKeyPluralForms,
  groupSideBySidePluralForms,
  keyPluralFormsOf,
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

describe("keyPluralFormsOf", () => {
  const segments = [
    segment("title"),
    form("other", "other"),
    form("one", "one"),
    form("few", "few"),
    segment("footer"),
  ];

  it("finds every form of the plural a form belongs to, in CLDR order", () => {
    expect(keyPluralFormsOf(segments, "few")?.map((entry) => entry.id)).toEqual([
      "one",
      "few",
      "other",
    ]);
  });

  it("is undefined for an ordinary string, a lone form or an unknown ID", () => {
    expect(keyPluralFormsOf(segments, "title")).toBeUndefined();
    expect(keyPluralFormsOf([form("one", "one"), segment("x")], "one")).toBeUndefined();
    expect(keyPluralFormsOf(segments, "missing")).toBeUndefined();
  });
});

describe("approveKeyPluralForms", () => {
  it("moves to the first empty form instead of approving", () => {
    const actions = { focus: vi.fn(), approve: vi.fn() };
    const approved = approveKeyPluralForms(
      [
        { ...form("one", "one"), targetText: "plik" },
        form("few", "few"),
        { ...form("other", "other"), targetText: "pliku" },
      ],
      actions,
    );
    expect(approved).toBe(false);
    expect(actions.focus).toHaveBeenCalledWith("few");
    expect(actions.approve).not.toHaveBeenCalled();
  });

  it("approves every pending form, selecting the last one", () => {
    const actions = { focus: vi.fn(), approve: vi.fn() };
    approveKeyPluralForms(
      [
        { ...form("one", "one"), targetText: "plik", status: "reviewed" },
        { ...form("few", "few"), targetText: "pliki" },
        { ...form("other", "other"), targetText: "pliku" },
      ],
      actions,
    );
    expect(actions.focus).toHaveBeenCalledWith("other");
    expect(actions.approve.mock.calls.map(([id]) => id)).toEqual(["few", "other"]);
  });
});
