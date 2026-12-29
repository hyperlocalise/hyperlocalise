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
import type { ReleaseReview } from "./release-review";

const NOTHING_LEFT_OUT = {
  untranslated: 0,
  not_approved: 0,
  waiting_for_reviews: 0,
  source_outdated: 0,
};

function locale(
  code: string,
  overrides: Partial<ReleaseReview["locales"][number]> = {},
): ReleaseReview["locales"][number] {
  return {
    locale: code,
    isSource: false,
    publishedEntries: 1284,
    added: 0,
    updated: 0,
    removed: 0,
    empty: false,
    emptied: false,
    removedFromRelease: false,
    excluded: NOTHING_LEFT_OUT,
    ...overrides,
  };
}

/** What the next release changes: 4 new, 14 changed, 1 removed, and 37 strings that stay out. */
export const nextReleaseFixture: Pick<ReleaseReview, "totals" | "locales"> = {
  totals: {
    publishedFiles: 2,
    publishedEntries: 5139,
    added: 4,
    updated: 14,
    removed: 1,
    lostApproval: 0,
    excludedNeverPublished: 37,
  },
  locales: [
    locale("en-US", { isSource: true, added: 4 }),
    locale("fr-FR", { updated: 11 }),
    locale("es-ES", { updated: 3, excluded: { ...NOTHING_LEFT_OUT, waiting_for_reviews: 6 } }),
    locale("ja-JP", {
      removed: 1,
      excluded: { ...NOTHING_LEFT_OUT, not_approved: 19, untranslated: 12 },
    }),
  ],
};
