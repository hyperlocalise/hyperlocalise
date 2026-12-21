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

export const RELEASES_TABS = [
  "distributions",
  "experiments",
  "audiences",
  "flags",
  "activity",
] as const;

export type ReleasesTab = (typeof RELEASES_TABS)[number];

/** Distributions and Activity belong to this project; Hyperlab resources are shared by the workspace. */
export const RELEASES_TAB_SCOPE = {
  distributions: "project",
  experiments: "workspace",
  audiences: "workspace",
  flags: "workspace",
  activity: "project",
} as const satisfies Record<ReleasesTab, "project" | "workspace">;

export const RELEASES_TAB_SEARCH_PARAM = "tab";
export const RELEASES_PAGE_SIZE = 20;

export function parseReleasesTab(value: string | null | undefined): ReleasesTab {
  return RELEASES_TABS.find((tab) => tab === value) ?? "distributions";
}

export type OtaDistributionFormat = "json" | "android_xml" | "ios_strings";

export type OtaDistributionView = {
  id: string;
  name: string;
  publicHash: string;
  format: OtaDistributionFormat;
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
    releasedAt: string;
    status: string;
    /** The latest release's manifest: what apps get until the next release. */
    published?: { format: OtaDistributionFormat; locales: string[]; files: string[] };
  } | null;
  /** Saved settings that differ from the live release. */
  unreleasedChanges?: OtaUnreleasedChange[];
};

export type OtaUnreleasedChange = "format" | "locales" | "files";

export type DistributionStatus = "live" | "failed" | "draft" | "revoked";

export function distributionStatus(distribution: OtaDistributionView): DistributionStatus {
  if (distribution.revokedAt) {
    return "revoked";
  }
  if (!distribution.latestRelease) {
    return "draft";
  }
  return distribution.latestRelease.status === "success" ? "live" : "failed";
}

export type DistributionStatusFilter = DistributionStatus | "all";
export type DistributionFormatFilter = OtaDistributionFormat | "all";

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
  distributions: readonly OtaDistributionView[],
  filters: DistributionFilters,
): OtaDistributionView[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return distributions.filter((distribution) => {
    if (filters.status !== "all" && distributionStatus(distribution) !== filters.status) {
      return false;
    }
    if (filters.format !== "all" && distribution.format !== filters.format) {
      return false;
    }
    if (!query) {
      return true;
    }
    return [
      distribution.name,
      distribution.publicHash,
      distribution.branchName,
      distribution.destinationName ?? "",
    ].some((value) => value.toLocaleLowerCase().includes(query));
  });
}

export type Page<T> = {
  items: T[];
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
};

/** Clamps `page` (1-based) into range so a shrinking list never shows an empty page. */
export function paginate<T>(items: readonly T[], page: number, pageSize = RELEASES_PAGE_SIZE) {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const startIndex = (current - 1) * pageSize;
  const pageItems = items.slice(startIndex, startIndex + pageSize);
  return {
    items: pageItems,
    page: current,
    pageCount,
    start: total === 0 ? 0 : startIndex + 1,
    end: startIndex + pageItems.length,
    total,
  } satisfies Page<T>;
}

/** Keeps the start and end of a public hash so it stays recognizable in a narrow column. */
export function truncateHash(hash: string, head = 6, tail = 4) {
  if (hash.length <= head + tail + 1) {
    return hash;
  }
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export type ReleaseActivityKind = "created" | "released" | "release_failed" | "revoked";

export type ReleaseActivityEntry = {
  id: string;
  kind: ReleaseActivityKind;
  distributionId: string;
  distributionName: string;
  at: string;
};

/** Newest first. Only the latest release of each distribution is known to this page. */
export function buildReleaseActivity(
  distributions: readonly OtaDistributionView[],
): ReleaseActivityEntry[] {
  const entries: ReleaseActivityEntry[] = [];
  for (const distribution of distributions) {
    const base = { distributionId: distribution.id, distributionName: distribution.name };
    if (distribution.createdAt) {
      entries.push({
        ...base,
        id: `${distribution.id}:created`,
        kind: "created",
        at: distribution.createdAt,
      });
    }
    if (distribution.latestRelease) {
      entries.push({
        ...base,
        id: `${distribution.id}:release`,
        kind: distribution.latestRelease.status === "success" ? "released" : "release_failed",
        at: distribution.latestRelease.releasedAt,
      });
    }
    if (distribution.revokedAt) {
      entries.push({
        ...base,
        id: `${distribution.id}:revoked`,
        kind: "revoked",
        at: distribution.revokedAt,
      });
    }
  }
  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
