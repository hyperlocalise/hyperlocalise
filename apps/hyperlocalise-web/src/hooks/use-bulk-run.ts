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
import { useRef, useState } from "react";

import { runBulk, type BulkProgress } from "@/lib/primitives/run-bulk/run-bulk";

/**
 * `runBulk` with the state `OperationProgress` needs. Leaving the screen does not stop a run; only
 * `stop` does, and it takes effect before the next batch.
 *
 * One run goes at a time. "Try again" in a toast stays clickable while another run is going, so a
 * run asked for meanwhile waits its turn. `action` names the run that is going, for its label.
 */
export function useBulkRun<Action extends string>() {
  const [current, setCurrent] = useState<{ action: Action; progress: BulkProgress } | null>(null);
  const [isStopping, setIsStopping] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  const lastRunRef = useRef<Promise<void> | null>(null);

  const run = <T, Response = unknown>(
    action: Action,
    input: Omit<Parameters<typeof runBulk<T, Response>>[0], "onProgress" | "signal">,
  ) => {
    const start = async () => {
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsStopping(false);
      try {
        return await runBulk({
          ...input,
          signal: controller.signal,
          onProgress: (progress) => setCurrent({ action, progress }),
        });
      } finally {
        controllerRef.current = null;
        setCurrent(null);
      }
    };
    const result = lastRunRef.current ? lastRunRef.current.then(start) : start();
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    lastRunRef.current = settled;
    void settled.then(() => {
      if (lastRunRef.current === settled) lastRunRef.current = null;
    });
    return result;
  };

  const stop = () => {
    if (!controllerRef.current) return;
    setIsStopping(true);
    controllerRef.current.abort();
  };

  return {
    run,
    stop,
    action: current?.action ?? null,
    progress: current?.progress ?? null,
    isStopping,
    isRunning: current !== null,
  };
}
