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
import { EMPTY_DATE_RANGE, type DateRange } from "./date-range";

type ReleaseFormat = "json" | "android-xml" | "ios-strings";

/** Who did something. `name` is null when the member has not set one. */
export type ReleasePersonInfo = { id: string; name: string | null };

/** What a release changed for apps, counted when it was published. */
export type ReleaseChangeSummary = {
  added: number;
  updated: number;
  removed: number;
  /** Locales with at least one changed string. */
  localesChanged: number;
  /** Locales compared: the release's own, and any it dropped. */
  localesTotal: number;
};

/** A release as the history shows it. */
export type ReleaseSummary = {
  id: string;
  sequence: number;
  status: string;
  releasedAt: string;
  /** Null when the member's account was deleted. */
  publishedBy: ReleasePersonInfo | null;
  /** Null for releases published before the counts were recorded. */
  changes: ReleaseChangeSummary | null;
  /** What apps get now. Never true for a revoked distribution. */
  isLive: boolean;
};

export type ReleaseHistoryList = {
  releases: ReleaseSummary[];
  /** Releases the filters keep, also those that are not here yet. */
  total: number;
  /** Everyone who published a release here, whatever the filters. */
  publishers: ReleasePersonInfo[];
};

export type ReleaseHistoryFilters = { publishedBy: string | null; dates: DateRange };

export const EMPTY_HISTORY_FILTERS: ReleaseHistoryFilters = {
  publishedBy: null,
  dates: EMPTY_DATE_RANGE,
};

export type ComparedChange = {
  locale: string;
  /** Export path with a leading slash, as the manifest lists it. */
  exportPath: string;
  key: string;
  change: "added" | "updated" | "removed";
  before: string | null;
  after: string | null;
};

/** One release next to the release apps had before it. */
export type ComparedReleases = {
  release: ReleaseSummary;
  /** Null for a first release. */
  previous: ReleaseSummary | null;
  /** The releases whose files are no longer saved. */
  missingSequences: number[];
  /** Null when files are missing: showing the rest as added or removed would be wrong. */
  diff: {
    format: ReleaseFormat;
    previousFormat: ReleaseFormat | null;
    totals: { added: number; updated: number; removed: number };
    locales: { locale: string; changes: number }[];
    files: { exportPath: string; changes: number }[];
    changes: ComparedChange[];
    /** True when `changes` was cut; the counts still cover every change. */
    changesTruncated: boolean;
  } | null;
};
