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

/** Which entries are selected. The app keeps it, because its dialogs use it too. */
export interface MemoryEntrySelection {
  readonly selectedEntryIds: readonly string[];
  /** Every entry that matches the filters, not only those on this page. */
  readonly allMatchingSelected: boolean;
  toggleEntryId(entryId: string, selected: boolean): void;
  setVisibleSelection(visibleEntryIds: string[], selected: boolean): void;
  selectAllMatching(): void;
  clearSelection(): void;
}

/** What a selection means for the entries of this page, out of all that match. */
export function selectedMemoryEntries(
  selection: Pick<MemoryEntrySelection, "selectedEntryIds" | "allMatchingSelected">,
  entries: readonly MemoryEntry[],
  total: number,
) {
  const selected = entries.filter((entry) => selection.selectedEntryIds.includes(entry.id));
  const isPageSelected = entries.length > 0 && selected.length === entries.length;
  const isEveryMatch = selection.allMatchingSelected && isPageSelected;
  return {
    /** The selected entries of this page. */
    entries: selected,
    isPageSelected,
    isEveryMatch,
    count: isEveryMatch ? total : selected.length,
  };
}
