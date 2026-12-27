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
import { useCallback, useState, type ReactNode } from "react";

import { useLastVisit } from "@/lib/primitives/last-visit/use-last-visit";

/** The height a part of the page had on the last visit, and the ref that measures it now. */
export function useKeptHeight(id: string, isLoading: boolean, isEmpty = false) {
  const [height, setHeight] = useState<number | null>(null);
  const lastHeight = useLastVisit(id, isLoading ? null : isEmpty ? 0 : height);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(Math.round(element.offsetHeight)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { lastHeight, measure };
}

/**
 * Parts of the page that only the loaded data decides on, above parts that always show. While they
 * load it leaves the room they took on the last visit, so what is below stays in place.
 */
export function KeptRoom({
  id,
  isLoading,
  isEmpty,
  children,
}: {
  id: string;
  isLoading: boolean;
  isEmpty: boolean;
  children: ReactNode;
}) {
  const { lastHeight, measure } = useKeptHeight(id, isLoading, isEmpty);

  if (isLoading) {
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- a measured height, which Box has no size for
    return lastHeight ? <div aria-hidden style={{ height: lastHeight }} /> : null;
  }
  if (isEmpty) return null;
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- measured by its ref; the gap is that of PageShell
    <div ref={measure} className="flex flex-col gap-4">
      {children}
    </div>
  );
}
