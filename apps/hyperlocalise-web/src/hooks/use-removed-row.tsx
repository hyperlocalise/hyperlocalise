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
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { announce } from "@ui-sdk/core";

import { DONE_MARK_SHOWN_MS, DoneMark } from "@/components/ui/done-mark";

/**
 * Keeps a removed row where it was for two seconds, so people see "Removed" on the row they acted
 * on instead of a list that jumps. Call `remove` when the server has removed it, then fetch the
 * list again. Render `rows` instead of the list, `markAt(key)` beside the row's name, and no
 * buttons in a row that has a mark. With `canUndo` the row stays until `clear`, for a list whose
 * rows can come back: give that row an Undo button.
 */
export function useRemovedRow<T>(items: readonly T[], keyOf: (item: T) => string) {
  const [removed, setRemoved] = useState<{ item: T; index: number; label: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const removedKey = removed ? keyOf(removed.item) : null;
  const rows = useMemo(() => {
    if (!removed) {
      return [...items];
    }
    // Until the list is fetched again, the row is still in it.
    const others = items.filter((item) => keyOf(item) !== removedKey);
    others.splice(removed.index, 0, removed.item);
    return others;
  }, [items, keyOf, removed, removedKey]);

  return {
    rows,
    remove(item: T, label: string, { canUndo = false }: { canUndo?: boolean } = {}) {
      const index = rows.findIndex((row) => keyOf(row) === keyOf(item));
      window.clearTimeout(timer.current);
      setRemoved({ item, index: index < 0 ? rows.length : index, label });
      announce(label);
      if (!canUndo) {
        timer.current = window.setTimeout(() => setRemoved(null), DONE_MARK_SHOWN_MS);
      }
    },
    clear() {
      window.clearTimeout(timer.current);
      setRemoved(null);
    },
    markAt: (key: string): ReactNode =>
      removed && removedKey === key ? <DoneMark>{removed.label}</DoneMark> : null,
  };
}

export type RemovedRowState<T> = ReturnType<typeof useRemovedRow<T>>;
