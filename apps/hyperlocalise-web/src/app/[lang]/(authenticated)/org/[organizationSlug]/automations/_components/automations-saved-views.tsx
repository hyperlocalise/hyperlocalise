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

import type { AutomationFilters } from "@/packages/automations/tracking-automations/tracked-automation";
import { automationsViewFormat } from "@/packages/automations/tracking-automations/automations-view-format";

/** The person's saved views of automations, above the list and its filters, and the form for one. */
export function AutomationsSavedViews({
  organizationSlug,
  offersProject,
  offersType,
  filters,
  onOpen,
}: {
  organizationSlug: string;
  offersProject: boolean;
  offersType: boolean;
  filters: AutomationFilters;
  onOpen: (filters: AutomationFilters) => void;
}) {
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "automations",
    format: automationsViewFormat({ offersProject, offersType }),
    state: filters,
    onOpen,
  });
  return (
    <>
      <ViewToolbarSavedViews savedViews={savedViews} />
      <SavedViewEditor savedViews={savedViews} />
    </>
  );
}
