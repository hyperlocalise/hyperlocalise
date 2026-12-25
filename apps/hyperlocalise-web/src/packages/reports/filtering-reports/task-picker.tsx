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

import { Combobox, ComboboxInput } from "@/components/ui/combobox";
import { Field, FieldLabel, type FieldWidth } from "@/components/ui/field";

import { TaskOptions, TasksLoadFailed } from "./choosing-tasks/task-options";
import type { ReportProject, ReportTask } from "./report-settings";
import { reportsFiltersMessages as messages } from "./reports-filters.messages";
import { type TaskLookup, type TaskSearch, unnamedTask } from "./task-names";

/** Finds one task by what is typed, and shows the chosen one. */
export function TaskPicker({
  value,
  selected,
  lookup,
  search,
  projects,
  onChange,
  placeholder,
  hideLabel,
  width = "md",
}: {
  value: string | null;
  /** The chosen task, once it is known. */
  selected: ReportTask | null;
  lookup: TaskLookup;
  search: TaskSearch;
  /** To say which project each task is in. */
  projects: ReportProject[] | undefined;
  onChange: (task: ReportTask | null) => void;
  placeholder: string;
  /** In a dialog's row, which already says what the field is. */
  hideLabel?: boolean;
  width?: FieldWidth;
}) {
  const intl = useIntl();
  const id = useId();
  const unnamed = value !== null && !selected;
  const text = intl.formatMessage(messages.task);
  return (
    <Field width={width}>
      <FieldLabel htmlFor={id} visuallyHidden={hideLabel}>
        {text}
      </FieldLabel>
      <Combobox<ReportTask>
        items={search.tasks}
        value={selected}
        filter={false}
        itemToValue={(task) => task.id}
        itemToLabel={(task) => task.title}
        onQueryChange={(next) => search.setDraft(next)}
        onValueChange={(task) => onChange(task ?? null)}
      >
        <ComboboxInput
          id={id}
          aria-label={text}
          placeholder={unnamed ? unnamedTask(intl, lookup) : placeholder}
          showClear={Boolean(value)}
          clearLabel={intl.formatMessage(messages.clearTask)}
        />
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
