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
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { useOptionalAppShellStore } from "./app-shell-store-context";

/**
 * Keeps what a list shows, such as its search and filters, for people who go back to it. Use it for
 * a list that does not write them to its address. A list that is opened from the navigation starts
 * without them.
 *
 * `name` tells the lists of one page apart, and `value` must survive `JSON.stringify`.
 */
export function useKeptFilters<T>(name: string, value: T, restore: (kept: T) => void) {
  const trail = useOptionalAppShellStore()?.trail;
  const hasRestoredRef = useRef(false);
  const onRestore = useEffectEvent(restore);
  const written = JSON.stringify(value);

  // Before the first paint, so that the unfiltered list does not flash.
  useLayoutEffect(() => {
    if (!trail || hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    const kept = trail.keptText(name);
    if (kept !== undefined) onRestore(JSON.parse(kept) as T);
  }, [name, trail]);

  useEffect(() => {
    trail?.keep(name, written);
  }, [name, trail, written]);
}
