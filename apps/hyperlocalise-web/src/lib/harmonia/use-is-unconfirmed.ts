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
import { hashKey, notifyManager, type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { isUnconfirmed } from "./saved-answers";

/**
 * Whether a query shows an earlier visit's answer, which REST is being asked to confirm. That is good
 * to look at, but not to choose something by, or to say that something is missing.
 */
export function useIsUnconfirmed(queryKey: QueryKey) {
  const cache = useQueryClient().getQueryCache();
  const queryHash = hashKey(queryKey);
  const subscribe = useCallback(
    (onChange: () => void) => cache.subscribe(notifyManager.batchCalls(onChange)),
    [cache],
  );
  return useSyncExternalStore(
    subscribe,
    () => isUnconfirmed(cache, queryHash),
    () => false,
  );
}
