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
"use client";

import { useId, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Field, FieldLabel, type FieldWidth } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { ViewToolbarActiveFilters, ViewToolbarFilterMenu } from "@/components/ui/view-toolbar";

import { ReportsDateRange } from "./reports-date-range";
import { reportsPageMessages as messages } from "./reports-page.messages";
import {
  useReportSettings,
  useReportTasks,
  type ReportSettings,
  type ReportTask,
} from "./reports-queries";
import {
  taskDetails,
  unnamedTask,
  useTaskSearch,
  type TaskLookup,
  type TaskSearch,
} from "./reports-task-search";
import { MAX_ESTIMATE_TASKS, type ReportsTab, type ReportsUrlState } from "./reports-url-state";
import { TAB_FILTERS, useReportsFilters, type ReportsFilterField } from "./use-reports-filters";

export function ReportsFilterBar({
  organizationSlug,
  tab,
  state,
  settings,
  fixedProjectId,
  onChange,
  onOpenRates,
  leading,
}: {
  organizationSlug: string;
  tab: ReportsTab;
  state: ReportsUrlState;
  settings: ReportSettings;
  /** On a project's own Reports page the project is fixed and its filter hidden. */
  fixedProjectId?: string;
  onChange: (change: Partial<ReportsUrlState>) => void;
  onOpenRates: () => void;
  /** Shown first in the bar: the tab's own reports to switch between. */
  leading?: React.ReactNode;
}) {
  const intl = useIntl();
  const uses = TAB_FILTERS[tab];
  const { categories, selectedValues, activeFilters, onToggleValue, clear, taskLookupError } =
    useReportsFilters({ organizationSlug, tab, state, settings, fixedProjectId, onChange });

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {leading}
        <Row
          spacing="1u"
          pushToEnd
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {categories.length ? (
            <ViewToolbarFilterMenu<ReportsFilterField>
              categories={categories}
              selectedValues={selectedValues}
              onToggleValue={onToggleValue}
              activeCount={activeFilters.length}
            />
          ) : null}
          {uses.dates ? (
            <ReportsDateRange state={state} settings={settings} onChange={onChange} />
          ) : null}
          {uses.rateCard ? (
            <Button variant="pill" size="compact" onClick={onOpenRates}>
              {intl.formatMessage(settings.canManage ? messages.manageRates : messages.viewRates)}
            </Button>
          ) : null}
        </Row>
      </Row>
      {uses.task === "many" ? (
        <TasksPicker
          organizationSlug={organizationSlug}
          projectId={state.projectId}
          value={state.jobIds}
          onChange={(jobIds) => onChange({ jobIds })}
        />
      ) : null}
      <ViewToolbarActiveFilters<ReportsFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selectedValues}
        onToggleValue={onToggleValue}
        onRemove={(field) => clear([field])}
        onClearAll={() => clear(activeFilters.map(({ field }) => field))}
        variant="page"
      />
      {taskLookupError ? (
        <LoadError size="compact" title={taskLookupError.title} onRetry={taskLookupError.onRetry} />
      ) : null}
    </Rows>
  );
}

