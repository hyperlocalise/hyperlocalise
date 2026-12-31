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
function jsonText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function httpUrl(value: string | null | undefined): string | null {
  const candidate = jsonText(value);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

export type LocalisationAuditLeaderboardEntry = {
  rank: number;
  domainKey: string;
  domainSlug: string;
  score: number;
  companyName: string | null;
  logoUrl: string | null;
  /** Scoring rules the score was produced under. Rank is by score only. */
  methodologyVersion: number;
};

/** Ranks entries that are sorted best first, and cleans what the audited sites said of themselves. */
export function rankLocalisationAuditLeaderboard(
  entries: readonly Omit<LocalisationAuditLeaderboardEntry, "rank">[],
): LocalisationAuditLeaderboardEntry[] {
  return entries.map((entry, index) => ({
    rank: index + 1,
    domainKey: entry.domainKey,
    domainSlug: entry.domainSlug,
    score: entry.score,
    companyName: jsonText(entry.companyName),
    logoUrl: httpUrl(entry.logoUrl),
    methodologyVersion: Number(entry.methodologyVersion),
  }));
}

export type LocalisationAuditStanding = {
  rank: number;
  total: number;
  score: number;
  /** Public audits with a strictly lower score. */
  ahead: number;
  averageScore: number | null;
};

export type LocalisationAuditScoreCount = {
  methodologyVersion: number;
  score: number;
  /** Public audits with this score under this methodology. */
  audits: number;
};

/** Rank among publishable teaser scores produced under the same methodology. */
export function localisationAuditStandingFromCounts(
  counts: readonly LocalisationAuditScoreCount[],
  input: { score: number; methodologyVersion: number },
): LocalisationAuditStanding | null {
  let total = 0;
  let sum = 0;
  let better = 0;
  let ahead = 0;
  for (const { methodologyVersion, score, audits } of counts) {
    if (methodologyVersion !== input.methodologyVersion) continue;
    total += audits;
    sum += score * audits;
    if (score > input.score) better += audits;
    if (score < input.score) ahead += audits;
  }
  if (total === 0) return null;

  const rank = better + 1;
  return {
    rank,
    // Cached counts may not include an audit that has just finished, so never show "314 of 313".
    total: Math.max(total, rank),
    score: input.score,
    ahead,
    averageScore: Math.round(sum / total),
  };
}
