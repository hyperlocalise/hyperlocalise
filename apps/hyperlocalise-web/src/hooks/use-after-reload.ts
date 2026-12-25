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
import { useEffect, useRef, useState } from "react";

/**
 * Says what a change did once the page has loaded the changed list again, so that the result shows
 * on the new row and not on the old one. Call `start` just before asking for the list again. Until
 * it has loaded, `change` is what `start` was given: use it to keep showing the old list instead of
 * a skeleton. `scope` names what the page shows, such as a string: a change to another one is
 * forgotten.
 */
export function useAfterReload<T>({
  isLoading,
  scope,
  onLoaded,
}: {
  isLoading: boolean;
  scope: string;
  onLoaded: (change: T) => void;
}) {
  const [pending, setPending] = useState<{ change: T; scope: string } | null>(null);
  const onLoadedRef = useRef(onLoaded);
  useEffect(() => {
    onLoadedRef.current = onLoaded;
  });

  useEffect(() => {
    if (!pending) return;
    if (pending.scope !== scope) {
      setPending(null);
    } else if (!isLoading) {
      setPending(null);
      onLoadedRef.current(pending.change);
    }
  }, [isLoading, pending, scope]);

  return {
    change: isLoading && pending?.scope === scope ? pending.change : null,
    start: (change: T) => setPending({ change, scope }),
  };
}
