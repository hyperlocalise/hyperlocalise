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
import { useEffect, useState } from "react";

import { useHarmoniaOffOwner } from "@/lib/harmonia/harmonia-provider";
import { hasIndexedDb } from "@/lib/harmonia/browser-database";
import {
  HARMONIA_DATABASE,
  IndexedDbReplica,
  UNSENT_AFTER_MS,
} from "@/lib/harmonia/indexed-db-replica";
import type { Queue } from "@/lib/harmonia/replica";
import { hasSignedOut } from "@/lib/harmonia/saved-rows";

import { ContentEditorEditsStore } from "./content-editor-edits-store";
import { ContentEditorSavedQueues } from "./content-editor-saved-queues";

/**
 * Edits this browser never sent because the workspace stopped using Harmonia, so that the person
 * can copy them. Null in a workspace that uses it, and when there are none, which is nearly always.
 * It also deletes the copies of files and lists that Harmonia kept here.
 */
export function useContentEditorUnsentEdits() {
  const owner = useHarmoniaOffOwner();
  const [edits, setEdits] = useState<ContentEditorEditsStore | null>(null);
  useEffect(() => {
    if (!owner) return;
    let isOpen = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      void new ContentEditorSavedQueues(owner).clear();
      if (!(await hasIndexedDb(HARMONIA_DATABASE))) return;
      const replica = new IndexedDbReplica(HARMONIA_DATABASE, { hasEnded: hasSignedOut });
      const show = (queue: Queue) => {
        if (!isOpen) return;
        const rejected = queue.rejected ?? [];
        if (queue.edits.length > 0) timer = setTimeout(() => void read(), UNSENT_AFTER_MS);
        if (rejected.length === 0) return setEdits(null);
        const store = new ContentEditorEditsStore(async (mutationIds) =>
          show(await replica.dismiss(owner, mutationIds)),
        );
        store.update({ pending: [], rejected, connection: "online" });
        setEdits(store);
      };
      show(await replica.retire(owner));
    };
    // A browser that refuses storage has nothing to show.
    void read().catch(() => undefined);
    return () => {
      isOpen = false;
      clearTimeout(timer);
      setEdits(null);
    };
  }, [owner]);
  return edits;
}
