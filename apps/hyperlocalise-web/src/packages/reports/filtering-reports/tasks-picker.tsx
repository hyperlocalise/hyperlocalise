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
import { useId } from "react";
import { useIntl } from "react-intl";

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { TaskOptions, TasksLoadFailed } from "./choosing-tasks/task-options";
import type { ReportProject, ReportTask } from "./report-settings";
import { reportsFiltersMessages as messages } from "./reports-filters.messages";
import { MAX_ESTIMATE_TASKS } from "./reports-url-state";
import { type TaskLookup, type TaskSearch, unnamedTask } from "./task-names";

/** Finds the tasks an estimate is for, several at once. */
export function TasksPicker({
  value,
  picked,
  lookup,
  search,
  projects,
  onChange,
}: {
  value: string[];
  /** Tasks picked here, by id: known at once, where looking them up would lose a quick second pick. */
  picked: ReadonlyMap<string, ReportTask>;
  lookup: TaskLookup;
  search: TaskSearch;
  /** To say which project each task is in. */
  projects: ReportProject[] | undefined;
  /** `added` are the tasks that were not chosen before. */
  onChange: (jobIds: string[], added: ReportTask[]) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const known = (jobId: string) =>
    picked.get(jobId) ?? lookup.tasks.find((task) => task.id === jobId);
  // A task without a name yet still shows, so what the estimate covers can be seen and removed.
  const selected = value.map(
    (jobId): ReportTask =>
      known(jobId) ?? {
        id: jobId,
        title: unnamedTask(intl, lookup),
        projectId: null,
        status: "",
        createdAt: "",
      },
  );
  const unnamed = value.some((jobId) => !known(jobId));
  return (
    <Field width="xl">
      <FieldLabel htmlFor={id} visuallyHidden>
        {intl.formatMessage(messages.tasks)}
      </FieldLabel>
      <Combobox<ReportTask, true>
        items={search.tasks}
        multiple
        value={selected}
        filter={false}
        itemToValue={(task) => task.id}
        itemToLabel={(task) => task.title}
        onQueryChange={(next) => search.setDraft(next)}
        onValueChange={(tasks) => {
          const added = tasks.filter((task) => !value.includes(task.id));
          // Chosen tasks still being looked up, or whose lookup failed, stay chosen; one the
          // lookup did not return (a deleted task, or one the viewer cannot open) is dropped.
          const mayExist = lookup.isFetching || lookup.isError;
          onChange(
            tasks
              .filter((task) => mayExist || added.includes(task) || known(task.id))
              .map((task) => task.id)
              .slice(0, MAX_ESTIMATE_TASKS),
            added,
          );
        }}
      >
        <ComboboxChips maxHeight="small">
          <ComboboxValue>
            {selected.map((task) => (
              <Tooltip whenTruncated key={task.id}>
                <TooltipTrigger
                  render={
                    <ComboboxChip
                      data-slot="combobox-chip"
                      value={task}
                      removeLabel={intl.formatMessage(messages.removeTask, { task: task.title })}
                    />
                  }
                >
                  <Text tagName="span" maxWidth="10rem" lineClamp={1} size="inherit">
                    {task.title}
                  </Text>
                </TooltipTrigger>
                <TooltipContent>{task.title}</TooltipContent>
              </Tooltip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput id={id} placeholder={intl.formatMessage(messages.searchTasks)} />
        </ComboboxChips>
        <TaskOptions search={search} projects={projects} />
      </Combobox>
      <TasksLoadFailed
        inputId={id}
        search={search}
        lookup={unnamed && lookup.isError ? lookup : null}
      />
    </Field>
  );
}
