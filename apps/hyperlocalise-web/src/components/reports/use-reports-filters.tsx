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

import {
  CreditCardIcon,
  FootprintsIcon,
  KeyIcon,
  PlugIcon,
  SquaresFourIcon,
  TranslateIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";

import { JobsIcon, ProjectsIcon } from "@/components/ui/app-icons";
import type { ViewToolbarFilterCategory } from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { AI_CHANNELS, AI_KEY_TYPES, AI_ORIGINS } from "@/lib/reporting/ai-usage-origins";
import { REPORT_STEPS, type ReportStep } from "@/lib/reporting/report-units";

import { channelLabel, dimensionLabel, keyTypeLabel, originLabel } from "./ai-usage-labels";
import { stepLabel } from "./report-format";
import { reportsPageMessages as messages } from "./reports-page.messages";
import { useReportTasks, type ReportSettings } from "./reports-queries";
import { taskDetails, unnamedTask, useTaskSearch } from "./reports-task-search";
import { DEFAULT_REPORTS_STATE, type ReportsTab, type ReportsUrlState } from "./reports-url-state";

/** Which filters each tab uses; the page shows only those. */
export const TAB_FILTERS: Record<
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

/** The rate card an estimate uses: the chosen one, else the workspace's first. */
export function chosenRateCard(state: ReportsUrlState, settings: ReportSettings) {
  // A card in the URL that no longer exists falls back like no choice at all.
  const names: string[] = settings.rateCardNames;
  return state.rateCard && names.includes(state.rateCard) ? state.rateCard : (names[0] ?? null);
}

export type ReportsFilterField =
  | "project"
  | "task"
  | "language"
  | "step"
  | "person"
  | "rateCard"
  | "area"
  | "channel"
  | "key";

/** The workspace's members, to filter Contributors by and for their pictures. Someone who left is not among them. */
export function useReportPeople(organizationSlug: string, enabled: boolean) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["org-members", organizationSlug, "reports"],
    queryFn: () => client.member.list(organizationSlug),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

/** The open tab's filters, for the Filter menu and the row of active filters. */
export function useReportsFilters({
  organizationSlug,
  tab,
  state,
  settings,
  fixedProjectId,
  onChange,
}: {
  organizationSlug: string;
  tab: ReportsTab;
  state: ReportsUrlState;
  settings: ReportSettings;
  fixedProjectId?: string;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const uses = TAB_FILTERS[tab];
  const oneTask = uses.task === "one";
  const { projectId, jobId } = state;

  // Tasks are too many to load whole, so the server finds them, once the field is first opened.
  const [tasksWanted, setTasksWanted] = useState(false);
  const taskSearch = useTaskSearch({
    organizationSlug,
    projectId,
    enabled: oneTask && tasksWanted,
  });
  const chosenTask = useReportTasks({
    organizationSlug,
    projectId: null,
    ids: jobId ? [jobId] : [],
    enabled: oneTask && Boolean(jobId),
  });
  const chosenTaskTitle = [...taskSearch.tasks, ...(chosenTask.data ?? [])].find(
    (task) => task.id === jobId,
  )?.title;

  // Other members see only their own work, so there is nobody to pick.
  const picksPerson = Boolean(uses.person) && settings.financial;
  const people = useReportPeople(organizationSlug, picksPerson);
  const members = (people.data?.members ?? []).flatMap(
    ({ userId, displayName, avatarUrl, status }) =>
      userId && status === "active" ? [{ userId, name: displayName, avatarUrl }] : [],
  );

  const categories: ViewToolbarFilterCategory<ReportsFilterField>[] = [];
  if (!fixedProjectId)
    categories.push({
      id: "project",
      label: intl.formatMessage(messages.project),
      icon: <ProjectsIcon className="size-4" aria-hidden />,
      choice: "one",
      options: settings.projects.map((project) => ({ value: project.id, label: project.name })),
    });
  if (oneTask)
    categories.push({
      id: "task",
      label: intl.formatMessage(messages.task),
      icon: <JobsIcon className="size-4" aria-hidden />,
      choice: "one",
      options: taskSearch.tasks.map((task) => ({
        value: task.id,
        label: task.title,
        description: taskDetails(intl, task, settings.projects),
      })),
      onOpen: () => setTasksWanted(true),
      onSearch: taskSearch.setDraft,
      loading: taskSearch.loading,
      emptyLabel: intl.formatMessage(messages.noTasks),
      loadError: taskSearch.failed
        ? {
            title: intl.formatMessage(messages.tasksLoadFailed),
            onRetry: () => void taskSearch.retry(),
          }
        : undefined,
    });
  if (uses.language) {
    const locales = settings.projects
      .filter((project) => !projectId || project.id === projectId)
      .flatMap((project) => project.targetLocales ?? []);
    // A language in a shared link can be one that no project has any more.
    if (state.targetLocale) locales.push(state.targetLocale);
    categories.push({
      id: "language",
      label: intl.formatMessage(messages.language),
      icon: <TranslateIcon className="size-4" aria-hidden />,
      choice: "one",
      options: [...new Set(locales)]
        .sort()
        .map((locale) => ({ value: locale, label: formatLocaleOptionLabel(intl, locale) })),
    });
  }
  if (uses.step)
    categories.push({
      id: "step",
      label: intl.formatMessage(messages.step),
      icon: <FootprintsIcon className="size-4" aria-hidden />,
      choice: "one",
      options: REPORT_STEPS.map((step) => ({ value: step, label: stepLabel(intl, step) })),
    });
  if (uses.person && (picksPerson || state.person))
    categories.push({
      id: "person",
      label: intl.formatMessage(messages.person),
      icon: <UserCircleIcon className="size-4" aria-hidden />,
      choice: "one",
      loading: people.isLoading,
      options: [
        ...members.map(personFilterOption),
        ...(state.person && !members.some(({ userId }) => userId === state.person)
          ? [
              personFilterOption({
                userId: state.person,
                name: intl.formatMessage(messages.onePerson),
              }),
            ]
          : []),
      ],
    });
  if (uses.ai)
    categories.push(
      {
        id: "area",
        label: dimensionLabel(intl, "area"),
        icon: <SquaresFourIcon className="size-4" aria-hidden />,
        choice: "one",
        options: AI_ORIGINS.map((value) => ({ value, label: originLabel(intl, value) })),
      },
      {
        id: "channel",
        label: dimensionLabel(intl, "channel"),
        icon: <PlugIcon className="size-4" aria-hidden />,
        choice: "one",
        options: AI_CHANNELS.map((value) => ({ value, label: channelLabel(intl, value) })),
      },
      {
        id: "key",
        label: dimensionLabel(intl, "key"),
        icon: <KeyIcon className="size-4" aria-hidden />,
        choice: "one",
        options: AI_KEY_TYPES.map((value) => ({ value, label: keyTypeLabel(intl, value) })),
      },
    );
  if (uses.rateCard && settings.rateCardNames.length)
    categories.push({
      id: "rateCard",
      label: intl.formatMessage(messages.rateCard),
      icon: <CreditCardIcon className="size-4" aria-hidden />,
      choice: "one",
      options: settings.rateCardNames.map((name) => ({ value: name, label: name })),
    });

  const values: Record<ReportsFilterField, string | null | undefined> = {
    project: projectId,
    task: jobId,
    language: state.targetLocale,
    step: state.step,
    person: state.person,
    rateCard: chosenRateCard(state, settings),
    area: state.aiFilters.area,
    channel: state.aiFilters.channel,
    key: state.aiFilters.key,
  };
  const selectedValues: Partial<Record<ReportsFilterField, readonly string[]>> = {};
  for (const { id } of categories) selectedValues[id] = values[id] ? [values[id]] : [];

  // A report always has a step, and an estimate a rate card, so their usual values limit nothing.
  const limits = categories.filter(
    ({ id }) => id !== "rateCard" && !(id === "step" && state.step === DEFAULT_REPORTS_STATE.step),
  );
  const activeFilters = activeFiltersOf(limits, selectedValues).map((filter) =>
    // The chosen task may not be among the ones found.
    filter.field === "task"
      ? { ...filter, valueLabel: chosenTaskTitle ?? unnamedTask(intl, chosenTask) }
      : filter,
  );

  /** What the URL's state becomes with this value, or without one. */
  function changeOf(
    field: ReportsFilterField,
    value: string | null,
    { aiFilters: current } = state,
  ): Partial<ReportsUrlState> {
    switch (field) {
      case "project": {
        // An automation belongs to one project, so it does not carry over to another.
        const { automation: _automation, ...aiFilters } = current;
        return { projectId: value, jobId: null, jobIds: [], aiFilters };
      }
      case "task":
        return { jobId: value };
      case "language":
        return { targetLocale: value };
      case "step":
        return { step: (value as ReportStep | null) ?? DEFAULT_REPORTS_STATE.step };
      case "person":
        return { person: value };
      case "rateCard":
        return { rateCard: value };
      default: {
        const { [field]: _dropped, ...rest } = current;
        return { aiFilters: value === null ? rest : { ...rest, [field]: value } };
      }
    }
  }

  return {
    categories,
    selectedValues,
    activeFilters,
    /** Picking the value that is on takes it off, except a rate card, which an estimate needs. */
    onToggleValue: (field: ReportsFilterField, value: string) =>
      onChange(changeOf(field, field !== "rateCard" && values[field] === value ? null : value)),
    clear: (fields: readonly ReportsFilterField[]) => {
      let change: Partial<ReportsUrlState> = {};
      for (const field of fields)
        change = { ...change, ...changeOf(field, null, { ...state, ...change }) };
      onChange(change);
    },
    taskLookupError:
      oneTask && jobId && !chosenTaskTitle && chosenTask.isError
        ? {
            title: intl.formatMessage(messages.chosenTaskLoadFailed),
            onRetry: () => void chosenTask.refetch(),
          }
        : null,
  };
}
