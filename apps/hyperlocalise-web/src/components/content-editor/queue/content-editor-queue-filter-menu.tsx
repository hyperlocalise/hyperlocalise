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
import {
  CalendarBlankIcon,
  ChartPieSliceIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  ClockCounterClockwiseIcon,
  EyeIcon,
  RobotIcon,
  TagIcon,
  TextTIcon,
  TranslateIcon,
  UserCircleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { makeAutoObservable, observableRef } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { fetchProjectFileContentEditorLabels } from "@/components/content-editor/project-file/project-file-content-editor-api";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { translationOriginMessages } from "@/components/content-editor/shared/translation-origin.messages";
import { qaMessages } from "@/components/qa/qa.messages";
import { CommentIcon, QueriesIcon, ScreenshotsIcon } from "@/components/ui/app-icons";
import { DateRangeInput } from "@/components/ui/date-input";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { ViewToolbarFilterCategory } from "@/components/ui/view-toolbar";
import {
  useViewToolbarExtension,
  ViewToolbarExtensionFilterMenu,
} from "@/components/ui/view-toolbar-connected";
import type { ViewToolbarExtension, ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import {
  advancedQueueFilterSupportsLabels,
  advancedQueueFilterSupportsPartialStatuses,
  advancedQueueFilterSupportsScreenshots,
  advancedQueueFilterSupportsUnreviewedScreenshots,
  browserTimeZone,
  contentEditorAdvancedQueueFilterLabelLimit,
  crowdinQaQualifiersForProvider,
  isAdvancedQueueFilterSupportedForProvider,
  machineTranslationQualifiersForProvider,
  unresolvedIssueQualifiersForProvider,
  type ContentEditorAdvancedQueueFilter,
  type ContentEditorCatLabel,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { TRANSLATED_BY_AGENT_QUALIFIER } from "@/lib/projects/translations/translated-by-qualifier";
import { translationOrigins } from "@/lib/projects/translations/translation-origin-rule";
import { translationQaScanCheckTypes, type TranslationQaCheckType } from "@/lib/qa/types";

import {
  contentEditorAdvancedFilterMessages as advancedMessages,
  contentEditorQueueFilterQualifierMessages,
} from "./content-editor-advanced-filter.messages";
import {
  contentEditorQueueFilterValues,
  type ContentEditorQueueFilter,
} from "./content-editor-queue-filter";
import { contentEditorQueueFilterCategoryMessages as messages } from "./content-editor-queue-filter-categories.messages";
import {
  ANY_VALUE,
  clearQueueFilterField,
  clearQueueFilters,
  CUSTOM_DATES_VALUE,
  datePeriods,
  NO_LABEL_VALUE,
  selectedQueueFilterValues,
  setAdvancedQueueFilter,
  statusFilters,
  toggleQueueFilterValue,
  type ContentEditorQueueFilterField,
  type ContentEditorQueueFilters,
} from "./content-editor-queue-filter-fields";
import { queueFilterMessageByValue } from "./content-editor-queue-filter-messages";
import { contentEditorTranslatedByMessages } from "./content-editor-translated-by.messages";
import {
  useContentEditorTranslatedByOptions,
  type TranslatedByOption,
} from "./use-content-editor-translated-by-options";

type Field = ViewToolbarFilterCategory & { id: ContentEditorQueueFilterField };

function humanizeQualifier(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** The name of a quick filter's submenu option, such as a QA check or a translation origin. */
export function queueFilterQualifierLabel(intl: IntlShape, qualifier: string) {
  switch (qualifier) {
    case "tm":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.tm);
    case "mt":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.mt);
    case "ai":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.ai);
    case "translation_job":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.translationJob);
    case "agent":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.agent);
    case "import":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.import);
    case "general_question":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.generalQuestion);
    case "translation_mistake":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.translationMistake);
    case "context_request":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.contextRequest);
    case "source_mistake":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.sourceMistake);
    case "glossary_violation":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.glossaryViolation);
    case "qa_failure":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.qaFailure);
    case "machine":
      return intl.formatMessage(translationOriginMessages.machine);
    case "machine_post_edited":
      return intl.formatMessage(translationOriginMessages.machine_post_edited);
    case "memory":
      return intl.formatMessage(translationOriginMessages.memory);
    case "human":
      return intl.formatMessage(translationOriginMessages.human);
    case "unknown":
      return intl.formatMessage(translationOriginMessages.unknown);
    default:
      // A native project's QA issue qualifiers are its QA check types.
      return isTranslationQaScanCheckType(qualifier)
        ? intl.formatMessage(qaMessages[qualifier])
        : humanizeQualifier(qualifier);
  }
}

