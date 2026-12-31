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
import {
  CalendarBlankIcon,
  ChartBarHorizontalIcon,
  ProhibitIcon,
  TranslateIcon,
  UserCircleIcon,
  UserIcon,
} from "@phosphor-icons/react";
import type { IntlShape } from "react-intl";

import { DateRangeInput } from "@/components/ui/date-input";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import type {
  ViewToolbarFilterCategory,
  ViewToolbarFilterOption,
} from "@/components/ui/view-toolbar";
import { dateRangeLabel } from "@/components/ui/view-toolbar-date-filter";
import { languageFilterOption } from "@/components/ui/view-toolbar-language-option";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";

import {
  ASSIGNED_TO_AGENT,
  ASSIGNED_TO_ME,
  ASSIGNED_TO_NO_ONE,
  DUE_WORDS,
  JOB_PROGRESS,
  duePeriodOf,
  readDuePeriod,
  withDuePeriod,
  type JobPlanFilter,
} from "./job-plan-filter";
import { jobPlanFilterMessages as messages } from "./job-plan-filter.messages";

export type JobPlanField = "language" | "assignee" | "due" | "progress";

/** Choices that load once somebody looks for them. */
type LoadedChoices = { isLoading?: boolean; onOpen?: () => void };

/** What the app hands the toolbar to filter jobs by language, person, due date and progress. */
export type JobPlanFilters = {
  value: JobPlanFilter;
  onChange: (value: JobPlanFilter) => void;
  languages: LoadedChoices & { list: readonly string[] };
  /** Leave out for a list of the reader's own jobs, or of a TMS, whose people aren't our members. */
  people?: LoadedChoices & {
    list: readonly (Person & { userId: string })[];
    /** The reader, who is listed first as Me. */
    currentUserId?: string;
    onRetry?: () => void;
    failed?: boolean;
  };
  /** Set where the jobs are our own. We don't have the strings of a TMS to count. */
  offersProgress?: boolean;
};

function languageCategory(
  intl: IntlShape,
  { value, languages }: JobPlanFilters,
): ViewToolbarFilterCategory<JobPlanField> {
  const collator = new Intl.Collator(intl.locale);
  // A chosen language that no project has any more still shows, so people can take it off.
  const locales = [...new Set([...languages.list, ...value.locales])];
  return {
    id: "language",
    label: intl.formatMessage(messages.language),
    icon: <TranslateIcon className="size-4" aria-hidden />,
    options: locales
      .map((locale) => languageFilterOption(intl, locale))
      .sort((a, b) => collator.compare(a.label, b.label)),
    loading: languages.isLoading,
    onOpen: languages.onOpen,
  };
}

function assigneeCategory(
  intl: IntlShape,
  chosen: readonly string[],
  {
    list,
    currentUserId,
    isLoading,
    failed,
    onOpen,
    onRetry,
  }: NonNullable<JobPlanFilters["people"]>,
): ViewToolbarFilterCategory<JobPlanField> {
  const collator = new Intl.Collator(intl.locale);
  const me = list.find(({ userId }) => userId === currentUserId);
  const words: ViewToolbarFilterOption[] = [
    {
      value: ASSIGNED_TO_ME,
      label: intl.formatMessage(messages.me),
      icon: me ? <PersonAvatar {...me} size="xs" /> : <UserIcon className="size-4" aria-hidden />,
    },
    {
      value: ASSIGNED_TO_NO_ONE,
      label: intl.formatMessage(messages.noOne),
      icon: <ProhibitIcon className="size-4 text-muted-foreground" aria-hidden />,
    },
    {
      value: ASSIGNED_TO_AGENT,
      label: intl.formatMessage(messages.agent),
      icon: <AgentAvatar size="xs" />,
    },
  ];
  const known = new Set([...words.map((word) => word.value), ...list.map(({ userId }) => userId)]);
  return {
    id: "assignee",
    label: intl.formatMessage(messages.assignedTo),
    icon: <UserCircleIcon className="size-4" aria-hidden />,
    options: [
      ...words,
      ...list
        .filter((person) => person !== me)
        .sort((a, b) => collator.compare(a.name, b.name))
        .map((person) => personFilterOption(person)),
      // Someone who left, or whose name is still loading.
      ...chosen
        .filter((id) => !known.has(id))
        .map((id) => ({
          value: id,
          label: intl.formatMessage(
            isLoading ? viewToolbarMessages.loadingOptions : messages.unknownPerson,
          ),
          icon: <UserIcon className="size-4 text-muted-foreground" aria-hidden />,
        })),
    ],
    loading: isLoading,
    loadError:
      failed && onRetry ? { title: intl.formatMessage(messages.peopleFailed), onRetry } : undefined,
    onOpen,
  };
}

function dueCategory(
  intl: IntlShape,
  { value, onChange }: JobPlanFilters,
): ViewToolbarFilterCategory<JobPlanField> {
  const period = duePeriodOf(value.due);
  return {
    id: "due",
    label: intl.formatMessage(messages.dueDate),
    icon: <CalendarBlankIcon className="size-4" aria-hidden />,
    operator: "none",
    options: [
      ...DUE_WORDS.map((word) => ({ value: word, label: intl.formatMessage(messages[word]) })),
      ...value.due
        .filter((item) => readDuePeriod(item))
        .map((item) => ({ value: item, label: dateRangeLabel(intl, period) })),
    ],
    footer: (
      <DateRangeInput
        size="sm"
        labels="visible"
        fromLabel={intl.formatMessage(viewToolbarMessages.dateFrom)}
        toLabel={intl.formatMessage(viewToolbarMessages.dateTo)}
        value={{ from: period.from ?? "", to: period.to ?? "" }}
        onValueChange={(days) => onChange({ ...value, due: withDuePeriod(value.due, days) })}
      />
    ),
  };
}

function progressCategory(intl: IntlShape): ViewToolbarFilterCategory<JobPlanField> {
  return {
    id: "progress",
    label: intl.formatMessage(messages.progress),
    icon: <ChartBarHorizontalIcon className="size-4" aria-hidden />,
    options: JOB_PROGRESS.map((value) => ({
      value,
      label: intl.formatMessage(messages[value]),
    })),
  };
}

/** The language, person, due date and progress fields of a Filter menu above a list of jobs. */
export function jobPlanCategories(
  filters: JobPlanFilters | undefined,
  intl: IntlShape,
): ViewToolbarFilterCategory<JobPlanField>[] {
  if (!filters) return [];
  return [
    languageCategory(intl, filters),
    ...(filters.people ? [assigneeCategory(intl, filters.value.assignees, filters.people)] : []),
    dueCategory(intl, filters),
    ...(filters.offersProgress ? [progressCategory(intl)] : []),
  ];
}
