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
import type { useIntl } from "react-intl";

import { reportsFiltersMessages as messages } from "./reports-filters.messages";
import type { ReportProject, ReportTask } from "./report-settings";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

type Intl = ReturnType<typeof useIntl>;

/** Finding tasks by what is typed, as the app does it. */
export type TaskSearch = {
  setDraft: (text: string) => void;
  /** The tasks that match what is typed now; none until they are found. */
  tasks: ReportTask[];
  loading: boolean;
  failed: boolean;
  retry: () => unknown;
};

/** Looking up the chosen tasks by their ids, to name them. */
export type TaskLookup = {
  tasks: ReportTask[];
  isError: boolean;
  isFetching: boolean;
  retry: () => unknown;
};

/** What stands for a chosen task's name until it is looked up, or when it cannot be. */
export function unnamedTask(intl: Intl, lookup: Pick<TaskLookup, "isError" | "isFetching">) {
  return intl.formatMessage(
    lookup.isFetching && !lookup.isError ? messages.taskNameLoading : messages.taskNameUnknown,
  );
}

const TASK_STATUS_LABELS: Partial<Record<string, keyof typeof messages>> = {
  queued: "taskStatusQueued",
  running: "taskStatusRunning",
  waiting_for_review: "taskStatusWaitingForReview",
  succeeded: "taskStatusSucceeded",
  cancelled: "taskStatusCancelled",
  failed: "taskStatusFailed",
};

function taskStatusLabel(intl: Intl, status: string) {
  const key = TASK_STATUS_LABELS[status];
  return key ? intl.formatMessage(messages[key]) : status;
}

/** A task's project, state and creation day, so two tasks named alike can be told apart. */
export function taskDetails(intl: Intl, task: ReportTask, projects: ReportProject[] | undefined) {
  return [
    projects?.find((project) => project.id === task.projectId)?.name,
    taskStatusLabel(intl, task.status),
    formatFullDay(task.createdAt, intl),
  ]
    .filter(Boolean)
    .join(" · ");
}
