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
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

export type BulkProgress = {
  /** Items the run is finished with, whether they were saved or failed. */
  completed: number;
  failed: number;
  total: number;
};

export type BulkResult<T> = {
  succeeded: T[];
  failed: T[];
  /** Items never tried, because the run was stopped. */
  skipped: T[];
  /** The first error, for a message that names the cause. */
  firstError: unknown;
};

/**
 * Runs a bulk action over a list from the browser, in batches, and reports a real count after each
 * one. A batch that throws counts its items as failed and the run goes on, so one bad item never
 * costs the rest. Aborting `signal` stops before the next batch; what is saved stays saved.
 */
export async function runBulk<T, Response = unknown>({
  items,
  run,
  failedItems,
  batchSize = 1,
  concurrency = 1,
  onProgress,
  signal,
}: {
  items: readonly T[];
  run: (batch: T[]) => Promise<Response>;
  /** For a request that reports each item: the items of the batch it could not do. */
  failedItems?: (response: Response, batch: T[]) => T[];
  /** How many items one request takes. Use the API's own limit. */
  batchSize?: number;
  concurrency?: number;
  onProgress?: (progress: BulkProgress) => void;
  signal?: AbortSignal;
}): Promise<BulkResult<T>> {
  const batches: T[][] = [];
  for (let offset = 0; offset < items.length; offset += batchSize) {
    batches.push(items.slice(offset, offset + batchSize));
  }

  let completed = 0;
  let failedCount = 0;
  let firstError: unknown;
  const report = () => onProgress?.({ completed, failed: failedCount, total: items.length });

  report();
  const outcomes = await mapWithConcurrency(
    batches,
    concurrency,
    async (batch): Promise<Pick<BulkResult<T>, "succeeded" | "failed" | "skipped">> => {
      if (signal?.aborted) return { succeeded: [], failed: [], skipped: batch };
      let failed: T[];
      try {
        const response = await run(batch);
        failed = failedItems?.(response, batch) ?? [];
      } catch (error) {
        firstError ??= error;
        failed = batch;
      }
      completed += batch.length;
      failedCount += failed.length;
      report();
      const failedSet = new Set(failed);
      return { succeeded: batch.filter((item) => !failedSet.has(item)), failed, skipped: [] };
    },
  );

  return {
    succeeded: outcomes.flatMap((outcome) => outcome.succeeded),
    failed: outcomes.flatMap((outcome) => outcome.failed),
    skipped: outcomes.flatMap((outcome) => outcome.skipped),
    firstError,
  };
}
