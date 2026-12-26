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
import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * How much of the bar has to go to fit the room it has: 0 is nothing, up to `mostHidden`. The
 * numbers and the names have a different length in every file and language, so it measures them
 * instead of trusting the width of the window. It starts over when `contentKey` changes.
 */
export function useFittingDetail(
  ref: RefObject<HTMLElement | null>,
  { mostHidden, contentKey }: { mostHidden: number; contentKey: string },
) {
  const [hidden, setHidden] = useState({ level: 0, contentKey });
  /** The width that each level turned out to need. */
  const needed = useRef<number[]>([]);
  const level = hidden.contentKey === contentKey ? hidden.level : 0;

  useLayoutEffect(() => {
    needed.current = [];
  }, [contentKey]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const fit = () => {
      if (element.scrollWidth > element.clientWidth && level < mostHidden) {
        needed.current[level] = element.scrollWidth;
        setHidden({ level: level + 1, contentKey });
      } else if (level > 0 && element.clientWidth >= (needed.current[level - 1] ?? 0)) {
        setHidden({ level: level - 1, contentKey });
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [contentKey, level, mostHidden, ref]);

  return level;
}
