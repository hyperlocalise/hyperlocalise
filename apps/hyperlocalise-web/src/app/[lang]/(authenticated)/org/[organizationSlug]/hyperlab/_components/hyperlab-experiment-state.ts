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
import type {
  HyperlabExperiment,
  HyperlabExperimentListItem,
  HyperlabIssue,
  HyperlabVariant,
} from "./hyperlab-api";

/** What visitors get now. The saved status alone does not say: "active" can still be waiting. */
export type ExperimentState = "draft" | "scheduled" | "running" | "ended" | "archived";

export const EXPERIMENT_STATES: readonly ExperimentState[] = [
  "running",
  "scheduled",
  "draft",
  "ended",
  "archived",
];

export function experimentState(
  experiment: Pick<HyperlabExperiment, "status" | "startAt" | "endAt">,
  now = Date.now(),
): ExperimentState {
  if (experiment.status !== "active") {
    return experiment.status;
  }
  if (now < new Date(experiment.startAt).getTime()) {
    return "scheduled";
  }
  return now > new Date(experiment.endAt).getTime() ? "ended" : "running";
}

export type ExperimentListFilters = {
  state: ExperimentState | "all";
  /** Null for every experiment in the workspace, flag-only ones included. */
  projectId: string | null;
};

/**
 * An experiment belongs to every project one of its variants links a distribution from, so a test
 * across two projects is listed under both. A flag-only experiment belongs to none.
 */
export function experimentUsesProject(
  experiment: Pick<HyperlabExperimentListItem, "projectIds">,
  projectId: string,
) {
  return experiment.projectIds.includes(projectId);
}

export function filterExperiments(
  experiments: readonly HyperlabExperimentListItem[],
  filters: ExperimentListFilters,
  now = Date.now(),
) {
  return experiments.filter(
    (experiment) =>
      (filters.state === "all" || experimentState(experiment, now) === filters.state) &&
      (filters.projectId === null || experimentUsesProject(experiment, filters.projectId)),
  );
}

export type LifecycleAction =
  | "activate"
  | "return_to_draft"
  | "end"
  | "archive"
  | "restore"
  | "delete";

/** What can be done from each state; the server allows no more than this. */
export const LIFECYCLE_ACTIONS: Record<ExperimentState, readonly LifecycleAction[]> = {
  draft: ["activate", "archive", "delete"],
  scheduled: ["return_to_draft"],
  running: ["end", "return_to_draft"],
  ended: ["return_to_draft", "archive"],
  archived: ["restore", "delete"],
};

export type PackSummary = {
  name: string;
  format: string;
  revoked: boolean;
  releaseSequence: number | null;
  locales: string[];
};

export type LocaleCoverage = {
  locale: string;
  /** Variant keys whose live pack does not have the locale. */
  missingFrom: string[];
};

/** Which linked packs can answer each locale any of them has. */
export function localeCoverage(
  variants: readonly { key: string; pack: PackSummary | null }[],
): LocaleCoverage[] {
  const linked = variants.flatMap((variant) =>
    variant.pack ? [{ key: variant.key, locales: variant.pack.locales }] : [],
  );
  const locales = [...new Set(linked.flatMap((variant) => variant.locales))].sort();
  return locales.map((locale) => ({
    locale,
    missingFrom: linked
      .filter((variant) => !variant.locales.includes(locale))
      .map((variant) => variant.key),
  }));
}

export type DraftVariantCheck = {
  key: string;
  isControl: boolean;
  rolloutPercentage: number;
  flags: number;
  enabledFlags: number;
  pack: PackSummary | null;
};

/**
 * The server's readiness rules for an experiment that is not saved yet, so review can show them.
 * The server checks again before anything runs.
 */
export function draftIssues(input: {
  variants: readonly DraftVariantCheck[];
  endAt: string | null;
  now?: number;
}): HyperlabIssue[] {
  const issues: HyperlabIssue[] = [];
  if (input.endAt && new Date(input.endAt).getTime() <= (input.now ?? Date.now())) {
    issues.push({ code: "ended_schedule", blocking: true });
  }
  if (!input.variants.some((variant) => variant.enabledFlags > 0)) {
    issues.push({ code: "no_enabled_flag", blocking: true });
  }
  const live = input.variants.flatMap(({ pack }) =>
    pack && !pack.revoked && pack.releaseSequence !== null ? [pack] : [],
  );
  if (new Set(live.map((pack) => pack.format)).size > 1) {
    issues.push({ code: "pack_format_mismatch", blocking: true });
  }
  const locales = [...new Set(live.flatMap((pack) => pack.locales))].sort();
  for (const variant of input.variants) {
    const { pack } = variant;
    const about = { variantKey: variant.key, distributionName: pack?.name };
    if (!pack) {
      if (!variant.isControl && variant.flags === 0 && variant.rolloutPercentage > 0) {
        issues.push({ code: "variant_without_flag", blocking: true, ...about });
      }
      continue;
    }
    if (variant.enabledFlags === 0) {
      issues.push({ code: "pack_without_flag", blocking: true, ...about });
    }
    if (pack.revoked) {
      issues.push({ code: "pack_revoked", blocking: true, ...about });
    } else if (pack.releaseSequence === null) {
      issues.push({ code: "pack_unpublished", blocking: true, ...about });
    } else {
      const missing = locales.filter((locale) => !pack.locales.includes(locale));
      if (missing.length > 0) {
        issues.push({ code: "pack_locale_limited", blocking: false, locales: missing, ...about });
      }
    }
  }
  return issues;
}

export function controlVariant(variants: readonly HyperlabVariant[]) {
  return variants.find((variant) => variant.isControl) ?? null;
}
