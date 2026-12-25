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
import type { ComparedReleases, ReleaseHistoryPage, ReleaseSummary } from "./release-comparisons";

export const ADA = { id: "user_1", name: "Ada Lovelace" };
export const GRACE = { id: "user_2", name: "Grace Hopper" };

export const releaseFixture = (
  sequence: number,
  overrides: Partial<ReleaseSummary> = {},
): ReleaseSummary => ({
  id: `release_${sequence}`,
  sequence,
  status: "success",
  releasedAt: new Date(Date.UTC(2026, 10, sequence, 9, 30)).toISOString(),
  publishedBy: sequence % 2 === 0 ? ADA : GRACE,
  changes: { added: 4, updated: 14, removed: 0, localesChanged: 3, localesTotal: 6 },
  isLive: sequence === 24,
  ...overrides,
});

/** The oldest three were published before the counts were recorded. */
export const historyFixture: ReleaseHistoryPage = {
  releases: Array.from({ length: 20 }, (_, index) =>
    releaseFixture(24 - index, index > 16 ? { changes: null, publishedBy: null } : {}),
  ),
  total: 24,
  nextCursor: 5,
  publishers: [ADA, GRACE],
};

export const comparisonFixture: ComparedReleases = {
  release: releaseFixture(24),
  previous: releaseFixture(23),
  missingSequences: [],
  diff: {
    format: "json",
    previousFormat: "json",
    totals: { added: 1, updated: 2, removed: 1 },
    locales: [
      { locale: "fr-FR", changes: 3 },
      { locale: "ar", changes: 1 },
    ],
    files: [
      { exportPath: "/checkout.json", changes: 3 },
      { exportPath: "/home.json", changes: 1 },
    ],
    changes: [
      {
        locale: "fr-FR",
        exportPath: "/checkout.json",
        key: "checkout.pay",
        change: "updated",
        before: "Payer",
        after: "Payer maintenant",
      },
      {
        locale: "ar",
        exportPath: "/checkout.json",
        key: "checkout.pay",
        change: "updated",
        before: "ادفع",
        after: "ادفع الآن",
      },
      {
        locale: "fr-FR",
        exportPath: "/checkout.json",
        key: "checkout.gift",
        change: "added",
        before: null,
        after: "Ajouter un message cadeau",
      },
      {
        locale: "fr-FR",
        exportPath: "/home.json",
        key: "home.banner",
        change: "removed",
        before: "Soldes d’été",
        after: null,
      },
    ],
    changesTruncated: false,
  },
};
