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
import { useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";

import type { ContentEditorQueueSync } from "../queue-sync/content-editor-queue-sync";
import { registerContentEditorLiveSync } from "./content-editor-live-registry";
import { ContentEditorLiveSync } from "./content-editor-live-sync";
import { ContentEditorSavedQueues } from "./content-editor-saved-queues";

/** The open editor's live reads, or null when its workspace or project does not have them. */
export function useContentEditorLiveReads(input: {
  queueSync: ContentEditorQueueSync;
  enabled: boolean;
}) {
  const reads = useHarmoniaReads();
  const queryClient = useQueryClient();
  const { queueSync, enabled } = input;
  const live = useMemo(
    () =>
      enabled && reads
        ? {
            sync: new ContentEditorLiveSync(queryClient, reads, queueSync),
            savedQueues: new ContentEditorSavedQueues(reads.owner),
          }
        : null,
    [enabled, queryClient, queueSync, reads],
  );
  const sync = live?.sync;
  useEffect(() => {
    if (!sync) return;
    sync.start();
    const unregister = registerContentEditorLiveSync(queryClient, sync);
    return () => {
      unregister();
      sync.dispose();
    };
  }, [queryClient, sync]);
  return live;
}
