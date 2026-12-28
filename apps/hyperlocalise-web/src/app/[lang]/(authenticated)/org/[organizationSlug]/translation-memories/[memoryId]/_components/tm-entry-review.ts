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
import type { MemoryEntryBulkReviewStatus } from "@/lib/go-svc/go-svc-memory-api";
import type { MemoryEntryReviewSummary } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { TmEntryBulkFilters } from "../store/tm-entry-list-state";

export const TM_ENTRY_REVIEW_SUMMARY_QUERY_KEY = "translation-memory-review-summary" as const;

const EMPTY_REVIEW_SUMMARY: MemoryEntryReviewSummary = { pending: 0, rejected: 0, sameAsSource: 0 };

export function tmEntryReviewSummaryQueryKey(organizationSlug: string, memoryId: string) {
  return [TM_ENTRY_REVIEW_SUMMARY_QUERY_KEY, organizationSlug, memoryId] as const;
}

async function withGoSvcErrorMessage<T>(request: Promise<T>, fallbackMessage: string): Promise<T> {
  try {
    return await request;
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, fallbackMessage), { cause: error });
  }
}

export async function fetchTmEntryReviewSummary(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  signal?: AbortSignal;
  fallbackMessage: string;
}): Promise<MemoryEntryReviewSummary> {
  // Live provider memories have no stored entries to summarize.
  if (parseLiveProviderMemoryId(input.memoryId)) {
    return EMPTY_REVIEW_SUMMARY;
  }
  const body = await withGoSvcErrorMessage(
    input.client.memory.entries.reviewSummary(input.organizationSlug, input.memoryId, {
      signal: input.signal,
    }),
    input.fallbackMessage,
  );
  return body.reviewSummary;
}

/**
 * What a bulk action covers: the selected rows, or every entry that matches the
 * list's filters ("select all matching").
 */
export type TmEntryBulkTarget =
  | { kind: "entries"; entries: { id: string; version: number }[] }
  | { kind: "matching"; filters: TmEntryBulkFilters };

/**
 * How many entries one request of a "select all matching" action touches. go-svc
 * allows up to 2000; each batch must finish well inside its 30s request timeout.
 */
export const TM_ENTRY_BULK_BATCH_SIZE = 2000;

type BulkBatchResult = { count: number; hasMore: boolean };

/**
 * Runs a "select all matching" action one batch per request until go-svc reports
 * nothing more matches, or until the signal aborts between batches. Entries in
 * batches that already finished stay changed.
 */
async function runTmEntryBatches(input: {
  runBatch: () => Promise<BulkBatchResult>;
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
}): Promise<{ count: number; stopped: boolean }> {
  let count = 0;
  for (;;) {
    if (input.signal?.aborted) {
      return { count, stopped: true };
    }
    const batch = await input.runBatch();
    count += batch.count;
    input.onProgress?.(count);
    // A short batch means nothing more matched. Guard against a batch that
    // touched nothing but still reports more, so the loop cannot spin.
    if (!batch.hasMore || batch.count === 0) {
      return { count, stopped: false };
    }
  }
}

export async function bulkReviewTmEntries(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  target: TmEntryBulkTarget;
  reviewStatus: MemoryEntryBulkReviewStatus;
  fallbackMessage: string;
  onProgress?: (updated: number) => void;
  signal?: AbortSignal;
}): Promise<{ updated: number; stopped: boolean }> {
  const { client, organizationSlug, memoryId, target, reviewStatus, fallbackMessage } = input;
  if (target.kind === "entries") {
    const body = await withGoSvcErrorMessage(
      client.memory.entries.bulkReview(organizationSlug, memoryId, {
        entries: target.entries,
        reviewStatus,
      }),
      fallbackMessage,
    );
    return { updated: body.bulkReview.updated, stopped: false };
  }
  const result = await runTmEntryBatches({
    runBatch: async () => {
      const body = await withGoSvcErrorMessage(
        client.memory.entries.bulkReview(organizationSlug, memoryId, {
          filters: target.filters,
          limit: TM_ENTRY_BULK_BATCH_SIZE,
          reviewStatus,
        }),
        fallbackMessage,
      );
      return { count: body.bulkReview.updated, hasMore: body.bulkReview.hasMore ?? false };
    },
    onProgress: input.onProgress,
    signal: input.signal,
  });
  return { updated: result.count, stopped: result.stopped };
}

export async function bulkDeleteTmEntries(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  target: TmEntryBulkTarget;
  fallbackMessage: string;
  onProgress?: (deleted: number) => void;
  signal?: AbortSignal;
}): Promise<{ deleted: number; stopped: boolean }> {
  const { client, organizationSlug, memoryId, target, fallbackMessage } = input;
  if (target.kind === "entries") {
    const body = await withGoSvcErrorMessage(
      client.memory.entries.bulkDelete(organizationSlug, memoryId, {
        entryIds: target.entries.map((entry) => entry.id),
      }),
      fallbackMessage,
    );
    return { deleted: body.bulkDelete.deleted, stopped: false };
  }
  const result = await runTmEntryBatches({
    runBatch: async () => {
      const body = await withGoSvcErrorMessage(
        client.memory.entries.bulkDelete(organizationSlug, memoryId, {
          filters: target.filters,
          limit: TM_ENTRY_BULK_BATCH_SIZE,
        }),
        fallbackMessage,
      );
      return { count: body.bulkDelete.deleted, hasMore: body.bulkDelete.hasMore ?? false };
    },
    onProgress: input.onProgress,
    signal: input.signal,
  });
  return { deleted: result.count, stopped: result.stopped };
}
