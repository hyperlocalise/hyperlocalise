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

import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { fetchProjectFileContentEditorLabels } from "@/components/content-editor/project-file/project-file-content-editor-api";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { TRANSLATION_ORIGIN_WRITERS } from "@/components/content-editor/shared/translation-origin-writer";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { CommentIcon, JobsIcon, QueriesIcon, ScreenshotsIcon } from "@/components/ui/app-icons";
import { Text } from "@/components/ui/typography";
import { dateFilterCategory } from "@/components/ui/view-toolbar-date-filter";
import type { ViewToolbarFilterCategory } from "@/components/ui/view-toolbar";
import {
  useViewToolbarExtension,
  ViewToolbarExtensionFilterMenu,
} from "@/components/ui/view-toolbar-connected";
import type { ViewToolbarExtension, ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import { writerMessage, WriterIcon, type Writer } from "@/components/ui/written-by";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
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
import { isTranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import {
  translationQaScanCheckTypes,
  type TranslationQaCheckType,
} from "@/packages/qa/setting-checks/qa-check";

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

/** Who wrote the text a quick filter's submenu option finds, when that is what the option is about. */
function qualifierWriter(qualifier: string): Writer | null {
  if (isTranslationOrigin(qualifier)) return TRANSLATION_ORIGIN_WRITERS[qualifier];
  switch (qualifier) {
    case "tm":
      return "memory";
    case "ai":
      return "ai";
    case "import":
      return "import";
    default:
      return null;
  }
}

/** The icon beside a quick filter's submenu option about where a translation came from. */
function queueFilterQualifierIcon(qualifier: string): ReactNode {
  const writer = qualifierWriter(qualifier);
  if (writer) return <WriterIcon writer={writer} />;
  switch (qualifier) {
    case "mt":
    case "agent":
      return <UnicornIcon className="size-4" aria-hidden />;
    case "translation_job":
      return <JobsIcon className="size-4" aria-hidden />;
    default:
      return undefined;
  }
}

/** The name of a quick filter's submenu option, such as a QA check or a translation origin. */
export function queueFilterQualifierLabel(intl: IntlShape, qualifier: string) {
  const writer = qualifierWriter(qualifier);
  if (writer) return intl.formatMessage(writerMessage(writer));
  switch (qualifier) {
    case "mt":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.mt);
    case "translation_job":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.translationJob);
    case "agent":
      return intl.formatMessage(contentEditorQueueFilterQualifierMessages.agent);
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
    default:
      // A native project's QA issue qualifiers are its QA check types.
      return isTranslationQaScanCheckType(qualifier)
        ? intl.formatMessage(qaCheckMessages[qualifier])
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
    values.map((value) => ({
      value,
      label: queueFilterQualifierLabel(intl, value),
      icon: queueFilterQualifierIcon(value),
    }));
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
  add(showLabels && (labels.length > 0 || Boolean(advanced.excludeLabelIds?.length)), {
    id: "excluded_labels",
    label: text(messages.excludedLabels),
    icon: <TagIcon className="size-4" aria-hidden />,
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
        icon: <AgentAvatar size="xs" />,
      },
      ...translatedBy.options.map(({ qualifier, label, person }) =>
        person
          ? personFilterOption({ ...person, name: label, value: qualifier })
          : {
              value: qualifier,
              label,
              icon: <JobsIcon className="mx-0.5 size-4" aria-hidden />,
            },
      ),
    ],
    loading: translatedBy.wanted && translatedBy.loading,
    onOpen: () => translatedBy.want(),
  });

  if (supportsAdvanced) {
    const timeZone = providerKind === "crowdin" ? undefined : browserTimeZone();
    fields.push(
      dateFilterCategory({
        intl,
        id: "added",
        label: text(messages.added),
        icon: <CalendarBlankIcon className="size-4" aria-hidden />,
        range: { from: advanced.addedFrom, to: advanced.addedTo },
        hint: timeZone ? (
          <FormattedMessage {...advancedMessages.timeZoneHint} values={{ timeZone }} />
        ) : undefined,
        onRangeChange: ({ from, to }) =>
          onChange(setAdvancedQueueFilter(filters, "added", { addedFrom: from, addedTo: to })),
      }),
      dateFilterCategory({
        intl,
        id: "updated",
        label: text(messages.updated),
        icon: <ClockCounterClockwiseIcon className="size-4" aria-hidden />,
        range: { from: advanced.updatedFrom, to: advanced.updatedTo },
        hint: timeZone ? (
          <FormattedMessage {...advancedMessages.timeZoneHint} values={{ timeZone }} />
        ) : undefined,
        onRangeChange: ({ from, to }) =>
          onChange(
            setAdvancedQueueFilter(filters, "updated", { updatedFrom: from, updatedTo: to }),
          ),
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
    options: [any, ...qualifiers(Object.keys(TRANSLATION_ORIGIN_WRITERS))],
  });
  add(available.has("machine_translated"), {
    id: "machine_translated",
    label: text(contentEditorQueuePanelMessages.filterMachineTranslated),
    icon: <UnicornIcon className="size-4" aria-hidden />,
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

    const namesAuthor = selectedQueueFilterValues(filters).translated_by.some(
      (value) => value !== ANY_VALUE,
    );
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
