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
import type { MemoryEntryReviewStatus } from "@/packages/memories/describing-entries/memory-entry";

/** Where an entry can come from. */
export const MEMORY_ENTRY_ORIGINS = [
  "manual",
  "import",
  "sync",
  "file_job",
  "approved_job",
] as const;

/** What narrows and orders the list of entries. */
export type MemoryEntryFilters = {
  search: string;
  sourceLocale?: string;
  targetLocale?: string;
  reviewStatus?: MemoryEntryReviewStatus;
  sameAsSource?: boolean;
  origin?: string;
  provider?: string;
  createdByUserId?: string;
  /** A day, or a period such as `last_7_days` that keeps up with today. */
  modifiedFrom?: string;
  modifiedTo?: string;
  importBatchId?: string;
  neverSuggested?: boolean;
  sort: "created_at" | "updated_at";
  sortDir: "asc" | "desc";
};
