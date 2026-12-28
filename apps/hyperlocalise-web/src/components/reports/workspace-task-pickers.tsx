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
import { useState } from "react";

import type { FieldWidth } from "@/components/ui/field";
import type { ReportTask } from "@/packages/reports/filtering-reports/report-settings";
import { TaskPicker } from "@/packages/reports/filtering-reports/task-picker";
import { TasksPicker } from "@/packages/reports/filtering-reports/tasks-picker";

import { useReportSettings } from "./reports-queries";
import { useTaskLookup, useTaskSearch } from "./use-task-search";

/** Finds one task among the workspace's, or a project's. */
export function WorkspaceTaskPicker({
  organizationSlug,
  projectId,
  value,
  onChange,
  ...field
}: {
  organizationSlug: string;
  projectId: string | null;
  value: string | null;
  onChange: (jobId: string | null) => void;
  placeholder: string;
  hideLabel?: boolean;
  width?: FieldWidth;
}) {
  const settings = useReportSettings(organizationSlug);
  const lookup = useTaskLookup(organizationSlug, value ? [value] : []);
  // A task picked here is known at once, even if looking it up again fails.
  const [picked, setPicked] = useState<ReportTask | null>(null);
  const selected = [picked, ...lookup.tasks].find((task) => task?.id === value) ?? null;
  const search = useTaskSearch({ organizationSlug, projectId, chosenTitle: selected?.title });
  return (
    <TaskPicker
      {...field}
      value={value}
      selected={value === null ? null : selected}
      lookup={lookup}
      search={search}
      projects={settings.data?.projects}
      onChange={(task) => {
        setPicked(task);
        onChange(task?.id ?? null);
      }}
    />
  );
}

/** Finds the tasks an estimate is for among the workspace's, or a project's. */
export function WorkspaceTasksPicker({
  organizationSlug,
  projectId,
  value,
  onChange,
}: {
  organizationSlug: string;
  projectId: string | null;
  value: string[];
  onChange: (jobIds: string[]) => void;
}) {
  const settings = useReportSettings(organizationSlug);
  const search = useTaskSearch({ organizationSlug, projectId });
  const lookup = useTaskLookup(organizationSlug, value);
  const [picked, setPicked] = useState<ReadonlyMap<string, ReportTask>>(() => new Map());
  return (
    <TasksPicker
      value={value}
      picked={picked}
      lookup={lookup}
      search={search}
      projects={settings.data?.projects}
      onChange={(jobIds, added) => {
        setPicked(
          (current) => new Map([...current, ...added.map((task) => [task.id, task] as const)]),
        );
        onChange(jobIds);
      }}
    />
  );
}
