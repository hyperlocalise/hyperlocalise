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

import { EMPTY_REVIEW_FILTERS } from "@/packages/releases/reviewing-releases/release-review";

import { readReviewState, writeReviewState } from "./release-review-location";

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
