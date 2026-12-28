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
import { type ReactNode, useState } from "react";

import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import { ReportsFilterBar } from "@/packages/reports/filtering-reports/reports-filter-bar";
import type {
  ReportsTab,
  ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";
import type { ReportWeekStart } from "@/packages/reports/measuring-work/report-units";
import { picksPeople, TAB_FILTERS } from "@/packages/reports/filtering-reports/use-reports-filters";

import { useReportPeople } from "./use-report-people";
import { useTaskLookup, useTaskSearch } from "./use-task-search";
import { WorkspaceTasksPicker } from "./workspace-task-pickers";

/** The open report's filters, with the workspace's tasks and people to choose from. */
export function WorkspaceReportsFilterBar({
  organizationSlug,
  tab,
  state,
  settings,
  ...bar
}: {
  organizationSlug: string;
  tab: ReportsTab;
  state: ReportsUrlState;
  settings: ReportSettings;
  fixedProjectId?: string;
  weekStart?: ReportWeekStart;
  onChange: (change: Partial<ReportsUrlState>) => void;
  onOpenRates: () => void;
  leading?: ReactNode;
}) {
  const oneTask = TAB_FILTERS[tab].task === "one";
  // Tasks are too many to load whole, so the server finds them, once the field is first opened.
  const [tasksWanted, setTasksWanted] = useState(false);
  const taskSearch = useTaskSearch({
    organizationSlug,
    projectId: state.projectId,
    enabled: oneTask && tasksWanted,
  });
  const chosenTask = useTaskLookup(organizationSlug, oneTask && state.jobId ? [state.jobId] : []);
  const people = useReportPeople(organizationSlug, picksPeople(tab, settings));
  const members = (people.data?.members ?? []).flatMap(
    ({ userId, displayName, avatarUrl, status }) =>
      userId && status === "active" ? [{ userId, name: displayName, avatarUrl }] : [],
  );
  return (
    <ReportsFilterBar
      {...bar}
      tab={tab}
      state={state}
      settings={settings}
      taskSearch={{ ...taskSearch, onOpen: () => setTasksWanted(true) }}
      chosenTask={chosenTask}
      people={{ members, loading: people.isLoading }}
      tasksPicker={
        <WorkspaceTasksPicker
          organizationSlug={organizationSlug}
          projectId={state.projectId}
          value={state.jobIds}
          onChange={(jobIds) => bar.onChange({ jobIds })}
        />
      }
    />
  );
}
