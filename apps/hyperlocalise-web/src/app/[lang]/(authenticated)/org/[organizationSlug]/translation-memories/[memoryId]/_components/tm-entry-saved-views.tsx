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
import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import { MEMORY_ENTRIES_TABLE_ID } from "@/packages/memories/browsing-entries/memory-entries-table";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";

import type { TmEntryListUrlState } from "../store/tm-entry-list-state";
import { tmEntryViewFormat } from "./tm-entry-view-format";

/** The person's saved views of entries, above the review states, and the form for one. */
export function TmEntrySavedViews({
  organizationSlug,
  memoryId,
  state,
  onOpen,
}: {
  organizationSlug: string;
  memoryId: string;
  state: TmEntryListUrlState;
  onOpen: (state: TmEntryListUrlState) => void;
}) {
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "translation-memory-entries",
    format: tmEntryViewFormat(memoryId),
    state,
    onOpen,
    tableId: MEMORY_ENTRIES_TABLE_ID,
  });
  return (
    <>
      <ViewToolbarSavedViews savedViews={savedViews} />
      <SavedViewEditor savedViews={savedViews} />
    </>
  );
}
