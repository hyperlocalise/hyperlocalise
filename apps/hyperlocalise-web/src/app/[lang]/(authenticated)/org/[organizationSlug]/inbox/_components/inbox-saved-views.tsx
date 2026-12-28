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
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";

import type { InboxListFilters } from "@/packages/inbox/browsing-inbox/inbox-list-filters";
import { inboxViewFormat } from "@/packages/inbox/browsing-inbox/inbox-view-format";

/** The person's saved views of the Inbox, and the form for one. */
export function InboxSavedViews({
  organizationSlug,
  filters,
  onOpen,
}: {
  organizationSlug: string;
  filters: InboxListFilters;
  onOpen: (filters: InboxListFilters) => void;
}) {
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "inbox",
    format: inboxViewFormat,
    state: filters,
    onOpen,
  });
  return (
    <>
      {/* The list is narrow, so the rest are in the menu. */}
      <ViewToolbarSavedViews savedViews={savedViews} maxVisibleSavedViews={2} />
      <SavedViewEditor savedViews={savedViews} />
    </>
  );
}
