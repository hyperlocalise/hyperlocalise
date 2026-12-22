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

export const SEGMENT_TARGET_QUERY_KEY_PREFIX = "project-file-content-editor-segment-target";

export function projectFileCatSegmentTargetQueryKey(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  externalStringId: string;
}) {
  return [
    SEGMENT_TARGET_QUERY_KEY_PREFIX,
    input.organizationSlug,
    input.projectId,
    input.sourcePath,
    input.externalResourceId ?? null,
    input.resourceType ?? null,
    input.targetLocale,
    input.externalStringId,
  ] as const;
}

type SegmentTargetQueryKey = ReturnType<typeof projectFileCatSegmentTargetQueryKey>;

export type SegmentTargetQueryIdentity = {
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
};

/**
 * Query-key identity for one segment. All Files rows carry their own source path
 * and resource id; file-level values are only the fallback when a row omits them.
 */
export function segmentTargetQueryIdentity(
  segment:
    | {
        sourcePath?: string | null;
        externalResourceId?: string | null;
        resourceType?: "file" | "key" | null;
      }
    | undefined,
  fallback: {
    sourcePath: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key" | null;
  },
): SegmentTargetQueryIdentity {
  return {
    sourcePath: segment?.sourcePath?.trim() || fallback.sourcePath,
    externalResourceId: segment?.externalResourceId ?? fallback.externalResourceId ?? null,
    resourceType: segment?.resourceType ?? fallback.resourceType ?? undefined,
  };
}

/** Reads a key built by `projectFileCatSegmentTargetQueryKey`, or null for any other query. */
export function parseProjectFileCatSegmentTargetQueryKey(key: QueryKey) {
  if (key[0] !== SEGMENT_TARGET_QUERY_KEY_PREFIX || key.length !== 8) {
    return null;
  }
  const [, organizationSlug, projectId, sourcePath, , , targetLocale, externalStringId] =
    key as SegmentTargetQueryKey;
  return { organizationSlug, projectId, sourcePath, targetLocale, externalStringId };
}