function isTranslationQaScanCheckType(value: string): value is TranslationQaCheckType {
  return (translationQaScanCheckTypes as readonly string[]).includes(value);
}

export const CONTENT_EDITOR_QUEUE_FILTER_EXTENSION_ID = "content-editor-queue-filter";

/** "Translated by" members and jobs, loaded once the category is first opened. */
class TranslatedByOptionsState {
  wanted = false;
  options: readonly TranslatedByOption[] = [];
  loading = false;

  constructor() {
    makeAutoObservable(this, { options: observableRef }, { autoBind: true });
  }

  want() {
    this.wanted = true;
  }

  receive(options: readonly TranslatedByOption[], loading: boolean) {
    this.options = options;
    this.loading = loading;
  }
}

/** Mounted only once wanted: the options query needs the signed-in client. */
function TranslatedByOptionsLoader({
  state,
  organizationSlug,
  projectId,
}: {
  state: TranslatedByOptionsState;
  organizationSlug?: string;
  projectId?: string;
}) {
  const { members, jobs, isLoading } = useContentEditorTranslatedByOptions({
    organizationSlug,
    projectId,
  });
  useEffect(() => {
    state.receive([...members, ...jobs], isLoading);
  }, [state, members, jobs, isLoading]);
  return null;
}

/** The chosen days as text, such as "1 Nov – 20 Nov 2026". The days have no time zone of their own. */
function dateRangeLabel(intl: IntlShape, from?: string, to?: string) {
  const format = { dateStyle: "medium", timeZone: "UTC" } as const;
  if (from && to) {
    return intl.formatDateTimeRange(new Date(from), new Date(to), format);
  }
  return from
    ? intl.formatMessage(messages.since, { date: intl.formatDate(from, format) })
    : intl.formatMessage(messages.until, { date: intl.formatDate(to, format) });
}

function buildDateField({
  intl,
  id,
  label,
  from,
  to,
  timeZone,
  onChange,
}: {
  intl: IntlShape;
  id: "added" | "updated";
  label: string;
  from?: string;
  to?: string;
  /** Set when the days are counted in the person's own time zone. */
  timeZone?: string;
  onChange: (from: string | undefined, to: string | undefined) => void;
}): Field {
  const periodLabels = {
    today: messages.today,
    last_7_days: messages.last7Days,
    last_30_days: messages.last30Days,
  };
  const custom = selectedQueueFilterValues({
    filter: "all",
    advanced: { addedFrom: from, addedTo: to },
  }).added?.includes(CUSTOM_DATES_VALUE);
  return {
    id,
    label,
    icon:
      id === "added" ? (
        <CalendarBlankIcon className="size-4" aria-hidden />
      ) : (
        <ClockCounterClockwiseIcon className="size-4" aria-hidden />
      ),
    choice: "one",
    operator: "none",
    secondary: true,
    options: [
      ...Object.keys(datePeriods).map((period) => ({
        value: period,
        label: intl.formatMessage(periodLabels[period as keyof typeof datePeriods]),
      })),
      // The days chosen below, once they are none of the periods above.
      ...(custom ? [{ value: CUSTOM_DATES_VALUE, label: dateRangeLabel(intl, from, to) }] : []),
    ],
    footer: (
      <Rows spacing="1u">
        <DateRangeInput
          size="sm"
          labels="visible"
          fromLabel={intl.formatMessage(advancedMessages.dateFrom)}
          toLabel={intl.formatMessage(advancedMessages.dateTo)}
          value={{ from: from ?? "", to: to ?? "" }}
          onValueChange={(range) => onChange(range.from || undefined, range.to || undefined)}
        />
        {timeZone ? (
          <Text size="xsmall" tone="subtle" breakBehavior="word">
            <FormattedMessage {...advancedMessages.timeZoneHint} values={{ timeZone }} />
          </Text>
        ) : null}
      </Rows>
    ),
  };
}

/**
 * The fields people can filter the strings by, with the ones they need every day first. A field
 * shows only when the project's provider can filter by it.
 */
