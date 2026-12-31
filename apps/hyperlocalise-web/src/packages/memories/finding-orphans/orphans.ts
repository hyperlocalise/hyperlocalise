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
import type { MemoryEntry } from "@/packages/memories/describing-entries/memory-entry";

/** Why the text of an entry is in no project any more, in the order people clean up. */
export const ORPHAN_REASONS = ["projectDeleted", "textRemoved", "textChanged"] as const;
export type OrphanReason = (typeof ORPHAN_REASONS)[number];

/** An entry whose source text no project has any more. */
export type Orphan = {
  entry: MemoryEntry;
  /** Null for a deleted project, and for one that the reader can't open. */
  projectName: string | null;
  /** The new text of the string, where it has one. */
  currentSourceText: string | null;
  lastSuggestedAt: string | null;
};

export type OrphanCount = { reason: OrphanReason; targetLocale: string; entries: number };

/** How many entries there are for a reason, in one target language or in all. */
export function countOrphans(
  counts: readonly OrphanCount[],
  reason: OrphanReason,
  language: string | null = null,
) {
  return counts.reduce(
    (sum, count) =>
      count.reason === reason && (language === null || count.targetLocale === language)
        ? sum + count.entries
        : sum,
    0,
  );
}

/** What to show first: the reason that was chosen while it has entries, or the first that has. */
export function shownOrphanReason(counts: readonly OrphanCount[], chosen: OrphanReason | null) {
  const found = ORPHAN_REASONS.filter((reason) => countOrphans(counts, reason) > 0);
  return chosen !== null && found.includes(chosen) ? chosen : (found[0] ?? null);
}
