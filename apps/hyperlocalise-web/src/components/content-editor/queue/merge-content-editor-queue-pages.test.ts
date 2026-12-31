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
import { describe, expect, it } from "vite-plus/test";

import type { ProjectFileContentEditorQueuePage } from "@/components/content-editor/project-file/project-file-content-editor-api";
import { mergeContentEditorQueuePages } from "./merge-content-editor-queue-pages";

function queuePage(
  segments: ProjectFileContentEditorQueuePage["segments"],
  pagination: NonNullable<ProjectFileContentEditorQueuePage["pagination"]>,
): ProjectFileContentEditorQueuePage {
  return {
    sourcePath: "home.json",
    filename: "home.json",
    provider: null,
    targetLocale: "fr",
    canEditTranslations: true,
    truncated: pagination.hasMore,
    segments,
    pagination,
  };
}

describe("mergeContentEditorQueuePages", () => {
  it("concatenates segments across pages and preserves hasMore from the last page", () => {
    const merged = mergeContentEditorQueuePages([
      queuePage(
        [
          {
            externalStringId: "1",
            key: "a",
            sourceText: "A",
            context: null,
            type: null,
          },
        ],
        { offset: 0, limit: 1, returnedCount: 1, totalCount: 2, hasMore: true, wordCount: 7 },
      ),
      queuePage(
        [
          {
            externalStringId: "2",
            key: "b",
            sourceText: "B",
            context: null,
            type: null,
          },
        ],
        { offset: 1, limit: 1, returnedCount: 1, totalCount: 2, hasMore: false, wordCount: 7 },
      ),
    ]);

    expect(merged?.segments).toHaveLength(2);
    expect(merged?.pagination).toMatchObject({
      offset: 0,
      returnedCount: 2,
      hasMore: false,
      // Every page has the words of the whole list, so they are not added up.
      wordCount: 7,
    });
  });

  it("keeps the size of the last page that counted the list", () => {
    const row = (id: string) => ({
      externalStringId: id,
      key: id,
      sourceText: id,
      context: null,
      type: null,
    });
    const first = queuePage([row("1")], {
      offset: 0,
      limit: 1,
      returnedCount: 1,
      totalCount: 40,
      hasMore: true,
      wordCount: 7,
    });
    const second = queuePage([row("2")], {
      offset: 1,
      limit: 1,
      returnedCount: 1,
      totalCount: 3,
      hasMore: true,
      isTotalPartial: true,
    });
    expect(mergeContentEditorQueuePages([first, second])?.pagination).toMatchObject({
      totalCount: 40,
      wordCount: 7,
      hasMore: true,
    });

    // Other people took rows out of the list since it was counted: its end shows how many are left.
    const last = queuePage([row("3")], {
      offset: 2,
      limit: 1,
      returnedCount: 1,
      totalCount: 3,
      hasMore: false,
      isTotalPartial: true,
    });
    expect(mergeContentEditorQueuePages([first, second, last])?.pagination).toMatchObject({
      totalCount: 3,
      hasMore: false,
    });
  });
});
