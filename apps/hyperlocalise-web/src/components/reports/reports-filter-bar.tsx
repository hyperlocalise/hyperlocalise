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

import { FunnelSimpleIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useState } from "react";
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
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadError } from "@/components/ui/load-error";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AI_CHANNELS,
  AI_KEY_TYPES,
  AI_ORIGINS,
  type AiChannel,
  type AiKeyType,
  type AiOrigin,
} from "@/lib/reporting/ai-usage-origins";
import { REPORT_STEPS } from "@/lib/reporting/report-units";

import { channelLabel, dimensionLabel, keyTypeLabel, originLabel } from "./ai-usage-labels";
import { aiUsageTabMessages as aiMessages } from "./ai-usage-tab.messages";

import { stepLabel } from "./report-format";
import { ReportsDateRange } from "./reports-date-range";
import { reportsPageMessages as messages } from "./reports-page.messages";
import {
  isRefusedRead,
  useReportSettings,
  useReportTasks,
  type ReportSettings,
  type ReportTask,
} from "./reports-queries";
import {
  DEFAULT_REPORTS_STATE,
  MAX_ESTIMATE_TASKS,
  type ReportsTab,
  type ReportsUrlState,
} from "./reports-url-state";

/** Which filters each tab uses; the bar shows only those. */
const TAB_FILTERS: Record<
  ReportsTab,
  {
    dates?: true;
    task?: "one" | "many";
    language?: true;
    step?: true;
    person?: true;
    rateCard?: true;
    ai?: true;
  }
> = {
  activity: { dates: true, task: "one", language: true },
  words: { dates: true, task: "one", language: true, step: true },
  contributors: { dates: true, task: "one", language: true, step: true, person: true },
  time: { dates: true, task: "one", language: true },
  ai: { dates: true, task: "one", ai: true },
  costs: { dates: true, language: true },
  estimate: { task: "many", language: true, rateCard: true },
  budgets: {},
};

