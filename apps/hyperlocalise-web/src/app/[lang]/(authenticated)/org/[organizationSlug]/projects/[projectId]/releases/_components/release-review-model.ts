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

/** Why a string is left out of a release; see `OtaExclusionReason` in `lib/ota/snapshot`. */
export type ReleaseExclusionReason =
  | "untranslated"
  | "not_approved"
  | "waiting_for_reviews"
  | "source_outdated";

/** The review the API returns; see `OtaReleaseReview` in `lib/ota/release-review`. */
export type ReleaseReview = {
  previewId: string;
  format: "json" | "android-xml" | "ios-strings";
  baseline: {
    releaseId: string;
    sequence: number;
    releasedAt: string;
    format: "json" | "android-xml" | "ios-strings";
  } | null;
  totals: {
    publishedFiles: number;
    publishedEntries: number;
    added: number;
    updated: number;
    removed: number;
    lostApproval: number;
    excludedNeverPublished: number;
  };
  files: Array<{
    exportPath: string;
    sourcePath: string | null;
    fileId: string | null;
    added: number;
    updated: number;
    removed: number;
  }>;
  locales: Array<{
    locale: string;
    isSource: boolean;
    publishedEntries: number;
    added: number;
    updated: number;
    removed: number;
    empty: boolean;
    emptied: boolean;
    removedFromRelease: boolean;
    /** Keys left out of this locale, by why. */
    excluded: Record<ReleaseExclusionReason, number>;
  }>;
  changes: ReleaseReviewChange[];
  changesTruncated: boolean;
  exclusions: ReleaseReviewExclusion[];
  exclusionsTruncated: boolean;
  blockers: Array<
    | "no_selection"
    | "no_changes"
    | "empty_release"
    | "no_enabled_locales"
    | "mapping_target_removed"
  >;
  experiments: Array<{ experimentId: string; name: string; variantKey: string }>;
};

export type ReleaseReviewChange = {
  locale: string;
  exportPath: string;
  key: string;
  keyId: string | null;
  change: "added" | "updated" | "removed";
  before: string | null;
  after: string | null;
  removalReason: "lost_approval" | "key_removed" | "file_removed" | "locale_removed" | null;
  exclusionReason: ReleaseExclusionReason | null;
};

export type ReleaseReviewExclusion = {
  locale: string;
  exportPath: string;
  key: string;
  keyId: string;
  reason: ReleaseExclusionReason;
};

export const REVIEW_CHANGE_FILTERS = ["all", "added", "updated", "removed", "excluded"] as const;
export type ReviewChangeFilter = (typeof REVIEW_CHANGE_FILTERS)[number];

export type ReviewFilters = {
  locale: string;
  change: ReviewChangeFilter;
  query: string;
};

export const ALL_REVIEW_LOCALES = "all";

export const EMPTY_REVIEW_FILTERS: ReviewFilters = {
  locale: ALL_REVIEW_LOCALES,
  change: "all",
  query: "",
};

/** Search params that keep the open review and its filters across a trip to the Content Editor. */
export const REVIEW_SEARCH_PARAMS = {
  distribution: "review",
  locale: "reviewLocale",
  change: "reviewChange",
  query: "reviewQuery",
} as const;

export function parseReviewChangeFilter(value: string | null): ReviewChangeFilter {
  return REVIEW_CHANGE_FILTERS.find((filter) => filter === value) ?? "all";
}

export function readReviewState(params: URLSearchParams): {
  distributionId: string | null;
  filters: ReviewFilters;
} {
  return {
    distributionId: params.get(REVIEW_SEARCH_PARAMS.distribution) || null,
    filters: {
      locale: params.get(REVIEW_SEARCH_PARAMS.locale) || ALL_REVIEW_LOCALES,
      change: parseReviewChangeFilter(params.get(REVIEW_SEARCH_PARAMS.change)),
      query: params.get(REVIEW_SEARCH_PARAMS.query) ?? "",
    },
  };
}

/** Writes the review state into `params`; a closed review clears every review param. */
export function writeReviewState(
  params: URLSearchParams,
  distributionId: string | null,
  filters: ReviewFilters,
) {
  for (const name of Object.values(REVIEW_SEARCH_PARAMS)) {
    params.delete(name);
  }
  if (!distributionId) {
    return;
  }
  params.set(REVIEW_SEARCH_PARAMS.distribution, distributionId);
  if (filters.locale !== ALL_REVIEW_LOCALES) {
    params.set(REVIEW_SEARCH_PARAMS.locale, filters.locale);
  }
  if (filters.change !== "all") {
    params.set(REVIEW_SEARCH_PARAMS.change, filters.change);
  }
  if (filters.query.trim() !== "") {
    params.set(REVIEW_SEARCH_PARAMS.query, filters.query);
  }
}

export type ReviewRow =
  | { kind: "change"; id: string; change: ReleaseReviewChange }
  | { kind: "excluded"; id: string; exclusion: ReleaseReviewExclusion };

export type ReviewFileGroup = {
  exportPath: string;
  sourcePath: string | null;
  rows: ReviewRow[];
};

function matchesQuery(query: string, ...values: Array<string | null>) {
  if (query === "") {
    return true;
  }
  return values.some((value) => value?.toLocaleLowerCase().includes(query));
}

/**
 * The rows the filters keep, grouped by file in the review's file order. Excluded keys show only
 * under the `excluded` filter so they never read as part of the release.
 */
