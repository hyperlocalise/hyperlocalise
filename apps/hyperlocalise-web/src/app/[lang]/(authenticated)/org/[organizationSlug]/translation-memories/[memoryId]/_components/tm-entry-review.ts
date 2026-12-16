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
import type { MemoryEntryReviewSummary } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { TmEntryBulkFilters } from "./tm-entry-list-state";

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

export async function bulkReviewTmEntries(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  target: TmEntryBulkTarget;
  reviewStatus: "approved" | "rejected";
  fallbackMessage: string;
}): Promise<{ updated: number }> {
  const body = await withGoSvcErrorMessage(
    input.client.memory.entries.bulkReview(
      input.organizationSlug,
      input.memoryId,
      input.target.kind === "matching"
        ? { filters: input.target.filters, reviewStatus: input.reviewStatus }
        : { entries: input.target.entries, reviewStatus: input.reviewStatus },
    ),
    input.fallbackMessage,
  );
  return body.bulkReview;
}

export async function bulkDeleteTmEntries(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  target: TmEntryBulkTarget;
  fallbackMessage: string;
}): Promise<{ deleted: number }> {
  const body = await withGoSvcErrorMessage(
    input.client.memory.entries.bulkDelete(
      input.organizationSlug,
      input.memoryId,
      input.target.kind === "matching"
        ? { filters: input.target.filters }
        : { entryIds: input.target.entries.map((entry) => entry.id) },
    ),
    input.fallbackMessage,
  );
  return body.bulkDelete;
}
