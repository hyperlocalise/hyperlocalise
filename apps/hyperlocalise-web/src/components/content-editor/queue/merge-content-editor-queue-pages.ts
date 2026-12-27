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
import type { ProjectFileContentEditorQueuePage } from "@/components/content-editor/project-file/project-file-content-editor-api";

export function mergeContentEditorQueuePages(
  pages: ProjectFileContentEditorQueuePage[],
): ProjectFileContentEditorQueuePage | null {
  if (pages.length === 0) {
    return null;
  }

  const firstPage = pages[0];
  const lastPage = pages.at(-1);
  if (!lastPage) {
    return null;
  }

  const seen = new Set<string>();
  const segments: ProjectFileContentEditorQueuePage["segments"] = [];

  for (const page of pages) {
    for (const segment of page.segments) {
      if (seen.has(segment.externalStringId)) {
        continue;
      }

      seen.add(segment.externalStringId);
      segments.push(segment);
    }
  }

  const lastPagination = lastPage.pagination;
  // A page read by its place does not count the list, so the size is the last one counted. At the
  // end of the list, the rows shown are the count.
  const counted = pages.findLast((page) => page.pagination && !page.pagination.isTotalPartial);
  const totalCount =
    lastPagination?.isTotalPartial && !lastPagination.hasMore
      ? 0
      : (counted?.pagination?.totalCount ?? 0);

  return {
    ...firstPage,
    segments,
    truncated: lastPagination?.hasMore ?? false,
    pagination: lastPagination
      ? {
          offset: firstPage.pagination?.offset ?? 0,
          limit: lastPagination.limit,
          returnedCount: segments.length,
          totalCount: Math.max(
            totalCount,
            (firstPage.pagination?.offset ?? 0) + segments.length + Number(lastPagination.hasMore),
          ),
          hasMore: lastPagination.hasMore,
          wordCount: counted?.pagination?.wordCount,
        }
      : undefined,
  };
}
