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
  ProjectFileContentEditorQueueFilter,
  ProjectFileContentEditorQueueSort,
} from "@/lib/projects/content-editor/queue-filter-schema";
import {
  projectFileCatQueueFilterSchema,
  projectFileCatQueueSortSchema,
} from "@/lib/projects/content-editor/queue-filter-schema";
import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import { isServerQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import {
  contentEditorWorkspaceQueueAdvancedParam,
  contentEditorWorkspaceQueueFilterQualifierParam,
  parseAdvancedQueueFilter,
  parseQueueFilterQualifier,
  serializeAdvancedQueueFilter,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

/** Shared CAT workspace query keys for filter + sort + segment search. */
export const contentEditorWorkspaceQueueFilterParam = "queueFilter";
export const contentEditorWorkspaceQueueSortParam = "queueSort";
export const contentEditorWorkspaceSearchParam = "search";

/**
 * The longest search the editor sends, in UTF-16 units as an input's `maxLength` counts them.
 * go-svc and the Hono schema accept 256 characters; a character is one or two units, so a search
 * within this many units is always within their limit.
 */
export const CONTENT_EDITOR_SEARCH_MAX_LENGTH = 256;

/**
 * Trims a search and shortens it to {@link CONTENT_EDITOR_SEARCH_MAX_LENGTH} units, without
 * splitting an emoji or another character written as two units. A search from a link or a paste
 * that is longer than the box allows is then read instead of failing.
 */
export function clampContentEditorSearch(value: string | undefined | null): string {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length <= CONTENT_EDITOR_SEARCH_MAX_LENGTH) {
    return trimmed;
  }
  let end = CONTENT_EDITOR_SEARCH_MAX_LENGTH;
  const last = trimmed.charCodeAt(end - 1);
  // A high surrogate at the cut would leave half a character.
  if (last >= 0xd800 && last <= 0xdbff) {
    end -= 1;
  }
  return trimmed.slice(0, end).trim();
}

export function parseCatWorkspaceQueueFilterParam(
  value: string | undefined | null,
): ProjectFileContentEditorQueueFilter | undefined {
  if (!value) {
    return undefined;
  }

  const result = projectFileCatQueueFilterSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

export function parseCatWorkspaceQueueSortParam(
  value: string | undefined | null,
): ProjectFileContentEditorQueueSort | undefined {
  if (!value) {
    return undefined;
  }

  const result = projectFileCatQueueSortSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

export function parseCatWorkspaceSearchParam(value: string | undefined | null): string {
  return clampContentEditorSearch(value);
}

export function parseCatWorkspaceQueueFilterQualifierParam(value: string | undefined | null) {
  return parseQueueFilterQualifier(value);
}

export function parseCatWorkspaceQueueAdvancedParam(value: string | undefined | null) {
  return parseAdvancedQueueFilter(value);
}

export function applyCatWorkspaceQueryParams(
  params: URLSearchParams,
  input: {
    queueFilter?: ContentEditorQueueFilter | null;
    queueSort?: ContentEditorQueueSort | null;
    search?: string | null;
    queueFilterQualifier?: string | null;
    queueAdvanced?: ContentEditorAdvancedQueueFilter | null;
  },
) {
  const next = new URLSearchParams(params);

  if (input.queueFilter != null) {
    if (input.queueFilter === "all" || !isServerQueueFilter(input.queueFilter)) {
      next.delete(contentEditorWorkspaceQueueFilterParam);
    } else {
      next.set(contentEditorWorkspaceQueueFilterParam, input.queueFilter);
    }
  }

  if (input.queueSort != null) {
    if (input.queueSort === "file_order") {
      next.delete(contentEditorWorkspaceQueueSortParam);
    } else {
      next.set(contentEditorWorkspaceQueueSortParam, input.queueSort);
    }
  }

  if (input.search !== undefined) {
    const trimmed = clampContentEditorSearch(input.search);
    if (!trimmed) {
      next.delete(contentEditorWorkspaceSearchParam);
    } else {
      next.set(contentEditorWorkspaceSearchParam, trimmed);
    }
  }

  if (input.queueFilterQualifier !== undefined) {
    const qualifier = parseQueueFilterQualifier(input.queueFilterQualifier);
    if (!qualifier) {
      next.delete(contentEditorWorkspaceQueueFilterQualifierParam);
    } else {
      next.set(contentEditorWorkspaceQueueFilterQualifierParam, qualifier);
    }
  }

  if (input.queueAdvanced !== undefined) {
    const serialized = serializeAdvancedQueueFilter(input.queueAdvanced);
    if (!serialized) {
      next.delete(contentEditorWorkspaceQueueAdvancedParam);
    } else {
      next.set(contentEditorWorkspaceQueueAdvancedParam, serialized);
    }
  }

  return next;
}

/**
 * Clone the current browser search params and apply locale/file updates while
 * preserving queueFilter + queueSort + search (and any other unrelated params).
 */
export function buildCatNavigationSearchParams(
  currentSearch: string | URLSearchParams,
  updates: Record<string, string | null | undefined>,
) {
  const params =
    typeof currentSearch === "string"
      ? new URLSearchParams(currentSearch.startsWith("?") ? currentSearch.slice(1) : currentSearch)
      : new URLSearchParams(currentSearch);

  for (const [key, value] of Object.entries(updates)) {
    if (value == null || value === "") {
      params.delete(key);
    } else {
      params.set(key, value);
    }
  }

  return params;
}
