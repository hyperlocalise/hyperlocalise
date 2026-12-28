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
import { useState, type KeyboardEvent, type PointerEvent } from "react";

/**
 * Lets people read a chart point by point, with a pointer, a finger or the arrow keys. `bars` have a
 * slot each; the points of a line reach from one edge to the other.
 */
export function useChartReader({ count, shape }: { count: number; shape: "bars" | "line" }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const last = count - 1;
  // Data can get shorter while a point is active.
  const active = chosen === null ? null : Math.min(chosen, last);
  const choose = (index: number) => setChosen(Math.min(Math.max(index, 0), last));

  const chooseAt = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = box.width ? (event.clientX - box.left) / box.width : 1;
    choose(shape === "bars" ? Math.floor(share * count) : Math.round(share * last));
  };

  return {
    active,
    /** For the element that covers the plot and nothing more. Give it a name and `aria-valuetext`. */
    readerProps: {
      // A read-only slider lets screen readers step through the points like a keyboard user does.
      role: "slider",
      tabIndex: 0,
      "aria-readonly": true,
      "aria-valuemin": 0,
      "aria-valuemax": last,
      "aria-valuenow": active ?? last,
      onPointerMove: chooseAt,
      onPointerDown: chooseAt,
      onPointerLeave: (event: PointerEvent<HTMLElement>) => {
        // A finger leaves as soon as it lifts, and people still want to read what they tapped.
        if (event.pointerType !== "touch") setChosen(null);
      },
      onFocus: () => setChosen((index) => index ?? last),
      onBlur: () => setChosen(null),
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const from = active ?? last;
        const next = {
          ArrowLeft: from - 1,
          ArrowDown: from - 1,
          ArrowRight: from + 1,
          ArrowUp: from + 1,
          Home: 0,
          End: last,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        choose(next);
      },
    } as const,
  };
}

/** Where a point is, in percent of the plot's width. */
export function pointCenter(index: number, count: number, shape: "bars" | "line") {
  if (shape === "bars") return ((index + 0.5) / count) * 100;
  return count > 1 ? (index / (count - 1)) * 100 : 50;
}
