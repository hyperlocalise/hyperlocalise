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
import type { SupportedTranslationFileFormat } from "@/lib/translation/file-formats";

/** Which strings of the picked files a new native job takes. */
export type CreateJobStringScope = "all" | "untranslated" | "unapproved";

/** Job statuses that mean a file is still being worked on. */
export const OPEN_JOB_STATUSES = new Set(["queued", "running", "waiting_for_review"]);

export type CreateJobPlanFile = {
  id: string;
  label: string;
  storedFileId: string;
  fileFormat: SupportedTranslationFileFormat;
};

/** What the per-locale progress says about a file; unknown while it loads. */
export type CreateJobFileCounts = {
  /** Strings in the file. */
  total: number;
  /** Most strings missing a translation in any one of the picked languages. */
  untranslated: number;
  /** Most strings not approved in any one of the picked languages. */
  unapproved: number;
};

export type CreateJobPlanGroup = {
  assigneeId: string | null;
  files: CreateJobPlanFile[];
  /** Strings the group's jobs hold, as far as the counts know. */
  strings: number;
};

type FileProgressRow = {
  sourcePath?: string;
  phrases: { total: number; translated: number; approved: number };
};

/**
 * Per-file counts from the file progress of each picked language, keyed by source path. A
 * string missing in one language and another missing in a second count once each in their own
 * language, so `untranslated` is the most any one language lacks: a floor for what a job takes.
 */
export function fileCountsFromProgress(
  progressByLocale: ReadonlyArray<ReadonlyArray<FileProgressRow>>,
): Map<string, CreateJobFileCounts> {
  const counts = new Map<string, CreateJobFileCounts>();
  for (const rows of progressByLocale) {
    for (const row of rows) {
      if (!row.sourcePath) continue;
      const { total, translated, approved } = row.phrases;
      const current = counts.get(row.sourcePath);
      counts.set(row.sourcePath, {
        total: Math.max(current?.total ?? 0, total),
        untranslated: Math.max(current?.untranslated ?? 0, Math.max(0, total - translated)),
        unapproved: Math.max(current?.unapproved ?? 0, Math.max(0, total - approved)),
      });
    }
  }
  return counts;
}

/** The strings of a file a job in this scope would hold; null when the counts are unknown. */
export function scopedStringCount(
  counts: CreateJobFileCounts | undefined,
  scope: CreateJobStringScope,
): number | null {
  if (!counts) return null;
  if (scope === "untranslated") return counts.untranslated;
  if (scope === "unapproved") return counts.unapproved;
  return counts.total;
}

/**
 * Splits the files between the assignees so each gets about as many strings: the biggest file
 * first, each to whoever has the fewest so far. With one assignee or none, one group holds every
 * file. A file with nothing to do in the scope is left out; a file whose counts are unknown counts
 * as one string, so it still goes to someone.
 */
export function planCreateJobGroups(input: {
  files: CreateJobPlanFile[];
  assigneeIds: string[];
  scope: CreateJobStringScope;
  countsByPath: ReadonlyMap<string, CreateJobFileCounts>;
}): CreateJobPlanGroup[] {
  const weighted = input.files.flatMap((file) => {
    const strings = scopedStringCount(input.countsByPath.get(file.label), input.scope);
    if (strings === 0 && input.scope !== "all") return [];
    return [{ file, strings: strings ?? 1, known: strings !== null }];
  });

  const assignees = input.assigneeIds.length > 0 ? input.assigneeIds : [null];
  const groups: CreateJobPlanGroup[] = assignees.map((assigneeId) => ({
    assigneeId,
    files: [],
    strings: 0,
  }));

  const biggestFirst = weighted.toSorted(
    (left, right) =>
      right.strings - left.strings || left.file.label.localeCompare(right.file.label),
  );
  for (const entry of biggestFirst) {
    const lightest = groups.reduce((best, group) => (group.strings < best.strings ? group : best));
    lightest.files.push(entry.file);
    lightest.strings += entry.known ? entry.strings : 0;
  }

  return groups
    .filter((group) => group.files.length > 0)
    .map((group) => ({
      ...group,
      files: group.files.toSorted((left, right) => left.label.localeCompare(right.label)),
    }));
}

/** How many jobs a plan creates: one per file for every string, else one per group. */
export function plannedJobCount(
  groups: CreateJobPlanGroup[],
  scope: CreateJobStringScope,
  withReviewStep: boolean,
) {
  const firstSteps =
    scope === "all" ? groups.reduce((sum, group) => sum + group.files.length, 0) : groups.length;
  return withReviewStep ? firstSteps * 2 : firstSteps;
}

/**
 * How many jobs splitting the files' strings between people makes: one for each person, or one for
 * each string when there are fewer. `strings` is null while the count is unknown.
 */
export function plannedSplitJobCount(input: {
  people: number;
  strings: number | null;
  withReviewStep: boolean;
}) {
  const parts = input.strings === null ? input.people : Math.min(input.people, input.strings);
  return input.withReviewStep ? parts * 2 : parts;
}
