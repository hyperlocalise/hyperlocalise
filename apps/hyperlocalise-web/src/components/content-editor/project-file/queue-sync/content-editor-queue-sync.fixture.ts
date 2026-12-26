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
  createCatFileResponse,
  createCatSegment,
} from "@/components/content-editor/shared/content-editor-api.fixture";

import type {
  ProjectFileContentEditorQueuePage,
  ProjectFileContentEditorQueuePageParam,
} from "../project-file-content-editor-api";
import type { ContentEditorQueueData } from "./content-editor-queue-cache";
import type { ContentEditorQueueRow } from "./content-editor-row-mutation";

export const QUEUE_TEST_PAGE_SIZE = 3;

/** A queue page holding these rows, read from `offset`. */
export function queueTestPage(
  segments: ContentEditorQueueRow[],
  offset: number,
  options?: { hasMore?: boolean; totalCount?: number; limit?: number },
): ProjectFileContentEditorQueuePage {
  const { contentEditorFile } = createCatFileResponse({ provider: null, segments });
  return {
    ...contentEditorFile,
    pagination: {
      offset,
      limit: options?.limit ?? QUEUE_TEST_PAGE_SIZE,
      returnedCount: segments.length,
      totalCount: options?.totalCount ?? 100,
      hasMore: options?.hasMore ?? true,
    },
  };
}

/** Rows `s-<from>` to `s-<to - 1>`, with any field overrides by id. */
export function queueTestRows(
  from: number,
  to: number,
  overrides: Record<string, Partial<ContentEditorQueueRow>> = {},
): ContentEditorQueueRow[] {
  return Array.from({ length: to - from }, (_, index) => {
    const externalStringId = `s-${from + index}`;
    return createCatSegment({
      externalStringId,
      key: `key.${from + index}`,
      sourceText: `Source ${from + index}`,
      ...overrides[externalStringId],
    });
  });
}

/** Loaded pages as TanStack stores them, each with its own parameter object. */
export function queueTestData(pages: ProjectFileContentEditorQueuePage[]): ContentEditorQueueData {
  return {
    pages,
    pageParams: pages.map((page): ProjectFileContentEditorQueuePageParam => ({
      offset: page.pagination?.offset ?? 0,
    })),
  };
}

/** The server's list as it is now: `rows` in order, paged by plain offset. */
export function queueTestServer(rows: () => ContentEditorQueueRow[]) {
  return (param: ProjectFileContentEditorQueuePageParam, limit = QUEUE_TEST_PAGE_SIZE) => {
    const all = rows();
    const segments = all.slice(param.offset, param.offset + limit);
    return queueTestPage(segments, param.offset, {
      hasMore: param.offset + segments.length < all.length,
      totalCount: all.length,
    });
  };
}
