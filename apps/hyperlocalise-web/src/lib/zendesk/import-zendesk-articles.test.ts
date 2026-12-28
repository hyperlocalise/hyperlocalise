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

import { sectionsInScope } from "./import-zendesk-articles";

const sections = [
  { id: "orders", parentSectionId: null },
  { id: "refunds", parentSectionId: "orders" },
  { id: "late-refunds", parentSectionId: "refunds" },
  { id: "account", parentSectionId: null },
];

const scope = (sectionIds: string[], among = sections) => {
  const { withArticles, named } = sectionsInScope(among, sectionIds);
  return { withArticles: [...withArticles], named: [...named].toSorted() };
};

describe("sectionsInScope", () => {
  it("takes every section when none is chosen", () => {
    expect(scope([]).withArticles).toEqual(["orders", "refunds", "late-refunds", "account"]);
  });

  it("takes what is inside a chosen section, and the names of those above it", () => {
    expect(scope(["refunds"])).toEqual({
      withArticles: ["refunds", "late-refunds"],
      named: ["late-refunds", "orders", "refunds"],
    });
  });

  it("ends on sections that sit in each other, and ignores deleted ones", () => {
    const loop = [
      { id: "a", parentSectionId: "b" },
      { id: "b", parentSectionId: "a" },
    ];
    expect(scope(["a", "gone"], loop).withArticles).toEqual(["a", "b"]);
  });
});
