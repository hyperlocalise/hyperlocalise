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
import { useEffect, useState } from "react";

const REFRESH_MS = 60_000;

const listeners = new Set<(now: number) => void>();
let timer: ReturnType<typeof setInterval> | undefined;

/** One timer for every time on the page, and none when there are no times. */
function onMinute(listener: (now: number) => void) {
  listeners.add(listener);
  timer ??= setInterval(() => {
    const now = Date.now();
    for (const listen of listeners) listen(now);
  }, REFRESH_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    timer = undefined;
  };
}

/** The current time, new every minute. `fixed` stops the clock at that moment. */
export function useNow(fixed?: number): number {
  const [clock, setClock] = useState(() => Date.now());
  const follows = fixed === undefined;
  useEffect(() => (follows ? onMinute(setClock) : undefined), [follows]);
  return fixed ?? clock;
}