const ALL = "__all__";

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
  const filters = TAB_FILTERS[tab];
  const projects = settings.projects;
  const languages = useMemo(() => {
    const chosen = projects.filter((project) => !state.projectId || project.id === state.projectId);
    return [...new Set(chosen.flatMap((project) => project.targetLocales ?? []))].sort();
  }, [projects, state.projectId]);

  const projectLabel = intl.formatMessage(messages.project);
  const taskLabel = intl.formatMessage(messages.task);
  const chosenTask = useReportTasks({
    organizationSlug,
    projectId: null,
    ids: state.jobId ? [state.jobId] : [],
    enabled: filters.task === "one" && Boolean(state.jobId),
  });
  const chosenTaskTitle = chosenTask.data?.find((task) => task.id === state.jobId)?.title;
  const chosenTaskFailed =
    filters.task === "one" && Boolean(state.jobId) && !chosenTaskTitle && chosenTask.isError;

  // Every filter sits behind one button; the chosen ones show as chips below the bar.
  const more: React.ReactNode[] = [];
  const chips: { key: string; filter: string; value: string; clear: Partial<ReportsUrlState> }[] =
    [];
  if (!fixedProjectId) {
    more.push(
      <ReportSelect
        key="project"
        label={projectLabel}
        width="full"
        value={state.projectId ?? ALL}
        options={[
          { value: ALL, label: intl.formatMessage(messages.allProjects) },
          ...projects.map((project) => ({ value: project.id, label: project.name })),
        ]}
        onChange={(value) => {
          // An automation belongs to one project, so it does not carry over to another.
          const { automation: _automation, ...aiFilters } = state.aiFilters;
          onChange({
            projectId: value === ALL ? null : value,
            jobId: null,
            jobIds: [],
            aiFilters,
          });
        }}
      />,
    );
    const project = state.projectId
      ? projects.find((candidate) => candidate.id === state.projectId)
      : undefined;
    if (project) {
      const { automation: _automation, ...aiFilters } = state.aiFilters;
      chips.push({
        key: "project",
        filter: projectLabel,
        value: project.name,
        clear: { projectId: null, jobId: null, jobIds: [], aiFilters },
      });
    }
  }
  if (filters.task === "one") {
    more.push(
      <TaskPicker
        key="task"
        width="full"
        organizationSlug={organizationSlug}
        projectId={state.projectId}
        value={state.jobId}
        onChange={(jobId) => onChange({ jobId })}
        hideLookupFailure
      />,
    );
    if (state.jobId)
      chips.push({
        key: "task",
        filter: taskLabel,
        value: chosenTaskTitle ?? unnamedTask(intl, chosenTask),
        clear: { jobId: null },
      });
  }
  if (filters.language) {
    const label = intl.formatMessage(messages.language);
    more.push(
      <ReportSelect
        key="language"
        label={label}
        width="full"
        value={state.targetLocale ?? ALL}
        options={[
          { value: ALL, label: intl.formatMessage(messages.allLanguages) },
          ...languages.map((locale) => ({ value: locale, label: locale })),
        ]}
        onChange={(value) => onChange({ targetLocale: value === ALL ? null : value })}
      />,
    );
    if (state.targetLocale)
      chips.push({
        key: "language",
        filter: label,
        value: state.targetLocale,
        clear: { targetLocale: null },
      });
  }
  if (filters.step) {
    const label = intl.formatMessage(messages.step);
    more.push(
      <ReportSelect
        key="step"
        label={label}
        width="full"
        value={state.step}
        options={REPORT_STEPS.map((step) => ({ value: step, label: stepLabel(intl, step) }))}
        onChange={(value) => onChange({ step: value as ReportsUrlState["step"] })}
      />,
    );
    if (state.step !== DEFAULT_REPORTS_STATE.step)
      chips.push({
        key: "step",
        filter: label,
        value: stepLabel(intl, state.step),
        clear: { step: DEFAULT_REPORTS_STATE.step },
      });
  }
  // Set from Members → View contributions; it has no picker of its own, only a chip to clear.
  if (filters.person && state.person)
    chips.push({
      key: "person",
      filter: intl.formatMessage(messages.person),
      value: intl.formatMessage(messages.onePerson),
      clear: { person: null },
    });
  if (filters.ai) {
    const aiFilters = [
      // The URL's values were checked against these lists when it was read.
      {
        dimension: "area",
        values: AI_ORIGINS,
        label: (value: string) => originLabel(intl, value as AiOrigin),
      },
      {
        dimension: "channel",
        values: AI_CHANNELS,
        label: (value: string) => channelLabel(intl, value as AiChannel),
      },
      {
        dimension: "key",
        values: AI_KEY_TYPES,
        label: (value: string) => keyTypeLabel(intl, value as AiKeyType),
      },
    ] as const;
    for (const { dimension, values, label } of aiFilters) {
      more.push(
        <AiFilterSelect
          key={dimension}
          dimension={dimension}
          values={values}
          label={label}
          state={state}
          onChange={onChange}
        />,
      );
      const value = state.aiFilters[dimension];
      if (value) {
        const { [dimension]: _dropped, ...rest } = state.aiFilters;
        chips.push({
          key: dimension,
          filter: dimensionLabel(intl, dimension),
          value: label(value),
          clear: { aiFilters: rest },
        });
      }
    }
  }

  if (filters.rateCard)
    more.push(
      <ReportSelect
        key="rateCard"
        label={intl.formatMessage(messages.rateCard)}
        width="full"
        value={chosenRateCard(state, settings) ?? ALL}
        disabled={settings.rateCardNames.length === 0}
        options={
          settings.rateCardNames.length
            ? settings.rateCardNames.map((name) => ({ value: name, label: name }))
            : [{ value: ALL, label: intl.formatMessage(messages.noRateCards) }]
        }
        onChange={(value) => onChange({ rateCard: value === ALL ? null : value })}
      />,
    );

  return (
    <Rows spacing="1u">
      <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false}>
        {leading}
        <Row
          spacing="0.75u"
          pushToEnd
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {more.length ? (
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="pill"
                    size="compact"
                    className={chips.length > 0 ? "text-foreground" : undefined}
                  />
                }
              >
                <FunnelSimpleIcon aria-hidden />
                {intl.formatMessage(messages.filters)}
                {chips.length ? (
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary-solid text-2xs font-semibold text-primary-foreground tabular-nums">
                    {chips.length}
                  </span>
                ) : null}
              </PopoverTrigger>
              <PopoverContent align="end" spacing="1.5u">
                {more}
              </PopoverContent>
            </Popover>
          ) : null}
          {filters.dates ? (
            <ReportsDateRange state={state} settings={settings} onChange={onChange} />
          ) : null}
          {filters.rateCard ? (
            <Button variant="pill" size="compact" onClick={onOpenRates}>
              {intl.formatMessage(settings.canManage ? messages.manageRates : messages.viewRates)}
            </Button>
          ) : null}
        </Row>
      </Row>
      {filters.task === "many" ? (
        <TasksPicker
          organizationSlug={organizationSlug}
          projectId={state.projectId}
          value={state.jobIds}
          onChange={(jobIds) => onChange({ jobIds })}
        />
      ) : null}
      {chips.length ? (
        <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false}>
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex h-6 max-w-72 items-center gap-1 rounded-full border border-border-faint bg-muted-faint ps-2.5 pe-0.5 text-xs"
            >
              {intl.formatMessage(messages.activeFilter, {
                filter: chip.filter,
                value: chip.value,
              })}
              <Button
                type="button"
                variant="quiet"
                size="icon-xs"
                aria-label={intl.formatMessage(messages.removeFilter, { filter: chip.filter })}
                shape="pill"
                className="size-5 hover:bg-background"
                onClick={() => onChange(chip.clear)}
              >
                <XIcon aria-hidden className="size-3" />
              </Button>
            </span>
          ))}
          {chips.length > 1 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange(Object.assign({}, ...chips.map((chip) => chip.clear)))}
            >
              {intl.formatMessage(messages.clearFilters)}
            </Button>
          ) : null}
        </Row>
      ) : null}
      {chosenTaskFailed ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(messages.chosenTaskLoadFailed)}
          onRetry={() => void chosenTask.refetch()}
        />
      ) : null}
    </Rows>
  );
}