export function ReportSelect({
  label,
  value,
  options,
  onChange,
  disabled,
  width = "sm",
  hideLabel,
  placeholder,
}: {
  label: string;
  value: string;
  /** `content` is what people see, when it is more than the label, such as a language. */
  options: { value: string; label: string; content?: ReactNode }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  width?: FieldWidth;
  /** In a table row, where the column heading already says what the field is. */
  hideLabel?: boolean;
  /** Shown while nothing is chosen. */
  placeholder?: string;
}) {
  const id = useId();
  const chosen = options.find((option) => option.value === value);
  return (
    <Field width={width}>
      <FieldLabel htmlFor={id} visuallyHidden={hideLabel}>
        {label}
      </FieldLabel>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger id={id} aria-label={label} width="full">
          <SelectValue>
            {chosen?.content ??
              chosen?.label ??
              (value || (
                <Text tagName="span" tone="subtle" size="inherit">
                  {placeholder}
                </Text>
              ))}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.content ?? option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

/**
 * A task box's list. A failed search has none: `TasksLoadFailed` says so under the box, where the
 * keyboard can reach its button, as Tab leaves the list.
 */
function TaskOptions({
  search,
  settings,
}: {
  search: TaskSearch;
  settings: ReportSettings | undefined;
}) {
  const intl = useIntl();
  if (search.failed) return null;
  return (
    <ComboboxContent>
      <ComboboxEmpty>
        {intl.formatMessage(search.loading ? messages.tasksLoading : messages.noTasks)}
      </ComboboxEmpty>
      <ComboboxList>
        {(task: ReportTask) => (
          <ComboboxItem key={task.id} value={task}>
            <TaskDetails task={task} settings={settings} />
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  );
}

/** Says that a search, or looking up the chosen tasks, failed, and tries what failed again. */
function TasksLoadFailed({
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
        if (lookup) void lookup.refetch();
      }}
    />
  );
}

/** The task's project, state and creation day, so two tasks named alike can be told apart. */
function TaskDetails({
  task,
  settings,
}: {
  task: ReportTask;
  settings: ReportSettings | undefined;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="span" spacing="0" minWidth="0">
      <Text tagName="span" lineClamp={1} size="inherit">
        {task.title}
      </Text>
      <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
        {taskDetails(intl, task, settings?.projects)}
      </Text>
    </Rows>
  );
}

function TaskPicker({
  organizationSlug,
  projectId,
  value,
  onChange,
  placeholder,
  hideLabel,
  width = "md",
}: {
  organizationSlug: string;
  projectId: string | null;
  value: string | null;
  onChange: (jobId: string | null) => void;
  placeholder: string;
  /** In a dialog's row, which already says what the field is. */
  hideLabel?: boolean;
  width?: FieldWidth;
}) {
  const intl = useIntl();
  const id = useId();
  const settings = useReportSettings(organizationSlug);
  const chosen = useReportTasks({
    organizationSlug,
    projectId: null,
    ids: value ? [value] : [],
    enabled: Boolean(value),
  });
  // A task picked here is known at once, even if looking it up again fails.
  const [picked, setPicked] = useState<ReportTask | null>(null);
  const selected =
    [picked, ...(chosen.data ?? [])].find((task) => task !== null && task.id === value) ?? null;
  const unnamed = value !== null && !selected;
  const search = useTaskSearch({ organizationSlug, projectId, chosenTitle: selected?.title });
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
        onValueChange={(task) => {
          setPicked(task);
          onChange(task?.id ?? null);
        }}
      >
        <ComboboxInput
          id={id}
          aria-label={text}
          placeholder={unnamed ? unnamedTask(intl, chosen) : placeholder}
          showClear={Boolean(value)}
          clearLabel={intl.formatMessage(messages.clearTask)}
        />
        <TaskOptions search={search} settings={settings.data} />
      </Combobox>
      <TasksLoadFailed
        inputId={id}
        search={search}
        lookup={unnamed && chosen.isError ? chosen : null}
      />
    </Field>
  );
}

function TasksPicker({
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
  const intl = useIntl();
  const id = useId();
  const settings = useReportSettings(organizationSlug);
  const search = useTaskSearch({ organizationSlug, projectId });
  const chosen = useReportTasks({
    organizationSlug,
    projectId: null,
    ids: value,
    enabled: value.length > 0,
  });
  // Tasks picked here are known at once; looking them up again would lose a quick second pick.
  const [picked, setPicked] = useState<Map<string, ReportTask>>(() => new Map());
  const known = (jobId: string) =>
    picked.get(jobId) ?? chosen.data?.find((task) => task.id === jobId);
  // A task without a name yet still shows, so what the estimate covers can be seen and removed.
  const selected = value.map(
    (jobId): ReportTask =>
      known(jobId) ?? {
        id: jobId,
        title: unnamedTask(intl, chosen),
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
          setPicked(
            (current) => new Map([...current, ...added.map((task) => [task.id, task] as const)]),
          );
          // Chosen tasks still being looked up, or whose lookup failed, stay chosen; one the
          // lookup did not return (a deleted task, or one the viewer cannot open) is dropped.
          const mayExist = chosen.isFetching || chosen.isError;
          onChange(
            tasks
              .filter((task) => mayExist || added.includes(task) || known(task.id))
              .map((task) => task.id)
              .slice(0, MAX_ESTIMATE_TASKS),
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
        <TaskOptions search={search} settings={settings.data} />
      </Combobox>
      <TasksLoadFailed
        inputId={id}
        search={search}
        lookup={unnamed && chosen.isError ? chosen : null}
      />
    </Field>
  );
}

export { TaskPicker };