function buildFields({
  intl,
  filters,
  available,
  providerKind,
  labels,
  labelsLoading,
  onOpenLabels,
  translatedBy,
  onChange,
}: {
  intl: IntlShape;
  filters: ContentEditorQueueFilters;
  available: ReadonlySet<ContentEditorQueueFilter>;
  providerKind?: string | null;
  labels: readonly ContentEditorCatLabel[];
  labelsLoading: boolean;
  onOpenLabels: () => void;
  translatedBy: TranslatedByOptionsState;
  onChange: (filters: ContentEditorQueueFilters) => void;
}): Field[] {
  const advanced = filters.advanced ?? {};
  const supportsAdvanced = isAdvancedQueueFilterSupportedForProvider(providerKind);
  const showLabels = supportsAdvanced && advancedQueueFilterSupportsLabels(providerKind);
  const showPartial = advancedQueueFilterSupportsPartialStatuses(providerKind);
  const text = intl.formatMessage;
  const any = { value: ANY_VALUE, label: text(messages.any) };
  const qualifiers = (values: readonly string[]) =>
    values.map((value) => ({ value, label: queueFilterQualifierLabel(intl, value) }));
  const fields: Field[] = [];
  const add = (shown: boolean, field: Omit<Field, "icon"> & { icon: ReactNode }) => {
    if (shown && field.options.length > 0) fields.push(field);
  };

  add(true, {
    id: "status",
    label: text(messages.status),
    icon: <CircleDashedIcon className="size-4" aria-hidden />,
    choice: "one",
    options: statusFilters
      .filter((filter) => available.has(filter))
      .map((filter) => ({ value: filter, label: text(queueFilterMessageByValue[filter]) })),
  });
  add(available.has("qa_issues") || supportsAdvanced, {
    id: "qa_issues",
    label: text(advancedMessages.qaIssues),
    icon: <WarningCircleIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    options: [
      any,
      ...(supportsAdvanced ? [{ value: "without", label: text(messages.noQaIssues) }] : []),
      ...qualifiers(crowdinQaQualifiersForProvider(providerKind)),
    ],
  });

  const labelOptions = (selected: readonly string[] = []) => [
    ...labels.map((label) => ({ value: label.id, label: label.title })),
    // A label that is gone, or not loaded yet, still shows while strings are filtered by it.
    ...selected
      .filter((id) => !labels.some((label) => label.id === id))
      .map((id) => ({ value: id, label: id })),
  ];
  const labelLimit = (selected: readonly string[] = []) =>
    selected.length >= contentEditorAdvancedQueueFilterLabelLimit ? (
      <Text size="xsmall" tone="subtle" numeric="tabular">
        <FormattedMessage
          {...advancedMessages.labelSelectionLimit}
          values={{ count: contentEditorAdvancedQueueFilterLabelLimit }}
        />
      </Text>
    ) : undefined;
  add(showLabels, {
    id: "labels",
    label: text(messages.labels),
    icon: <TagIcon className="size-4" aria-hidden />,
    options: [
      { value: NO_LABEL_VALUE, label: text(messages.noLabel) },
      ...labelOptions(advanced.includeLabelIds),
    ],
    loading: labelsLoading,
    onOpen: onOpenLabels,
    operator: advanced.withoutLabels
      ? undefined
      : {
          value: advanced.includeLabelMode ?? "include_all",
          options: [
            { value: "include_any", label: text(messages.anyOf) },
            { value: "include_all", label: text(messages.allOf) },
          ],
          onChange: (mode) =>
            onChange({
              ...filters,
              advanced: {
                ...advanced,
                includeLabelMode: mode as ContentEditorAdvancedQueueFilter["includeLabelMode"],
              },
            }),
        },
    footer: labelLimit(advanced.includeLabelIds),
  });
  add(available.has("has_issues"), {
    id: "has_issues",
    label: text(messages.queries),
    icon: <QueriesIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    options: [any, ...qualifiers(unresolvedIssueQualifiersForProvider(providerKind))],
  });
  add(available.has("with_comments") || supportsAdvanced, {
    id: "comments",
    label: text(advancedMessages.comments),
    icon: <CommentIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    options: [
      { value: "with", label: text(messages.withComments) },
      ...(supportsAdvanced ? [{ value: "without", label: text(messages.withoutComments) }] : []),
    ],
  });
  add(available.has("translated_by"), {
    id: "translated_by",
    label: text(contentEditorQueuePanelMessages.filterTranslatedBy),
    icon: <UserCircleIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    options: [
      any,
      {
        value: TRANSLATED_BY_AGENT_QUALIFIER,
        label: text(contentEditorTranslatedByMessages.agent),
      },
      ...translatedBy.options.map((option) => ({ value: option.qualifier, label: option.label })),
    ],
    loading: translatedBy.wanted && translatedBy.loading,
    onOpen: () => translatedBy.want(),
  });

  if (supportsAdvanced) {
    const timeZone = providerKind === "crowdin" ? undefined : browserTimeZone();
    fields.push(
      buildDateField({
        intl,
        id: "added",
        label: text(messages.added),
        from: advanced.addedFrom,
        to: advanced.addedTo,
        timeZone,
        onChange: (addedFrom, addedTo) =>
          onChange(setAdvancedQueueFilter(filters, "added", { addedFrom, addedTo })),
      }),
      buildDateField({
        intl,
        id: "updated",
        label: text(messages.updated),
        from: advanced.updatedFrom,
        to: advanced.updatedTo,
        timeZone,
        onChange: (updatedFrom, updatedTo) =>
          onChange(setAdvancedQueueFilter(filters, "updated", { updatedFrom, updatedTo })),
      }),
    );
  }
  add(available.has("origin"), {
    id: "origin",
    label: text(contentEditorQueuePanelMessages.filterOrigin),
    icon: <TranslateIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [any, ...qualifiers(translationOrigins)],
  });
  add(available.has("machine_translated"), {
    id: "machine_translated",
    label: text(contentEditorQueuePanelMessages.filterMachineTranslated),
    icon: <RobotIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [any, ...qualifiers(machineTranslationQualifiersForProvider(providerKind))],
  });
  add(supportsAdvanced, {
    id: "string_type",
    label: text(advancedMessages.stringType),
    icon: <TextTIcon className="size-4" aria-hidden />,
    choice: "one",
    secondary: true,
    options: [
      { value: "plain", label: text(advancedMessages.typePlain) },
      { value: "plural", label: text(advancedMessages.typePlural) },
      { value: "icu", label: text(advancedMessages.typeIcu) },
      { value: "asset", label: text(advancedMessages.typeAsset) },
    ],
  });
  add(supportsAdvanced && advancedQueueFilterSupportsScreenshots(providerKind), {
    id: "screenshots",
    label: text(advancedMessages.screenshots),
    icon: <ScreenshotsIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [
      { value: "with", label: text(advancedMessages.screenshotsWith) },
      { value: "without", label: text(advancedMessages.screenshotsWithout) },
      ...(advancedQueueFilterSupportsUnreviewedScreenshots(providerKind)
        ? [{ value: "auto_only", label: text(advancedMessages.screenshotsAutoOnly) }]
        : []),
    ],
  });
  add(true, {
    id: "visibility",
    label: text(advancedMessages.visibility),
    icon: <EyeIcon className="size-4" aria-hidden />,
    choice: "one",
    secondary: true,
    options: [
      ...(supportsAdvanced || available.has("not_hidden")
        ? [{ value: "visible", label: text(contentEditorQueuePanelMessages.filterNotHidden) }]
        : []),
      ...(supportsAdvanced || available.has("hidden")
        ? [{ value: "hidden", label: text(contentEditorQueuePanelMessages.filterHidden) }]
        : []),
    ],
  });
  add(supportsAdvanced, {
    id: "translation_status",
    label: text(advancedMessages.translationStatus),
    icon: <ChartPieSliceIcon className="size-4" aria-hidden />,
    choice: "one",
    secondary: true,
    options: [
      { value: "translated", label: text(advancedMessages.translated) },
      ...(showPartial
        ? [{ value: "partially_translated", label: text(advancedMessages.partiallyTranslated) }]
        : []),
      { value: "untranslated", label: text(advancedMessages.untranslated) },
    ],
  });
  add(supportsAdvanced, {
    id: "approval_status",
    label: text(advancedMessages.approvalStatus),
    icon: <CheckCircleIcon className="size-4" aria-hidden />,
    choice: "one",
    secondary: true,
    options: [
      { value: "approved", label: text(advancedMessages.approved) },
      ...(showPartial
        ? [{ value: "partially_approved", label: text(advancedMessages.partiallyApproved) }]
        : []),
      { value: "not_approved", label: text(advancedMessages.notApproved) },
    ],
  });
  add(showLabels && (labels.length > 0 || Boolean(advanced.excludeLabelIds?.length)), {
    id: "excluded_labels",
    label: text(messages.excludedLabels),
    icon: <TagIcon className="size-4" aria-hidden />,
    secondary: true,
    options: labelOptions(advanced.excludeLabelIds),
    loading: labelsLoading,
    onOpen: onOpenLabels,
    operator: {
      value: advanced.excludeLabelMode ?? "exclude_all",
      options: [
        { value: "exclude_any", label: text(messages.anyOf) },
        { value: "exclude_all", label: text(messages.allOf) },
      ],
      onChange: (mode) =>
        onChange({
          ...filters,
          advanced: {
            ...advanced,
            excludeLabelMode: mode as ContentEditorAdvancedQueueFilter["excludeLabelMode"],
          },
        }),
    },
    footer: labelLimit(advanced.excludeLabelIds),
  });
  return fields;
}