export function groupReviewRows(review: ReleaseReview, filters: ReviewFilters): ReviewFileGroup[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const localeMatches = (locale: string) =>
    filters.locale === ALL_REVIEW_LOCALES || filters.locale === locale;

  const rows: Array<ReviewRow & { exportPath: string }> = [];
  if (filters.change === "excluded") {
    for (const exclusion of review.exclusions) {
      if (localeMatches(exclusion.locale) && matchesQuery(query, exclusion.key)) {
        rows.push({
          kind: "excluded",
          id: `x\0${exclusion.locale}\0${exclusion.exportPath}\0${exclusion.key}`,
          exclusion,
          exportPath: exclusion.exportPath,
        });
      }
    }
  } else {
    for (const change of review.changes) {
      if (
        (filters.change === "all" || filters.change === change.change) &&
        localeMatches(change.locale) &&
        matchesQuery(query, change.key, change.before, change.after)
      ) {
        rows.push({
          kind: "change",
          id: `c\0${change.locale}\0${change.exportPath}\0${change.key}`,
          change,
          exportPath: change.exportPath,
        });
      }
    }
  }

  const groups = new Map<string, ReviewFileGroup>();
  for (const file of review.files) {
    groups.set(file.exportPath, {
      exportPath: file.exportPath,
      sourcePath: file.sourcePath,
      rows: [],
    });
  }
  for (const { exportPath, ...row } of rows) {
    let group = groups.get(exportPath);
    if (!group) {
      group = { exportPath, sourcePath: null, rows: [] };
      groups.set(exportPath, group);
    }
    group.rows.push(row);
  }
  return [...groups.values()].filter((group) => group.rows.length > 0);
}

/** True when a change only moves leading or trailing whitespace, which is easy to miss. */
export function isWhitespaceOnlyChange(change: ReleaseReviewChange) {
  return (
    change.change === "updated" &&
    change.before !== null &&
    change.after !== null &&
    change.before !== change.after &&
    change.before.trim() === change.after.trim()
  );
}

export function emptiedLocales(review: ReleaseReview) {
  return review.locales.filter((locale) => locale.emptied).map((locale) => locale.locale);
}

/** A live release, as the release and live-release routes return it; see `OtaReleaseReceipt`. */
export type ReleaseReceipt = {
  releaseId: string;
  sequence: number;
  releasedAt: string;
  timestamp: number;
  previewId: string;
  destination: { kind: "hosted" } | { kind: "custom"; name: string | null };
  publicHash: string;
  manifestUrl: string;
  exampleContentUrl: string | null;
};

/** How the publish reached the CDN cache; see `OtaCachePurgeStatus`. Null when it is unknown. */
export type ReleaseCachePurge = "purged" | "failed" | "not_configured" | "customer_cdn" | null;

/** How long a publish may take before the dialog checks whether it went live. */
export const PUBLISH_TIMEOUT_MS = 60_000;

/** How long the dialog waits to learn which release is live before it gives up. */
export const STATUS_TIMEOUT_MS = 15_000;

/**
 * Where a publish stands. `checking` and `unconfirmed` follow an answer that never came back
 * (a timeout or a dropped connection): the release may or may not be live, so publishing again
 * waits until the live release is known.
 */
export type PublishPhase =
  | { kind: "idle" }
  | { kind: "publishing"; previewId: string }
  | { kind: "checking"; previewId: string }
  | { kind: "unconfirmed"; previewId: string }
  /** The reviewed content changed on the server; the comparison was reloaded. */
  | { kind: "stale" }
  /**
   * Nothing from this publish went live. `liveRelease` is what apps still get: null while the
   * distribution is unpublished, undefined when that could not be read.
   */
  | { kind: "failed"; message: string; liveRelease: ReleaseReceipt | null | undefined }
  | {
      kind: "published";
      receipt: ReleaseReceipt;
      cachePurge: ReleaseCachePurge;
      alreadyPublished: boolean;
    };

/** Error codes that mean the reviewed content moved on: show the reloaded comparison. */
const STALE_PUBLISH_CODES = new Set(["preview_stale", "live_release_changed"]);

/**
 * What a failed release response means. A 5xx with no error code came from something between
 * the browser and the app (a gateway timeout, say), so the release may have landed: check first.
 */
export function publishFailureKind(
  status: number,
  code: string | null,
): "stale" | "failed" | "unknown" {
  if (code !== null && STALE_PUBLISH_CODES.has(code)) {
    return "stale";
  }
  if (status >= 500 && code === null) {
    return "unknown";
  }
  return "failed";
}

/**
 * Settles a publish whose answer never came back from the live release: when it delivers the
 * reviewed content the publish landed; otherwise nothing went live and publishing is safe again.
 */
export function settlePublishFromLiveRelease(
  previewId: string,
  liveRelease: ReleaseReceipt | null,
  notLiveMessage: string,
): PublishPhase {
  if (liveRelease && liveRelease.previewId === previewId) {
    return { kind: "published", receipt: liveRelease, cachePurge: null, alreadyPublished: true };
  }
  return { kind: "failed", message: notLiveMessage, liveRelease };
}

export function parseReleaseCachePurge(value: unknown): ReleaseCachePurge {
  switch (value) {
    case "purged":
    case "failed":
    case "not_configured":
    case "customer_cdn":
      return value;
    default:
      return null;
  }
}
