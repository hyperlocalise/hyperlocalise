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
  EMPTY_REVIEW_FILTERS,
  groupReviewRows,
  isWhitespaceOnlyChange,
  readReviewState,
  writeReviewState,
  type ReleaseReview,
  type ReleaseReviewChange,
} from "./release-review-model";

function change(overrides: Partial<ReleaseReviewChange>): ReleaseReviewChange {
  return {
    locale: "fr-FR",
    exportPath: "/messages.json",
    key: "greeting",
    keyId: "key_1",
    change: "added",
    before: null,
    after: "Bonjour",
    removalReason: null,
    exclusionReason: null,
    ...overrides,
  };
}

const review = {
  files: [
    { exportPath: "/a.json", sourcePath: "a.json", fileId: "a", added: 1, updated: 0, removed: 0 },
    { exportPath: "/b.json", sourcePath: "b.json", fileId: "b", added: 0, updated: 1, removed: 1 },
  ],
  changes: [
    change({ exportPath: "/b.json", key: "title", change: "updated", before: "A", after: "B" }),
    change({ exportPath: "/a.json", key: "cta", locale: "de-DE", after: "Kaufen" }),
    change({ exportPath: "/b.json", key: "old", change: "removed", before: "Vieux", after: null }),
    change({
      exportPath: "/legacy.json",
      key: "gone",
      change: "removed",
      before: "x",
      after: null,
    }),
  ],
  exclusions: [
    { locale: "fr-FR", exportPath: "/a.json", key: "draft", keyId: "k", reason: "not_approved" },
  ],
} as unknown as ReleaseReview;

describe("groupReviewRows", () => {
  it("groups changes by file in file order, with unknown files last", () => {
    const groups = groupReviewRows(review, EMPTY_REVIEW_FILTERS);
    expect(groups.map((group) => [group.exportPath, group.rows.length])).toEqual([
      ["/a.json", 1],
      ["/b.json", 2],
      ["/legacy.json", 1],
    ]);
  });

  it("filters by locale, change kind and query, and lists exclusions on their own", () => {
    expect(
      groupReviewRows(review, { ...EMPTY_REVIEW_FILTERS, locale: "de-DE" }).flatMap(
        (group) => group.rows,
      ),
    ).toHaveLength(1);
    expect(
      groupReviewRows(review, { ...EMPTY_REVIEW_FILTERS, change: "removed" }).flatMap(
        (group) => group.rows,
      ),
    ).toHaveLength(2);
    expect(
      groupReviewRows(review, { ...EMPTY_REVIEW_FILTERS, query: "VIEUX" }).flatMap(
        (group) => group.rows,
      ),
    ).toHaveLength(1);
    const excluded = groupReviewRows(review, { ...EMPTY_REVIEW_FILTERS, change: "excluded" });
    expect(excluded.flatMap((group) => group.rows.map((row) => row.kind))).toEqual(["excluded"]);
  });
});

describe("review URL state", () => {
  it("round-trips filters and clears them when the review closes", () => {
    const params = new URLSearchParams("tab=distributions");
    writeReviewState(params, "dist_1", { locale: "fr-FR", change: "removed", query: "cta" });
    expect(params.toString()).toBe(
      "tab=distributions&review=dist_1&reviewLocale=fr-FR&reviewChange=removed&reviewQuery=cta",
    );
    expect(readReviewState(params)).toEqual({
      distributionId: "dist_1",
      filters: { locale: "fr-FR", change: "removed", query: "cta" },
    });
    writeReviewState(params, null, EMPTY_REVIEW_FILTERS);
    expect(params.toString()).toBe("tab=distributions");
  });

  it("ignores an unknown change filter", () => {
    expect(readReviewState(new URLSearchParams("review=d&reviewChange=bogus")).filters.change).toBe(
      "all",
    );
  });
});

describe("isWhitespaceOnlyChange", () => {
  it("spots changes that only move surrounding whitespace", () => {
    expect(isWhitespaceOnlyChange(change({ change: "updated", before: "Hi", after: "Hi " }))).toBe(
      true,
    );
    expect(isWhitespaceOnlyChange(change({ change: "updated", before: "Hi", after: "Yo" }))).toBe(
      false,
    );
  });
});
