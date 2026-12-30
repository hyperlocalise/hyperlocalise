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

/** One source text and its translation in a memory. */
export type MemoryEntry = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  /** Where it came from, such as `manual` or `import`. */
  provenance: string;
  reviewStatus: string;
  version: number;
  updatedAt: string;
  createdByUserId?: string | null;
  importBatchId?: string | null;
  /** How often it was suggested. Left out while nobody counts. */
  suggestedCount?: number;
};

/** Since when suggestions are counted. Null until the first one. */
export type MemoryEntryUsage = {
  countedSince: string | null;
  /** When entries with no suggestion in six months can first be told. */
  unusedKnownFrom: string | null;
};

export const MEMORY_ENTRY_REVIEW_STATUSES = ["approved", "pending", "rejected"] as const;
export type MemoryEntryReviewStatus = (typeof MEMORY_ENTRY_REVIEW_STATUSES)[number];

/**
 * The states an entry can be found in. An archived one is never suggested. People archive entries
 * where they clean up a memory, and not where they review one.
 */
export const MEMORY_ENTRY_SHOWN_STATUSES = [...MEMORY_ENTRY_REVIEW_STATUSES, "archived"] as const;
export type MemoryEntryShownStatus = (typeof MEMORY_ENTRY_SHOWN_STATUSES)[number];

/** An unknown status counts as a draft. */
export function parseMemoryEntryReviewStatus(status: string): MemoryEntryReviewStatus {
  return status === "approved" || status === "rejected" ? status : "pending";
}
