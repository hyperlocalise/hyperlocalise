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
import {
  EMPTY_DATE_RANGE,
  type DateRange,
} from "@/packages/releases/comparing-releases/date-range";
import type {
  ReleaseChangeSummary,
  ReleasePersonInfo,
} from "@/packages/releases/comparing-releases/release-comparisons";

/** What a member can change about a distribution. */
export type DistributionField =
  | "name"
  | "format"
  | "files"
  | "locales"
  | "destination"
  | "availability"
  | "displayNames"
  | "languageMapping";

export type ReleaseActivityEntry = {
  id: string;
  at: string;
  /** Null when nobody can tell any more. */
  actor: ReleasePersonInfo | null;
} & (
  | {
      category: "publishing";
      distribution: { id: string; name: string };
      release: {
        id: string;
        sequence: number;
        status: string;
        changes: ReleaseChangeSummary | null;
      };
    }
  | {
      category: "distributions";
      distribution: { id: string; name: string };
      kind: "created" | "updated" | "moved" | "rotated" | "revoked";
      details: {
        /** For `updated`: which settings changed. */
        changedFields?: DistributionField[];
        /** For `moved`: destination names, null for the hosted CDN. */
        fromDestination?: string | null;
        toDestination?: string | null;
      };
    }
  | {
      category: "experiments";
      experiment: { id: string; name: string };
      eventType:
        | "hyperlab_experiment_created"
        | "hyperlab_experiment_updated"
        | "hyperlab_experiment_status_changed";
      part: string | null;
      status: string | null;
    }
);

export type ReleaseActivityFilters = {
  category: ReleaseActivityEntry["category"] | "all";
  distributionId: string | null;
  actorId: string | null;
  dates: DateRange;
};

export const EMPTY_ACTIVITY_FILTERS: ReleaseActivityFilters = {
  category: "all",
  distributionId: null,
  actorId: null,
  dates: EMPTY_DATE_RANGE,
};
