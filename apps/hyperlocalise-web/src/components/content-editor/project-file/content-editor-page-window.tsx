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
import { createContext, useContext, useLayoutEffect, useRef, type RefObject } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";

type ContentEditorPageWindowValue = {
  hasPreviousPage: boolean;
  isFetchingPage: boolean;
  /** Returns whether a fetch started. A skipped request (another fetch running) is retried. */
  loadPreviousPage: () => boolean;
};

const Context = createContext<ContentEditorPageWindowValue>({
  hasPreviousPage: false,
  isFetchingPage: false,
  loadPreviousPage: () => false,
});
export const ContentEditorPageWindowProvider = Context.Provider;

/** Anchor by stable segment identity rather than an index that changes when a page is evicted. */
export function useEditorPageWindow(
  segments: readonly { id: string }[],
  scrollRef: RefObject<HTMLDivElement | null>,
  virtualizer: Virtualizer<HTMLDivElement, Element>,
) {
  const pagination = useContext(Context);
  const anchor = useRef<{ id: string; delta: number } | null>(null);
  const previousWindow = useRef<string | undefined>(undefined);
  const restoring = useRef(false);
  const requestedFirst = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const first = segments[0]?.id;
    const windowKey = `${first ?? ""}:${segments.at(-1)?.id ?? ""}:${segments.length}`;
    if (
      previousWindow.current !== undefined &&
      windowKey !== previousWindow.current &&
      anchor.current
    ) {
      const index = segments.findIndex((segment) => segment.id === anchor.current?.id);
      if (index >= 0) {
        restoring.current = true;
        const offset = virtualizer.getOffsetForIndex?.(index, "start")?.[0];
        if (offset !== undefined) virtualizer.scrollToOffset?.(offset + anchor.current.delta);
        restoring.current = false;
      }
    }
    previousWindow.current = windowKey;
    const element = scrollRef.current;
    if (!element) return;
    const capture = () => {
      if (restoring.current) return;
      const item = virtualizer.getVirtualItems().find((row) => row.end > element.scrollTop);
      if (item && segments[item.index])
        anchor.current = { id: segments[item.index].id, delta: element.scrollTop - item.start };
      if (
        element.scrollTop < 160 &&
        pagination.hasPreviousPage &&
        !pagination.isFetchingPage &&
        requestedFirst.current !== first
      ) {
        // Only remember requests that started. A background refetch makes the query skip
        // the call, and remembering it would block every later attempt at this window.
        if (pagination.loadPreviousPage()) requestedFirst.current = first;
      }
    };
    capture();
    element.addEventListener("scroll", capture, { passive: true });
    return () => element.removeEventListener("scroll", capture);
  }, [segments, scrollRef, virtualizer, pagination]);
  useLayoutEffect(() => {
    if (!pagination.isFetchingPage) requestedFirst.current = undefined;
  }, [pagination.isFetchingPage]);
}
