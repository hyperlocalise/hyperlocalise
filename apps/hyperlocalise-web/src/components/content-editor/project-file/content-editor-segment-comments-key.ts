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
 * Version 2.0 or later.
 */
import type { QueryKey } from "@tanstack/react-query";

export const SEGMENT_COMMENTS_QUERY_KEY_PREFIX = "project-file-content-editor-segment-comments";

export function projectFileCatSegmentCommentsQueryKey(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  externalStringId: string;
}) {
  return [
    SEGMENT_COMMENTS_QUERY_KEY_PREFIX,
    input.organizationSlug,
    input.projectId,
    input.sourcePath,
    input.externalResourceId ?? null,
    input.resourceType ?? null,
    input.targetLocale,
    input.externalStringId,
  ] as const;
}

/** Reads a key built by `projectFileCatSegmentCommentsQueryKey`, or null for any other query. */
export function parseProjectFileCatSegmentCommentsQueryKey(key: QueryKey) {
  if (key[0] !== SEGMENT_COMMENTS_QUERY_KEY_PREFIX || key.length !== 8) {
    return null;
  }
  const [, organizationSlug, projectId, sourcePath, , , targetLocale, externalStringId] =
    key as ReturnType<typeof projectFileCatSegmentCommentsQueryKey>;
  return { organizationSlug, projectId, sourcePath, targetLocale, externalStringId };
}
