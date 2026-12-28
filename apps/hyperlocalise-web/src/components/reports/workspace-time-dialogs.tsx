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
import { useIntl } from "react-intl";

import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import { EditTimeDialog } from "@/packages/reports/logging-time/edit-time-dialog";
import { LogTimeDialog } from "@/packages/reports/logging-time/log-time-dialog";
import { logTimeDialogMessages } from "@/packages/reports/logging-time/log-time-dialog.messages";
import type { TimeEntry } from "@/packages/reports/logging-time/time-entry";
import type { ReportStep } from "@/packages/reports/measuring-work/report-units";

import { useDeleteTime, useEditTime, useLogTime } from "./reports-queries";
import { useTaskLookup } from "./use-task-search";
import { WorkspaceTaskPicker } from "./workspace-task-pickers";

/** Logs time on a task: the one given, or one chosen here. */
export function WorkspaceLogTimeDialog({
  organizationSlug,
  settings,
  projectId,
  jobId: fixedJobId,
  ...dialog
}: {
  organizationSlug: string;
  settings: ReportSettings;
  projectId: string | null;
  /** On a task's own report the task is fixed. */
  jobId?: string;
  languages?: string[];
  step?: ReportStep;
  onSaved: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const logTime = useLogTime(organizationSlug);
  const [jobId, setJobId] = useState<string | null>(fixedJobId ?? null);
  const task = useTaskLookup(organizationSlug, jobId ? [jobId] : []).tasks[0];
  return (
    <LogTimeDialog
      {...dialog}
      today={settings.today}
      projects={settings.projects}
      // The task's project, or the one given while the task is still being looked up.
      projectId={task?.projectId ?? projectId}
      jobId={jobId}
      renderTaskPicker={
        fixedJobId
          ? undefined
          : (onChange) => (
              <WorkspaceTaskPicker
                hideLabel
                width="full"
                placeholder={intl.formatMessage(logTimeDialogMessages.chooseTask)}
                organizationSlug={organizationSlug}
                projectId={projectId}
                value={jobId}
                onChange={(next) => {
                  setJobId(next);
                  onChange();
                }}
              />
            )
      }
      onLog={(entry) => logTime.mutateAsync(entry)}
    />
  );
}

/** Changes a time entry, or deletes it. */
export function WorkspaceEditTimeDialog({
  organizationSlug,
  onDeleted,
  onClose,
  ...dialog
}: {
  organizationSlug: string;
  entry: TimeEntry;
  today: string;
  onSaved: () => void;
  /** Called before the page loads the entries again, while it still shows this one. */
  onDeleted: () => void;
  onClose: () => void;
}) {
  const edit = useEditTime(organizationSlug);
  const remove = useDeleteTime(organizationSlug, () => {
    onDeleted();
    onClose();
  });
  return (
    <EditTimeDialog
      {...dialog}
      onClose={onClose}
      onSave={(change) => edit.mutateAsync(change)}
      onDelete={(id) => remove.mutateAsync(id)}
    />
  );
}
