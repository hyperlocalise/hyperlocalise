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
import type { BrowsedFile, FileProgress } from "./browsed-file";
import {
  buildProjectFileProgressLookup,
  findProjectFileProgress,
} from "./arranging-rows/project-files-tree-decoration";

/** The strings of a list of files, by what is left to do with them. */
export type FilesWork = { total: number; left: number; toReview: number; approved: number };

/** Adds up the files that translators see. Null when none of them has strings to count. */
export function addUpFilesWork(
  files: readonly BrowsedFile[],
  progress: readonly FileProgress[],
): FilesWork | null {
  const lookup = buildProjectFileProgressLookup(progress);
  const work: FilesWork = { total: 0, left: 0, toReview: 0, approved: 0 };
  for (const file of files) {
    const phrases = file.isHidden ? undefined : findProjectFileProgress(lookup, file)?.phrases;
    if (!phrases) continue;
    const approved = Math.min(phrases.approved, phrases.translated);
    work.total += phrases.total;
    work.left += phrases.total - phrases.translated;
    work.toReview += phrases.translated - approved;
    work.approved += approved;
  }
  return work.total > 0 ? work : null;
}

/** Nothing in the file is left to translate, so what remains is review. */
export const isFileTranslated = ({ phrases }: FileProgress) => phrases.translated >= phrases.total;

/** The files that are not finished: the ones to translate, then the ones to review, most work first. */
export function filesWithWorkLeft<File extends FileProgress>(files: readonly File[]): File[] {
  return files
    .filter(({ phrases }) => phrases.total > 0 && phrases.approved < phrases.total)
    .toSorted(
      (a, b) =>
        b.phrases.total - b.phrases.translated - (a.phrases.total - a.phrases.translated) ||
        b.phrases.total - b.phrases.approved - (a.phrases.total - a.phrases.approved),
    );
}
