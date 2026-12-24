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
import { useEffect, useState } from "react";
import type { useIntl } from "react-intl";

import { reportsPageMessages as messages } from "./reports-page.messages";
import {
  isRefusedRead,
  useReportTasks,
  type ReportSettings,
  type ReportTask,
} from "./reports-queries";

type Intl = ReturnType<typeof useIntl>;

const SEARCH_PAUSE_MS = 250;

/**
 * Searches tasks once typing pauses. Only the answer to what is typed now counts: until it comes
 * there are no tasks to pick, since earlier ones may be another search's or another project's.
 */
export function useTaskSearch({
  organizationSlug,
  projectId,
  chosenTitle,
  enabled,
}: {
  organizationSlug: string;
  projectId: string | null;
  /** A single picker's box shows the chosen task's title; that is not a search. */
  chosenTitle?: string;
  /** False until the tasks are first needed. */
  enabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState("");
  const typed = draft.trim() === chosenTitle?.trim() ? "" : draft.trim();
  useEffect(() => {
    const timeout = window.setTimeout(() => setSent(typed), SEARCH_PAUSE_MS);
    return () => window.clearTimeout(timeout);
  }, [typed]);
  // An emptied box goes back to the whole list at once, which was loaded before.
  const search = typed ? sent : "";
  const found = useReportTasks({ organizationSlug, projectId, search, enabled });
  const answered = search === typed && !found.isPlaceholderData;
  // As with a report's figures, a reload that fails keeps the tasks unless go-svc refused them.
  const failed =
    answered && found.isError && (found.data === undefined || isRefusedRead(found.error));
  const tasks = answered && !failed ? found.data : undefined;
  return {
    setDraft,
    tasks: tasks ?? [],
    loading: !failed && tasks === undefined,
    failed,
    retry: found.refetch,
  };
}

export type TaskSearch = ReturnType<typeof useTaskSearch>;
export type TaskLookup = Pick<
  ReturnType<typeof useReportTasks>,
  "isError" | "isFetching" | "refetch"
>;

/** What stands for a chosen task's name until it is looked up, or when it cannot be. */
export function unnamedTask(intl: Intl, lookup: TaskLookup) {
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
export function taskDetails(
  intl: Intl,
  task: ReportTask,
  projects: ReportSettings["projects"] | undefined,
) {
  return [
    projects?.find((project) => project.id === task.projectId)?.name,
    taskStatusLabel(intl, task.status),
    intl.formatDate(task.createdAt, { dateStyle: "medium" }),
  ]
    .filter(Boolean)
    .join(" · ");
}
