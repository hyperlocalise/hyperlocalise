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
import { useEffect } from "react";
import { hashKey, useQueryClient, type QueryKey } from "@tanstack/react-query";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import type { ContentEditorQueueData } from "../queue-sync/content-editor-queue-cache";
import type { ContentEditorLiveSync } from "./content-editor-live-sync";
import type { ContentEditorSavedQueues } from "./content-editor-saved-queues";

/** Answers that mean the person may not read the list, or that it is gone. */
const FORGET_STATUSES = new Set([400, 403, 404]);

/**
 * Whether the rows on screen may stay when reading the list failed: the server could not be
 * reached or had a problem, and did not say that the person may not see them.
 */
export function canKeepRowsAfterError(error: unknown) {
  return (
    error instanceof GoSvcClientError &&
    error.status !== 401 &&
    !FORGET_STATUSES.has(error.status ?? 0)
  );
}

/**
 * Shows a list opened before from the browser's own copy while the current one loads. The read
 * goes on as usual and replaces the copy.
 */
export function useContentEditorSavedQueue(input: {
  queryKey: QueryKey;
  enabled: boolean;
  savedQueues: ContentEditorSavedQueues | undefined;
  liveSync: ContentEditorLiveSync | null;
}) {
  const queryClient = useQueryClient();
  const { queryKey, enabled, savedQueues, liveSync } = input;

  useEffect(() => {
    if (!enabled || !savedQueues || !liveSync) return;
    const queryHash = hashKey(queryKey);
    const read = () => queryClient.getQueryState<ContentEditorQueueData>(queryKey);
    let active = true;
    if (read()?.data === undefined) {
      void savedQueues.load(queryHash).then((saved) => {
        // Only while the first read is still on its way: a refusal must not show the copy.
        if (!active || !saved || read()?.data !== undefined || read()?.status === "error") return;
        // The rows' translations go first, so the rows render with them.
        liveSync.acceptQueueTargets(saved.targets);
        queryClient.setQueryData<ContentEditorQueueData>(
          queryKey,
          { pages: [saved.page], pageParams: [{ offset: 0 }] },
          { updatedAt: 0 },
        );
      });
    }
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.query.queryHash !== queryHash) return;
      if (event.action.type !== "error") return;
      const { error } = event.action;
      if (error instanceof GoSvcClientError && FORGET_STATUSES.has(error.status ?? 0)) {
        void savedQueues.remove(queryHash);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled, liveSync, queryClient, queryKey, savedQueues]);
}
