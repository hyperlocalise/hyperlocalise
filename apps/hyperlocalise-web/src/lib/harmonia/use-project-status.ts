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

import { useHarmoniaReads } from "./harmonia-provider";

/** The rows of a project's status that a page can follow. */
export type ProjectStatusKind = "jobs" | "scans" | "imports";

/** Changes closer together than this are answered with one read. */
const MIN_REFRESH_INTERVAL_MS = 1000;

/**
 * Calls back when a project's jobs, QA scans or source file imports change, so that a page need not
 * poll them. It says what changed; the page reads the rest over REST. It also calls back once when
 * it starts to follow, since something may have changed after the page last read.
 *
 * Without live sync, or while it is down, `onLive` stays false and the page polls: use
 * {@link livePollInterval}. Follow only while work is going on. Then nothing connects for a page
 * that has nothing to wait for.
 */
export function useProjectStatusChanges({
  projectId,
  kind,
  ids,
  enabled,
  onChange,
  onLive,
  minIntervalMs = MIN_REFRESH_INTERVAL_MS,
}: {
  projectId: string;
  kind: ProjectStatusKind;
  /** The rows to follow. Leave it out for all of them. */
  ids?: readonly string[];
  enabled: boolean;
  /** Gets the ids that changed. */
  onChange: (ids: readonly string[]) => void;
  onLive: (isLive: boolean) => void;
  minIntervalMs?: number;
}) {
  const reads = useHarmoniaReads();
  const latest = useRef({ ids, onChange, onLive });
  latest.current = { ids, onChange, onLive };
  // A row followed later than the others may have changed before that too.
  const followed = ids?.join("\n");

  useEffect(() => {
    if (!reads || !enabled) return;
    let isLive = false;
    let previous: ReadonlyMap<string, unknown> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshedAt = 0;
    const changed = new Set<string>();
    const refresh = () => {
      timer = undefined;
      refreshedAt = Date.now();
      const ids = [...changed];
      changed.clear();
      latest.current.onChange(ids);
    };
    const unsubscribe = reads.subscribeToStatus(projectId, (view) => {
      const nowLive = view.status === "live";
      if (nowLive !== isLive) {
        isLive = nowLive;
        latest.current.onLive(isLive);
      }
      if (!isLive) {
        previous = undefined;
        return;
      }
      const rows: ReadonlyMap<string, unknown> = view[kind];
      const wanted = latest.current.ids ?? new Set([...rows.keys(), ...(previous?.keys() ?? [])]);
      const isFirst = previous === undefined;
      for (const id of wanted) if (isFirst || rows.get(id) !== previous?.get(id)) changed.add(id);
      previous = rows;
      if (!isFirst && changed.size === 0) return;
      timer ??= setTimeout(refresh, Math.max(0, refreshedAt + minIntervalMs - Date.now()));
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
      if (isLive) latest.current.onLive(false);
    };
  }, [enabled, followed, kind, minIntervalMs, projectId, reads]);
}

/** How often to poll something that is followed live: not at all, unless its last read failed. */
export function livePollInterval(
  isLive: boolean,
  query: { state: { status: string } },
  intervalMs: number,
) {
  return isLive && query.state.status !== "error" ? false : intervalMs;
}
