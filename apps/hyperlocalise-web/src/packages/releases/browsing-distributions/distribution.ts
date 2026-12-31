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
import { matchesWords } from "@/components/ui/search-match-ranges";

export type DistributionFormat = "json" | "android_xml" | "ios_strings";

export type Distribution = {
  id: string;
  name: string;
  publicHash: string;
  format: DistributionFormat;
  branchName: string;
  fileIds: string[];
  locales: string[];
  destinationId: string | null;
  destinationName: string | null;
  manifestUrl: string | null;
  revokedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
  latestRelease: {
    sequence?: number;
    releasedAt: string;
    status: string;
    /** The latest release's manifest: what apps get until the next release. */
    published?: { format: DistributionFormat; locales: string[]; files: string[] };
  } | null;
  /** Saved settings that differ from the live release. */
  unreleasedChanges?: UnreleasedChange[];
  /** Where it was served from before a move, a rotation or a revoke, newest first. */
  retiredLocations?: RetiredLocation[];
};

/** See `RetiredLocation` in `lib/ota/retired-locations`. */
export type RetiredLocation = {
  id: string;
  hosted: boolean;
  destinationName: string | null;
  bucket: string | null;
  publicHash: string;
  manifestUrl: string;
  reason: "moved" | "rotated" | "revoked";
  retiredAt: string;
  /** Null while files may still be there. */
  cleanedAt: string | null;
  /** The saved connection is gone, so only the bucket's owner can delete what is left. */
  connectionRemoved: boolean;
};

export type UnreleasedChange = "format" | "locales" | "files" | "languageMapping";

export type DistributionStatus = "live" | "failed" | "draft" | "revoked";

export function distributionStatus(distribution: Distribution): DistributionStatus {
  if (distribution.revokedAt) {
    return "revoked";
  }
  if (!distribution.latestRelease) {
    return "draft";
  }
  return distribution.latestRelease.status === "success" ? "live" : "failed";
}

export type DistributionStatusFilter = DistributionStatus | "all";
export type DistributionFormatFilter = DistributionFormat | "all";

export type DistributionFilters = {
  query: string;
  status: DistributionStatusFilter;
  format: DistributionFormatFilter;
};

export const EMPTY_DISTRIBUTION_FILTERS: DistributionFilters = {
  query: "",
  status: "all",
  format: "all",
};

export function filterDistributions(
  distributions: readonly Distribution[],
  filters: DistributionFilters,
): Distribution[] {
  return distributions.filter((distribution) => {
    if (filters.status !== "all" && distributionStatus(distribution) !== filters.status) {
      return false;
    }
    if (filters.format !== "all" && distribution.format !== filters.format) {
      return false;
    }
    return matchesWords(filters.query, [
      distribution.name,
      distribution.publicHash,
      distribution.branchName,
      distribution.destinationName,
    ]);
  });
}

/** Keeps the start and end of a public hash so it stays recognizable in a narrow column. */
export function truncateHash(hash: string, head = 6, tail = 4) {
  if (hash.length <= head + tail + 1) {
    return hash;
  }
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export type DistributionFile = { id: string; sourcePath: string; branchName: string };
export type DistributionBranch = { name: string; title: string | null };
export type DistributionDestination = {
  id: string;
  name: string;
  publicBaseUrl: string;
  bucket: string;
  region: string;
};

/** Whether settings changed that apps get only after the next release. */
export function hasUnreleasedChanges(distribution: Distribution): boolean {
  return (
    distributionStatus(distribution) !== "revoked" &&
    (distribution.unreleasedChanges?.length ?? 0) > 0
  );
}
