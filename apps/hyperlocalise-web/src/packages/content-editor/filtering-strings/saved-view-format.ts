"use client";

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
 */
import {
  parseAdvancedQueueFilter,
  parseQueueFilterQualifier,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";

import {
  contentEditorQueueFilterValues,
  contentEditorQueueSortValues,
  type ContentEditorQueueSort,
} from "./queue-filter";
import { normalizeQueueFilters, type ContentEditorQueueFilters } from "./filter-fields";

export type ContentEditorQueueViewState = ContentEditorQueueFilters & {
  search: string;
  sort: ContentEditorQueueSort;
};

const DEFAULT_SORT: ContentEditorQueueSort = "file_order";

/**
 * A saved view of the strings. The task the editor was opened for isn't part of it, because the
 * same view is used in many tasks.
 */
export const contentEditorQueueViewFormat: SavedViewFormat<ContentEditorQueueViewState> = {
  write({ search, sort, ...filters }) {
    const { filter, qualifier, advanced } = normalizeQueueFilters({
      ...filters,
      advanced: {
        ...filters.advanced,
        jobId: undefined,
        // How the search matches says nothing about a view that has no search.
        wholeWord: search.trim() ? filters.advanced?.wholeWord : undefined,
        regex: search.trim() ? filters.advanced?.regex : undefined,
      },
    });
    return {
      ...(filter === "all" ? {} : { filter }),
      ...(qualifier ? { qualifier } : {}),
      ...(advanced ? { advanced } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(sort === DEFAULT_SORT ? {} : { sort }),
    };
  },
  read({ filter, qualifier, advanced, search, sort }) {
    const { jobId: _jobId, ...fields }: ContentEditorAdvancedQueueFilter =
      parseAdvancedQueueFilter(JSON.stringify(advanced ?? null)) ?? {};
    return {
      ...normalizeQueueFilters({
        filter: contentEditorQueueFilterValues.find((value) => value === filter) ?? "all",
        qualifier: typeof qualifier === "string" ? parseQueueFilterQualifier(qualifier) : undefined,
        advanced: fields,
      }),
      search: typeof search === "string" ? search : "",
      sort: contentEditorQueueSortValues.find((value) => value === sort) ?? DEFAULT_SORT,
    };
  },
};
