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
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { MemoryInterchangeFormat } from "@/lib/memory/interchange-formats";

import type { TmEntryBulkTarget } from "./tm-entry-review";
import { ACTIVE_MEMORY_INTERCHANGE_STATUSES } from "./tm-import-history-summary";

const POLL_INTERVAL_MS = 1500;

function wait(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, milliseconds);
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
}

/**
 * Exports the entries a bulk action would touch, and waits for the file. A worker reads the
 * entries, so they must not be deleted before this resolves.
 */
export async function exportTmSelection(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  target: TmEntryBulkTarget;
  format: MemoryInterchangeFormat;
  metadata: string;
  fallbackMessage: string;
  signal?: AbortSignal;
  pollIntervalMs?: number;
}): Promise<{ blob: Blob; filename: string; count: number }> {
  const { client, organizationSlug, memoryId, target, format, signal } = input;
  try {
    const { attemptId } = await client.memory.entries.createSelectionExport(
      organizationSlug,
      memoryId,
      target.kind === "matching"
        ? { filters: target.filters }
        : { entryIds: target.entries.map((entry) => entry.id) },
      { format, metadata: input.metadata },
      { signal },
    );
    for (;;) {
      const { memoryImportAttempt: attempt } = await client.memory.importAttempts.get(
        organizationSlug,
        memoryId,
        attemptId,
        { signal },
      );
      if (attempt.status === "completed" && attempt.resultReady) {
        const signed = await client.memory.importAttempts.downloadUrl(
          organizationSlug,
          memoryId,
          attemptId,
          { signal },
        );
        const response = await fetch(signed.url, { signal });
        if (!response.ok) throw new Error(input.fallbackMessage);
        const entries = attempt.counts?.entries;
        return {
          blob: await response.blob(),
          filename: signed.filename ?? `translation-memory.${format}`,
          count: typeof entries === "number" ? entries : 0,
        };
      }
      if (
        !ACTIVE_MEMORY_INTERCHANGE_STATUSES.has(attempt.status) &&
        attempt.status !== "completed"
      ) {
        throw new Error(attempt.failureMessage?.trim() || input.fallbackMessage);
      }
      await wait(input.pollIntervalMs ?? POLL_INTERVAL_MS, signal);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(goSvcErrorMessage(error, input.fallbackMessage), { cause: error });
  }
}
