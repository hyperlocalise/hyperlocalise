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
import { useEffect, useSyncExternalStore } from "react";

import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";

const subscribeToNothing = () => () => {};

/**
 * A number of a page as it was on the last visit in this browser, such as how many rows a list had,
 * so that a loading page can leave the right room. `null` when there is none, and on the server.
 *
 * `current` is the number now, `null` while the page loads.
 */
export function useLastVisit(id: string, current: number | null) {
  const key = `hyperlocalise:last-visit:v1:${id}`;
  const saved = useSyncExternalStore(
    subscribeToNothing,
    () => readBrowserLocalStorageItem(key),
    () => null,
  );
  useEffect(() => {
    if (current !== null) writeBrowserLocalStorageItem(key, String(current));
  }, [current, key]);

  const last = saved === null ? Number.NaN : Number(saved);
  return Number.isFinite(last) && last >= 0 ? last : null;
}

const DEFAULT_LOADING_ROWS = 3;
const MAX_LOADING_ROWS = 8;

/** How many rows a loading list shows: as many as on the last visit, up to eight. */
export function useLoadingRows(id: string, count: number | null) {
  const last = useLastVisit(id, count);
  return last === null ? DEFAULT_LOADING_ROWS : Math.min(Math.max(last, 1), MAX_LOADING_ROWS);
}
