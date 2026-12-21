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
    sequence?: number;
    releasedAt: string;
    status: string;
    /** The latest release's manifest: what apps get until the next release. */
    published?: { format: OtaDistributionFormat; locales: string[]; files: string[] };
  } | null;
  /** Saved settings that differ from the live release. */
  unreleasedChanges?: OtaUnreleasedChange[];
  /** Where it was served from before a move, a rotation or a revoke, newest first. */
  retiredLocations?: OtaRetiredLocationView[];
};

/** See `OtaRetiredLocationView` in `lib/ota/retired-locations`. */
export type OtaRetiredLocationView = {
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

/** What the Distributions tab has open. In the URL, so other pages can link to a release. */
export type DistributionLocation = {
  distributionId: string | null;
  view: "overview" | "history";
  /** The release compared with the one before it; only within `history`. */
  releaseId: string | null;
};

const DISTRIBUTION_LOCATION_PARAMS = {
  distribution: "distribution",
  view: "view",
  release: "release",
} as const;

/** Opens the Activity tab with one distribution already chosen. */
export const ACTIVITY_DISTRIBUTION_SEARCH_PARAM = "activityDistribution";

export function readDistributionLocation(params: URLSearchParams): DistributionLocation {
  const distributionId = params.get(DISTRIBUTION_LOCATION_PARAMS.distribution) || null;
  const releaseId = params.get(DISTRIBUTION_LOCATION_PARAMS.release) || null;
  if (!distributionId || params.get(DISTRIBUTION_LOCATION_PARAMS.view) !== "history") {
    return { distributionId, view: "overview", releaseId: null };
  }
  return { distributionId, view: "history", releaseId };
}

export function writeDistributionLocation(params: URLSearchParams, location: DistributionLocation) {
  for (const name of Object.values(DISTRIBUTION_LOCATION_PARAMS)) {
    params.delete(name);
  }
  if (!location.distributionId) {
    return;
  }
  params.set(DISTRIBUTION_LOCATION_PARAMS.distribution, location.distributionId);
  if (location.view === "history") {
    params.set(DISTRIBUTION_LOCATION_PARAMS.view, "history");
    if (location.releaseId) {
      params.set(DISTRIBUTION_LOCATION_PARAMS.release, location.releaseId);
    }
  }
}

/** The query string that opens `location` on the Releases page. */
export function distributionLocationSearch(location: DistributionLocation): string {
  const params = new URLSearchParams({ [RELEASES_TAB_SEARCH_PARAM]: "distributions" });
  writeDistributionLocation(params, location);
  return `?${params.toString()}`;
}

/** Whole days in the viewer's time zone, as date inputs give them; "" leaves that side open. */
export type DateRange = { from: string; to: string };

export const EMPTY_DATE_RANGE: DateRange = { from: "", to: "" };

/** The instants a range covers. `to` is the start of the day after, which the API leaves out. */
export function dateRangeWindow(range: DateRange): { from?: string; to?: string } {
  const startOf = (day: string, offset: number) => {
    const [year, month, date] = day.split("-").map(Number);
    if (!year || !month || !date) {
      return undefined;
    }
    const start = new Date(year, month - 1, date + offset);
    return Number.isNaN(start.getTime()) ? undefined : start.toISOString();
  };
  return { from: startOf(range.from, 0), to: startOf(range.to, 1) };
}

/** The calendar day of an instant, as `YYYY-MM-DD` in `timeZone`. */
export function calendarDay(at: string | Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(at));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Groups a newest-first list by calendar day, keeping its order. */
export function groupByDay<T extends { at: string }>(
  entries: readonly T[],
  timeZone: string,
): { day: string; entries: T[] }[] {
  const groups: { day: string; entries: T[] }[] = [];
  for (const entry of entries) {
    const day = calendarDay(entry.at, timeZone);
    const last = groups.at(-1);
    if (last?.day === day) {
      last.entries.push(entry);
    } else {
      groups.push({ day, entries: [entry] });
    }
  }
  return groups;
}
