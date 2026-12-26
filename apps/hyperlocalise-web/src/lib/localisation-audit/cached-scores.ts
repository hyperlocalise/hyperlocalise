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
import { unstable_cache } from "next/cache";

import {
  listLocalisationAuditLeaderboard,
  listLocalisationAuditScoreCounts,
  localisationAuditStandingFromCounts,
  type LocalisationAuditStanding,
} from "./store";

/**
 * Both queries read every full audit report, and every result page needs both. Their results are
 * the same for all pages, so the pages share them and show new scores a few minutes late.
 */
export const LOCALISATION_AUDIT_SCORES_CACHE_SECONDS = 5 * 60;

const cachedScoreCounts = unstable_cache(
  () => listLocalisationAuditScoreCounts(),
  ["localisation-audit-score-counts"],
  { revalidate: LOCALISATION_AUDIT_SCORES_CACHE_SECONDS },
);

// The cache stores JSON, which would turn `completedAt` into a string, so only what the related
// scores need is kept.
const cachedRelatedScoreEntries = unstable_cache(
  async () =>
    (await listLocalisationAuditLeaderboard()).map(
      ({ domainKey, domainSlug, score, companyName, logoUrl }) => ({
        domainKey,
        domainSlug,
        score,
        companyName,
        logoUrl,
      }),
    ),
  ["localisation-audit-related-score-entries"],
  { revalidate: LOCALISATION_AUDIT_SCORES_CACHE_SECONDS },
);

/** Where a score ranks among public audits, from counts up to a few minutes old. */
export async function getCachedLocalisationAuditStanding(input: {
  score: number;
  methodologyVersion: number;
}): Promise<LocalisationAuditStanding | null> {
  return localisationAuditStandingFromCounts(await cachedScoreCounts(), input);
}

/** Leaderboard entries in rank order, up to a few minutes old. */
export function listCachedLocalisationAuditRelatedScoreEntries() {
  return cachedRelatedScoreEntries();
}
