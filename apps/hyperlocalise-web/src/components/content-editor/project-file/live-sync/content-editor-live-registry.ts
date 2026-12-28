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
import type { QueryClient } from "@tanstack/react-query";

import {
  parseProjectFileCatSegmentTargetQueryKey,
  SEGMENT_TARGET_QUERY_KEY_PREFIX,
} from "../content-editor-segment-target-key";
import type { ContentEditorLiveSync } from "./content-editor-live-sync";

type LiveScope = { organizationSlug: string; projectId: string };

const registries = new WeakMap<QueryClient, Set<ContentEditorLiveSync>>();

/** Lets code outside the open editor ask what the feed keeps current. */
export function registerContentEditorLiveSync(
  queryClient: QueryClient,
  sync: ContentEditorLiveSync,
) {
  const syncs = registries.get(queryClient) ?? new Set();
  registries.set(queryClient, syncs);
  syncs.add(sync);
  return () => {
    syncs.delete(sync);
  };
}

/** Whether the feed keeps this string, or the whole file, current in this language, so REST need not. */
export function isContentEditorFileLive(
  queryClient: QueryClient,
  file: LiveScope & { sourcePath: string; targetLocale: string; externalStringId?: string },
) {
  return [...(registries.get(queryClient) ?? [])].some(
    (sync) =>
      sync.matches(file) && sync.isLive(file.sourcePath, file.targetLocale, file.externalStringId),
  );
}

/**
 * Reads the project's cached translations again after a change the editor cannot name, except
 * those the feed brings by itself.
 */
export function invalidateContentEditorTargets(
  queryClient: QueryClient,
  { organizationSlug, projectId }: LiveScope,
) {
  return queryClient.invalidateQueries({
    queryKey: [SEGMENT_TARGET_QUERY_KEY_PREFIX, organizationSlug, projectId],
    predicate: ({ queryKey }) => {
      const cell = parseProjectFileCatSegmentTargetQueryKey(queryKey);
      return !cell || !isContentEditorFileLive(queryClient, cell);
    },
  });
}
