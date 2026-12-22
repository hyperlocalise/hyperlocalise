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
 */
export function useBulkRun() {
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const [isStopping, setIsStopping] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  const run = async <T>(input: Omit<Parameters<typeof runBulk<T>>[0], "onProgress" | "signal">) => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsStopping(false);
    try {
      return await runBulk({ ...input, signal: controller.signal, onProgress: setProgress });
    } finally {
      controllerRef.current = null;
      setProgress(null);
    }
  };

  const stop = () => {
    if (!controllerRef.current) return;
    setIsStopping(true);
    controllerRef.current.abort();
  };

  return { run, stop, progress, isStopping, isRunning: progress !== null };
}
