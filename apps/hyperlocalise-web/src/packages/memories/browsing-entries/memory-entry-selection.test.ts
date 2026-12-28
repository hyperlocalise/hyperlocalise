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

import { selectedMemoryEntries } from "./memory-entry-selection";

const entry = (id: string) => ({
  id,
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  sourceText: "Checkout",
  targetText: "Paiement",
  provenance: "manual",
  reviewStatus: "approved",
  version: 1,
  updatedAt: "2026-06-05T09:30:00.000Z",
  createdByUserId: null,
  importBatchId: null,
});
const page = [entry("a"), entry("b")];

describe("selectedMemoryEntries", () => {
  it("counts only the entries that are still on the page", () => {
    const chosen = selectedMemoryEntries(
      { selectedEntryIds: ["a", "gone"], allMatchingSelected: false },
      page,
      10,
    );
    expect(chosen).toMatchObject({ count: 1, isPageSelected: false, isEveryMatch: false });
    expect(chosen.entries.map(({ id }) => id)).toEqual(["a"]);
  });

  it("counts every match once the page and the rest are selected", () => {
    expect(
      selectedMemoryEntries({ selectedEntryIds: ["a", "b"], allMatchingSelected: true }, page, 10),
    ).toMatchObject({ count: 10, isPageSelected: true, isEveryMatch: true });
  });

  it("falls back to the page when one of its entries is not selected", () => {
    expect(
      selectedMemoryEntries({ selectedEntryIds: ["a"], allMatchingSelected: true }, page, 10),
    ).toMatchObject({ count: 1, isEveryMatch: false });
  });

  it("selects nothing on an empty page", () => {
    expect(
      selectedMemoryEntries({ selectedEntryIds: [], allMatchingSelected: true }, [], 0),
    ).toMatchObject({ count: 0, isPageSelected: false, isEveryMatch: false });
  });
});
