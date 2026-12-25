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
export type HyperlabExperiment = {
  id: string;
  name: string;
  status: "draft" | "active" | "archived";
  kind: "toggle" | "ab";
  audienceId: string | null;
  rolloutPercentage: number;
  startAt: string;
  endAt: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
};

/** What the list adds, so it can show and filter experiments without loading each one. */
export type HyperlabExperimentListItem = HyperlabExperiment & {
  /** Projects whose distributions the variants link. Empty for a flag-only experiment. */
  projectIds: string[];
  audienceName: string | null;
  controlDistributionName: string | null;
  variants: { key: string; isControl: boolean; rolloutPercentage: number }[];
};

export type HyperlabVariant = {
  id: string;
  experimentId: string;
  key: string;
  audienceId: string | null;
  rolloutPercentage: number;
  isControl: boolean;
  ota?: HyperlabVariantOta | null;
};

export type HyperlabVariantOta = {
  distributionId: string;
  hash: string;
  branch: string;
  format: string;
  name: string;
  projectId: string;
  revoked: boolean;
  /** Null until the distribution has a release. */
  releaseSequence: number | null;
  locales: string[];
};

export type HyperlabOtaDistribution = {
  id: string;
  name: string;
  hash: string;
  branch: string;
  format: string;
  projectId: string;
  projectName: string;
  destinationName: string | null;
  releaseSequence: number | null;
  locales: string[];
};

export type HyperlabAllocation = {
  id: string;
  variantId: string;
  start: number;
  end: number;
};

export type HyperlabIssueCode =
  | "no_control"
  | "split_total"
  | "ended_schedule"
  | "no_enabled_flag"
  | "variant_without_flag"
  | "pack_without_flag"
  | "pack_revoked"
  | "pack_unpublished"
  | "pack_format_mismatch"
  | "pack_locale_limited"
  | "flag_conflict";

/** Something that stops an experiment from running (`blocking`) or that changes its results. */
export type HyperlabIssue = {
  code: HyperlabIssueCode;
  blocking: boolean;
  variantId?: string;
  variantKey?: string;
  distributionName?: string;
  locales?: string[];
  flagKey?: string;
  experimentId?: string;
  experimentName?: string;
};

export type HyperlabReadiness = { ready: boolean; issues: HyperlabIssue[] };
