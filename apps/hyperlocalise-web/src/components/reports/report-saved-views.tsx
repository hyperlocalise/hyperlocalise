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

import { reportViewFormat } from "./report-view-format";
import type {
  ReportsTab,
  ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

/** The person's saved views of every report, above the open report's filters, and the form for one. */
export function ReportSavedViews({
  organizationSlug,
  tabs,
  fixedProjectId,
  state,
  onOpen,
}: {
  organizationSlug: string;
  tabs: readonly ReportsTab[];
  fixedProjectId?: string;
  state: ReportsUrlState;
  onOpen: (state: ReportsUrlState) => void;
}) {
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "reports",
    format: reportViewFormat({ tabs, fixedProjectId }),
    state,
    onOpen,
  });
  return (
    <>
      <ViewToolbarSavedViews savedViews={savedViews} />
      <SavedViewEditor savedViews={savedViews} />
    </>
  );
}
