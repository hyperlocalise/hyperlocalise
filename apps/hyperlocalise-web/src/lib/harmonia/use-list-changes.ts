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
import { useEffect, useRef } from "react";

import type { ScopeView } from "./harmonia-client";
import { type FollowedList, useHarmoniaReads } from "./harmonia-provider";

/** Changes closer together than this are answered with one read. Everyone in a workspace reads. */
export const LIST_REFRESH_INTERVAL_MS = 5_000;
/** Progress changes with every translation, and takes the server longer to count than a list. */
export const PROGRESS_REFRESH_INTERVAL_MS = 10_000;
/** Every open page hears of a change at the same moment. Each waits up to this long, at random. */
export const LIST_REFRESH_SPREAD_MS = 2_000;

/**
 * Calls back when a list should be read again over REST: after a change, and the first time the list
 * goes live, since it may have changed while nobody told this page. A list that comes back unchanged
 * is not read again. One read runs at a time, and none starts while the page is hidden.
 */
export function useListChanges({
  list,
  projectId,
  enabled = true,
  onChange,
}: {
  list: FollowedList["list"];
  /** The project whose files or progress to follow. The other lists need none. */
  projectId?: string;
  enabled?: boolean;
  /** Reads the list again. Settles once it has. */
  onChange: () => Promise<unknown>;
}) {
  const reads = useHarmoniaReads();
  /** The mark of each list when it was last read, by project. */
  const readMarks = useRef(new Map<string, string>());
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    if (!reads || !enabled) return;
    let followed: FollowedList;
    if (list !== "files" && list !== "progress") followed = { list };
    else if (projectId) followed = { list, projectId };
    else return;
    const id = JSON.stringify([reads.owner.organizationId, list, projectId]);
    const interval = list === "progress" ? PROGRESS_REFRESH_INTERVAL_MS : LIST_REFRESH_INTERVAL_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isReading = false;
    let isStopped = false;
    let refreshedAt = 0;
    let mark: string | undefined;
    const isWaiting = () =>
      mark !== undefined &&
      readMarks.current.get(id) !== mark &&
      document.visibilityState !== "hidden";
    const schedule = () => {
      if (isStopped || isReading || timer !== undefined || !isWaiting()) return;
      const rest = Math.max(0, refreshedAt + interval - Date.now());
      timer = setTimeout(refresh, rest + Math.random() * LIST_REFRESH_SPREAD_MS);
    };
    const refresh = async () => {
      timer = undefined;
      if (!mark || !isWaiting()) return;
      const reading = mark;
      isReading = true;
      refreshedAt = Date.now();
      try {
        await latest.current();
        readMarks.current.set(id, reading);
      } finally {
        isReading = false;
        // What changed during the read may not be in it.
        schedule();
      }
    };
    const listener = (view: ScopeView) => {
      const now = view.status === "live" ? view.lists.get(list)?.mark : undefined;
      if (!now) return;
      mark = now;
      schedule();
    };
    document.addEventListener("visibilitychange", schedule);
    const unsubscribe = reads.subscribeToList(followed, listener);
    return () => {
      isStopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      unsubscribe();
    };
  }, [enabled, list, projectId, reads]);
}
