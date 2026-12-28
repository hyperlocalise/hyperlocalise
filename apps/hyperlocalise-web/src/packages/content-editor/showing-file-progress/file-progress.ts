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
/** What each number of the bar counts, and the filter of the list that shows those strings. */
export type FileCountFilter =
  | "untranslated"
  | "needs_review"
  | "reviewed"
  | "qa_issues"
  | "has_issues";

export type FileCounts = {
  /** Strings. */
  total: number;
  untranslated: number;
  needsReview: number;
  approved: number;
  /** Source words that are not approved yet. Undefined when the service doesn't count words. */
  wordsLeft?: number;
  /** Strings with QA issues. Undefined when they are not known. */
  qaIssues?: number;
  /** Strings with open queries. Undefined when they are not known. */
  openQueries?: number;
};

type ProgressCounts = { total: number; translated: number; approved: number };

export type FileProgressCounts = {
  /** Files of a connected tool are known by their id there instead. */
  sourcePath?: string;
  externalResourceId?: string;
  phrases: ProgressCounts;
  words?: ProgressCounts;
};

/** The strings and words of one file, or of several added up. Null when none of them is counted. */
export function fileCountsFromProgress(
  files: readonly FileProgressCounts[],
  scope: {
    /** Null for every file of the project. */
    sourcePaths: readonly string[] | null;
    externalResourceId?: string | null;
  },
): FileCounts | null {
  const { sourcePaths, externalResourceId } = scope;
  const paths = sourcePaths && new Set(sourcePaths);
  const inScope = files.filter(
    (file) =>
      !paths ||
      (externalResourceId && file.externalResourceId
        ? file.externalResourceId === externalResourceId
        : file.sourcePath !== undefined && paths.has(file.sourcePath)),
  );
  if (inScope.length === 0) {
    return null;
  }

  const counts: FileCounts = { total: 0, untranslated: 0, needsReview: 0, approved: 0 };
  let wordsLeft = 0;
  for (const { phrases, words } of inScope) {
    counts.total += phrases.total;
    counts.untranslated += Math.max(0, phrases.total - phrases.translated);
    counts.needsReview += Math.max(0, phrases.translated - phrases.approved);
    counts.approved += phrases.approved;
    wordsLeft += words ? Math.max(0, words.total - words.approved) : 0;
  }
  // A sum that leaves out a file would read as less work than there is.
  return inScope.every((file) => file.words) ? { ...counts, wordsLeft } : counts;
}
