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
import type { MemoryEntryReplaceRequest } from "@/lib/go-svc/go-svc-client.types";

import { TM_ENTRY_BULK_BATCH_SIZE } from "./tm-entry-review";

export type TmReplaceResult = {
  updated: number;
  /** Left alone: the text would be empty, too long, or the source of another entry. */
  skipped: number;
  stopped: boolean;
};

/**
 * Replaces in every entry the preview counted, one batch per request, until none is left or the
 * signal aborts between batches. Entries in batches that already finished stay changed.
 */
export async function replaceInTmEntries(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  request: MemoryEntryReplaceRequest;
  /** From the preview. */
  asOf: string;
  onProgress: (updated: number) => void;
  signal: AbortSignal;
}): Promise<TmReplaceResult> {
  const { client, organizationSlug, memoryId, request, asOf } = input;
  let updated = 0;
  let skipped = 0;
  let cursor: string | null = null;
  do {
    if (input.signal.aborted) return { updated, skipped, stopped: true };
    const { replace: batch } = await client.memory.entries.replace(organizationSlug, memoryId, {
      ...request,
      asOf,
      limit: TM_ENTRY_BULK_BATCH_SIZE,
      ...(cursor ? { cursor } : {}),
    });
    updated += batch.updated;
    skipped += batch.skipped;
    cursor = batch.nextCursor;
    input.onProgress(updated);
  } while (cursor);
  return { updated, skipped, stopped: false };
}
