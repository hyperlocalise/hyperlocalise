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
import { flushSync } from "react-dom";
import { announce } from "@ui-sdk/core";

import { DONE_MARK_SHOWN_MS, DoneMark } from "@/components/ui/done-mark";

/** Same as `--duration-exit`, `--duration-move` and `--ease-out-quint`. */
const EXIT_MS = 120;
const MOVE_MS = 200;
const EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

/** Fades a row out, takes it away, and slides the rows below it up into the gap. */
async function closeRow(row: Element | null | undefined, takeAway: () => void) {
  if (!row?.animate) {
    takeAway();
    return;
  }
  const fade = row.animate(
    { opacity: [1, 0] },
    { duration: EXIT_MS, easing: EASING, fill: "forwards" },
  );
  await fade.finished.catch(() => undefined);

  const below: { element: Element; top: number }[] = [];
  for (let next = row.nextElementSibling; next; next = next.nextElementSibling) {
    below.push({ element: next, top: next.getBoundingClientRect().top });
  }
  // At once, so the rows are measured in their new places before the browser paints.
  flushSync(takeAway);
  fade.cancel();

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const { element, top } of below) {
    const distance = top - element.getBoundingClientRect().top;
    if (distance > 0) {
      element.animate(
        { transform: [`translateY(${distance}px)`, "none"] },
        { duration: MOVE_MS, easing: EASING },
      );
    }
  }
}

/**
 * Keeps a removed row where it was for two seconds, so people see "Removed" on the row they acted
 * on instead of a list that jumps. Call `remove` when the server has removed it, then fetch the
 * list again. Render `rows` instead of the list, `markAt(key)` beside the row's name, and no
 * buttons in a row that has a mark. With `canUndo` the row stays until `clear`, for a list whose
 * rows can come back: give that row an Undo button. `scope` names what the list shows, such as its
 * search: the removed row doesn't follow people to another one.
 */
export function useRemovedRow<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  scope: string = "",
) {
  const [last, setRemoved] = useState<{
    item: T;
    index: number;
    label: string;
    scope: string;
  } | null>(null);
  const removed = last?.scope === scope ? last : null;
  const timer = useRef<number | undefined>(undefined);
  const mark = useRef<HTMLSpanElement>(null);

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
    /** True while the list shows a row that is gone, so a list that is now empty stays open for it. */
    hasRemoved: removed !== null,
    remove(item: T, label: string, { canUndo = false }: { canUndo?: boolean } = {}) {
      const index = rows.findIndex((row) => keyOf(row) === keyOf(item));
      window.clearTimeout(timer.current);
      const next = { item, index: index < 0 ? rows.length : index, label, scope };
      setRemoved(next);
      announce(label);
      if (!canUndo) {
        timer.current = window.setTimeout(
          () =>
            void closeRow(mark.current?.closest("li, tr, [role=listitem]"), () =>
              // Another row may have been removed while this one faded.
              setRemoved((current) => (current === next ? null : current)),
            ),
          DONE_MARK_SHOWN_MS,
        );
      }
    },
    clear() {
      window.clearTimeout(timer.current);
      setRemoved(null);
    },
    markAt: (key: string): ReactNode =>
      removed && removedKey === key ? <DoneMark elementRef={mark}>{removed.label}</DoneMark> : null,
  };
}

export type RemovedRowState<T> = ReturnType<typeof useRemovedRow<T>>;