/** One of AI usage's details with fixed values, as a filter. */
function AiFilterSelect<T extends string>({
  dimension,
  values,
  label,
  state,
  onChange,
}: {
  dimension: "area" | "channel" | "key";
  values: readonly T[];
  label: (value: T) => string;
  state: ReportsUrlState;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  return (
    <ReportSelect
      label={dimensionLabel(intl, dimension)}
      width="full"
      value={state.aiFilters[dimension] ?? ALL}
      options={[
        { value: ALL, label: intl.formatMessage(aiMessages.allValues) },
        ...values.map((value) => ({ value, label: label(value) })),
      ]}
      onChange={(value) => {
        const { [dimension]: _dropped, ...rest } = state.aiFilters;
        onChange({ aiFilters: value === ALL ? rest : { ...rest, [dimension]: value } });
      }}
    />
  );
}

/** The rate card an estimate uses: the chosen one, else the workspace's first. */
export function chosenRateCard(state: ReportsUrlState, settings: ReportSettings) {
  // A card in the URL that no longer exists falls back like no choice at all.
  const names: string[] = settings.rateCardNames;
  return state.rateCard && names.includes(state.rateCard) ? state.rateCard : (names[0] ?? null);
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
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  width?: FieldWidth;
  /** In a table row, where the column heading already says what the field is. */
  hideLabel?: boolean;
  /** Shown while nothing is chosen. */
  placeholder?: string;
}) {
  const id = useId();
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
            {options.find((option) => option.value === value)?.label ??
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
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

const SEARCH_PAUSE_MS = 250;

/**
 * Searches tasks once typing pauses. Only the answer to what is typed now counts: until it comes
 * there are no tasks to pick, since earlier ones may be another search's or another project's.
 */
function useTaskSearch({
  organizationSlug,
  projectId,
  chosenTitle,
}: {
  organizationSlug: string;
  projectId: string | null;
  /** A single picker's box shows the chosen task's title; that is not a search. */
  chosenTitle?: string;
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
  const found = useReportTasks({ organizationSlug, projectId, search });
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

type TaskSearch = ReturnType<typeof useTaskSearch>;
type TaskLookup = Pick<ReturnType<typeof useReportTasks>, "isError" | "isFetching" | "refetch">;

/** What stands for a chosen task's name until it is looked up, or when it cannot be. */
function unnamedTask(intl: ReturnType<typeof useIntl>, lookup: TaskLookup) {
  return intl.formatMessage(
    lookup.isFetching && !lookup.isError ? messages.taskNameLoading : messages.taskNameUnknown,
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
  const project = settings?.projects.find((candidate) => candidate.id === task.projectId);
  return (
    <Rows tagName="span" spacing="0" minWidth="0">
      <Text tagName="span" lineClamp={1} size="inherit">
        {task.title}
      </Text>
      <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
        {[
          project?.name,
          taskStatusLabel(intl, task.status),
          intl.formatDate(task.createdAt, { dateStyle: "medium" }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
    </Rows>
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

function taskStatusLabel(intl: ReturnType<typeof useIntl>, status: string) {
  const key = TASK_STATUS_LABELS[status];
  return key ? intl.formatMessage(messages[key]) : status;
}

function TaskPicker({
  organizationSlug,
  projectId,
  value,
  onChange,
  label,
  placeholder,
  width = "md",
  hideLabel,
  hideLookupFailure = false,
}: {
  organizationSlug: string;
  projectId: string | null;
  value: string | null;
  onChange: (jobId: string | null) => void;
  label?: string;
  placeholder?: string;
  width?: FieldWidth;
  /** In the filter bar, where the placeholder already says what the field is. */
  hideLabel?: boolean;
  /** The filter bar says it itself, beside the task's chip. */
  hideLookupFailure?: boolean;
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
  const text = label ?? intl.formatMessage(messages.task);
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
          placeholder={
            unnamed
              ? unnamedTask(intl, chosen)
              : (placeholder ?? intl.formatMessage(messages.allTasks))
          }
          showClear={Boolean(value)}
          clearLabel={intl.formatMessage(messages.clearTask)}
          className="w-full"
        />
        <TaskOptions search={search} settings={settings.data} />
      </Combobox>
      <TasksLoadFailed
        inputId={id}
        search={search}
        lookup={unnamed && chosen.isError && !hideLookupFailure ? chosen : null}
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
        <ComboboxChips className="max-h-28 w-full overflow-y-auto">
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