/**
 * Registers the list's filters with the toolbar. It stays mounted while the filter button makes
 * room for the bulk actions, so the row of active filters stays too. The filters go in the
 * workspace's toolbar store, so other features' fields share the menu.
 */
export const ContentEditorQueueFilterRegistration = observer(
  function ContentEditorQueueFilterRegistration({
    toolbar,
    filters,
    availableQueueFilters = contentEditorQueueFilterValues,
    providerKind,
    organizationSlug,
    projectId,
    onChange,
  }: {
    toolbar: ViewToolbarStore;
    filters: ContentEditorQueueFilters;
    availableQueueFilters?: ContentEditorQueueFilter[];
    providerKind?: string | null;
    /** Needed to list labels, and members and jobs for "Translated by". */
    organizationSlug?: string;
    projectId?: string;
    onChange: (filters: ContentEditorQueueFilters) => void;
  }) {
    const intl = useIntl();
    // The project's labels are closed to someone here through a task.
    const { taskScoped } = useContentEditorTaskScope();
    // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
    // what render reads from it, so this MobX store's changes would never show.
    const [translatedBy] = useState(() => new TranslatedByOptionsState());
    const [labelsWanted, setLabelsWanted] = useState(false);
    const usesLabels = Boolean(
      filters.advanced?.includeLabelIds?.length || filters.advanced?.excludeLabelIds?.length,
    );
    const labelsQuery = useQuery({
      queryKey: ["content-editor-cat-labels", organizationSlug, projectId],
      queryFn: () =>
        fetchProjectFileContentEditorLabels({
          organizationSlug: organizationSlug!,
          projectId: projectId!,
          intl,
        }),
      enabled:
        (labelsWanted || usesLabels) &&
        advancedQueueFilterSupportsLabels(providerKind) &&
        !taskScoped &&
        Boolean(organizationSlug && projectId),
      staleTime: 60_000,
    });
    const labels = labelsQuery.data;
    const labelsLoading = labelsQuery.isLoading;

    const namesAuthor = filters.filter === "translated_by" && Boolean(filters.qualifier);
    useEffect(() => {
      // The row names the member or job as soon as the editor opens with the filter on.
      if (namesAuthor) translatedBy.want();
    }, [namesAuthor, translatedBy]);

    const extension = useMemo<ViewToolbarExtension>(() => {
      const available = new Set(availableQueueFilters);
      const selected = selectedQueueFilterValues(filters);
      return {
        id: CONTENT_EDITOR_QUEUE_FILTER_EXTENSION_ID,
        order: 0,
        filterCategories: () =>
          buildFields({
            intl,
            filters,
            available,
            providerKind,
            labels: labels ?? [],
            labelsLoading,
            onOpenLabels: () => setLabelsWanted(true),
            translatedBy,
            onChange,
          }),
        selectedFilterValues: () => selected,
        onToggleFilterValue: (field, value) =>
          onChange(toggleQueueFilterValue(filters, field as ContentEditorQueueFilterField, value)),
        onClearFilterField: (field) =>
          onChange(clearQueueFilterField(filters, field as ContentEditorQueueFilterField)),
        onClearAllFilters: () => onChange(clearQueueFilters(filters)),
      };
    }, [
      availableQueueFilters,
      filters,
      intl,
      labels,
      labelsLoading,
      onChange,
      providerKind,
      translatedBy,
    ]);
    useViewToolbarExtension(toolbar, extension);

    return translatedBy.wanted ? (
      <TranslatedByOptionsLoader
        state={translatedBy}
        organizationSlug={organizationSlug}
        projectId={projectId}
      />
    ) : null;
  },
);

/** The one way to filter the list: every field in one menu. */
export function ContentEditorQueueFilterMenu({ toolbar }: { toolbar: ViewToolbarStore }) {
  const intl = useIntl();
  return (
    <ViewToolbarExtensionFilterMenu
      store={toolbar}
      shortcutKey={null}
      ariaLabel={intl.formatMessage(contentEditorQueuePanelMessages.filterQueueAria)}
    />
  );
}
