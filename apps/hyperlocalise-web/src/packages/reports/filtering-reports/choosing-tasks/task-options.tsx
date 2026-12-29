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
import { useIntl } from "react-intl";

import {
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";

import type { ReportProject, ReportTask } from "../report-settings";
import { reportsFiltersMessages as messages } from "../reports-filters.messages";
import { taskDetails, type TaskLookup, type TaskSearch } from "../task-names";

/**
 * A task box's list. A failed search has none: `TasksLoadFailed` says so under the box, where the
 * keyboard can reach its button, as Tab leaves the list.
 */
export function TaskOptions({
  search,
  projects,
}: {
  search: TaskSearch;
  projects: ReportProject[] | undefined;
}) {
  const intl = useIntl();
  if (search.failed) return null;
  return (
    <ComboboxContent>
      <ComboboxEmpty>
        {search.loading ? (
          <LoadingRows
            label={intl.formatMessage(messages.tasksLoading)}
            rows={4}
            density="two-lines"
          />
        ) : (
          intl.formatMessage(messages.noTasks)
        )}
      </ComboboxEmpty>
      <ComboboxList>
        {(task: ReportTask) => (
          <ComboboxItem key={task.id} value={task}>
            <TaskDetails task={task} projects={projects} />
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  );
}

/** Says that a search, or looking up the chosen tasks, failed, and tries what failed again. */
export function TasksLoadFailed({
  inputId,
  search,
  lookup,
}: {
  inputId: string;
  search: TaskSearch;
  /** Looking up the chosen tasks, when it failed. */
  lookup: TaskLookup | null;
}) {
  const intl = useIntl();
  if (!search.failed && !lookup) return null;
  return (
    <LoadError
      size="compact"
      title={intl.formatMessage(messages.tasksLoadFailed)}
      onRetry={() => {
        // The button goes away while it loads, so focus moves on to the box first.
        document.getElementById(inputId)?.focus();
        if (search.failed) void search.retry();
        if (lookup) void lookup.retry();
      }}
    />
  );
}

/** The task's project, state and creation day, so two tasks named alike can be told apart. */
function TaskDetails({
  task,
  projects,
}: {
  task: ReportTask;
  projects: ReportProject[] | undefined;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="span" spacing="0" minWidth="0">
      <Text tagName="span" lineClamp={1} size="inherit">
        {task.title}
      </Text>
      <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
        {taskDetails(intl, task, projects)}
      </Text>
    </Rows>
  );
}
