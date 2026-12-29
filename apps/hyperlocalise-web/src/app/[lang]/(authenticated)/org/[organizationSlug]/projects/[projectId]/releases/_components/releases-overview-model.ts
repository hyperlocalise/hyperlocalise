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

export const RELEASES_TAB_SEARCH_PARAM = "tab";

export function parseReleasesTab(value: string | null | undefined): ReleasesTab {
  return RELEASES_TABS.find((tab) => tab === value) ?? "distributions";
}

/** What the list of distributions has open. In the URL, so other pages can link to a release. */
export type DistributionLocation = {
  distributionId: string | null;
  /** `overview` is the page of the distribution, and the others are pages under it. */
  view: "overview" | "history" | "mapping" | "integration";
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
  const view = params.get(DISTRIBUTION_LOCATION_PARAMS.view);
  if (distributionId && view === "history" && releaseId) {
    return { distributionId, view, releaseId };
  }
  if (distributionId && (view === "mapping" || view === "integration")) {
    return { distributionId, view, releaseId: null };
  }
  // Also for old links to the history and the languages, which are on this page.
  return { distributionId, view: "overview", releaseId: null };
}

export function writeDistributionLocation(params: URLSearchParams, location: DistributionLocation) {
  for (const name of Object.values(DISTRIBUTION_LOCATION_PARAMS)) {
    params.delete(name);
  }
  if (!location.distributionId) {
    return;
  }
  params.set(DISTRIBUTION_LOCATION_PARAMS.distribution, location.distributionId);
  if (location.view !== "overview") {
    params.set(DISTRIBUTION_LOCATION_PARAMS.view, location.view);
  }
  if (location.view === "history" && location.releaseId) {
    params.set(DISTRIBUTION_LOCATION_PARAMS.release, location.releaseId);
  }
}

/** The query string that opens `location` on the Releases page. */
export function distributionLocationSearch(location: DistributionLocation): string {
  const params = new URLSearchParams({ [RELEASES_TAB_SEARCH_PARAM]: "distributions" });
  writeDistributionLocation(params, location);
  return `?${params.toString()}`;
}
