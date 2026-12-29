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
  CodeIcon,
  EyeIcon,
  HashIcon,
  PercentIcon,
  RepeatIcon,
  TagIcon,
  TextTIcon,
  TranslateIcon,
  UserCircleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { makeAutoObservable, observableRef } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { hasOpenShortcutModal, useHotkeys } from "@/hooks/use-hotkeys";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { filterNameMessages } from "./filter-names.messages";
import { TRANSLATION_ORIGIN_WRITERS } from "@/packages/strings/describing-strings/translation-origin-writer";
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
  advancedQueueFilterSupportsCommentText,
  advancedQueueFilterSupportsLabels,
  advancedQueueFilterSupportsMemoryMatch,
  advancedQueueFilterSupportsPartialStatuses,
  advancedQueueFilterSupportsScreenshots,
  advancedQueueFilterSupportsSourceText,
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
} from "./advanced-filter.messages";
import { contentEditorQueueFilterValues, type ContentEditorQueueFilter } from "./queue-filter";
import { contentEditorQueueFilterCategoryMessages as messages } from "./filter-categories.messages";
import {
  ANY_VALUE,
  COMMENT_TEXT_VALUE,
  clearQueueFilterField,
  clearQueueFilters,
  countQueueFilterFields,
  NO_LABEL_VALUE,
  queueFilterMatch,
  selectedQueueFilterValues,
  setAdvancedQueueFilter,
  setCommentTextFilter,
  setMemoryMatchFilter,
  setQueueFilterMatch,
  statusFilters,
  toggleQueueFilterValue,
  type ContentEditorQueueFilterField,
  type ContentEditorQueueFilters,
} from "./filter-fields";
import { CommentTextFilter } from "./comment-text-filter";
import { MemoryMatchFilter, memoryMatchOptions } from "./memory-match-filter";
import { memoryMatchRange } from "./memory-match-range";
import { queueFilterMessageByValue } from "./filter-names";
import { contentEditorTranslatedByMessages } from "./translated-by.messages";
import type { RenderTranslatedByOptions, TranslatedByOption } from "./translated-by-options";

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

/** Hands what the app loaded to the filter menu. */
function ReceiveTranslatedByOptions({
  state,
  options,
  isLoading,
}: {
  state: TranslatedByOptionsState;
  options: readonly TranslatedByOption[];
  isLoading: boolean;
}) {
  useEffect(() => {
    state.receive(options, isLoading);
  }, [state, options, isLoading]);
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
      ...(advanced.commentText
        ? [
            {
              value: COMMENT_TEXT_VALUE,
              label: text(messages.commentsContaining, { text: advanced.commentText }),
            },
          ]
        : []),
    ],
    footer: advancedQueueFilterSupportsCommentText(providerKind) ? (
      <CommentTextFilter
        value={advanced.commentText ?? ""}
        onChange={(value) => onChange(setCommentTextFilter(filters, value))}
      />
    ) : undefined,
  });
  add(available.has("translated_by"), {
    id: "translated_by",
    label: text(filterNameMessages.filterTranslatedBy),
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
    label: text(filterNameMessages.filterOrigin),
    icon: <TranslateIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [any, ...qualifiers(Object.keys(TRANSLATION_ORIGIN_WRITERS))],
  });
  const memoryMatch = memoryMatchRange(advanced);
  add(advancedQueueFilterSupportsMemoryMatch(providerKind), {
    id: "memory_match",
    label: text(messages.memoryMatch),
    icon: <PercentIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: memoryMatchOptions(intl, memoryMatch),
    footer: (
      <MemoryMatchFilter
        value={memoryMatch}
        onChange={(range) => onChange(setMemoryMatchFilter(filters, range))}
      />
    ),
  });
  add(available.has("machine_translated"), {
    id: "machine_translated",
    label: text(filterNameMessages.filterMachineTranslated),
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
  add(advancedQueueFilterSupportsSourceText(providerKind), {
    id: "repetitions",
    label: text(messages.repetitions),
    icon: <RepeatIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [
      { value: "repeated", label: text(messages.repeated) },
      { value: "not_repeated", label: text(messages.notRepeated) },
    ],
  });
  add(advancedQueueFilterSupportsSourceText(providerKind), {
    id: "numbers",
    label: text(messages.numbers),
    icon: <HashIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [
      { value: "only", label: text(messages.onlyNumbers) },
      { value: "not_only", label: text(messages.notOnlyNumbers) },
    ],
  });
  add(advancedQueueFilterSupportsSourceText(providerKind), {
    id: "inline_tags",
    label: text(messages.inlineTags),
    icon: <CodeIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [
      { value: "with", label: text(messages.withInlineTags) },
      { value: "without", label: text(messages.withoutInlineTags) },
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
        ? [{ value: "visible", label: text(filterNameMessages.filterNotHidden) }]
        : []),
      ...(supportsAdvanced || available.has("hidden")
        ? [{ value: "hidden", label: text(filterNameMessages.filterHidden) }]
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
    labels,
    labelsLoading = false,
    onOpenLabels,
    renderTranslatedByOptions,
    onChange,
  }: {
    toolbar: ViewToolbarStore;
    filters: ContentEditorQueueFilters;
    availableQueueFilters?: ContentEditorQueueFilter[];
    providerKind?: string | null;
    /** The project's labels, once the app has loaded them. */
    labels?: readonly ContentEditorCatLabel[];
    labelsLoading?: boolean;
    /** The labels are needed now. */
    onOpenLabels: () => void;
    renderTranslatedByOptions?: RenderTranslatedByOptions;
    onChange: (filters: ContentEditorQueueFilters) => void;
  }) {
    const intl = useIntl();
    // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
    // what render reads from it, so this MobX store's changes would never show.
    const [translatedBy] = useState(() => new TranslatedByOptionsState());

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
      const match = isAdvancedQueueFilterSupportedForProvider(providerKind)
        ? queueFilterMatch(filters)
        : null;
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
            onOpenLabels,
            translatedBy,
            onChange,
          }),
        selectedFilterValues: () => selected,
        onToggleFilterValue: (field, value) =>
          onChange(toggleQueueFilterValue(filters, field as ContentEditorQueueFilterField, value)),
        onClearFilterField: (field) =>
          onChange(clearQueueFilterField(filters, field as ContentEditorQueueFilterField)),
        filterMatch: () =>
          match && {
            value: match,
            onChange: (value) => onChange(setQueueFilterMatch(filters, value)),
          },
        onClearAllFilters: () => onChange(clearQueueFilters(filters)),
      };
    }, [
      availableQueueFilters,
      filters,
      intl,
      labels,
      labelsLoading,
      onChange,
      onOpenLabels,
      providerKind,
      translatedBy,
    ]);
    useViewToolbarExtension(toolbar, extension);

    const clearFilters = () => {
      if (countQueueFilterFields(filters) > 0) onChange(clearQueueFilters(filters));
    };
    // Also while typing a translation. Without a filter, the key still types nothing on a Mac.
    useHotkeys(
      getCatShortcutHotkey("clearFilters"),
      clearFilters,
      {
        enableOnFormTags: true,
        enableOnContentEditable: true,
        preventDefault: true,
        ignoreEventWhen: () => hasOpenShortcutModal(),
      },
      [clearFilters],
    );

    if (!translatedBy.wanted) return null;
    return renderTranslatedByOptions?.((options, isLoading) => (
      <ReceiveTranslatedByOptions state={translatedBy} options={options} isLoading={isLoading} />
    ));
  },
);

/** The one way to filter the list: every field in one menu. */
export function ContentEditorQueueFilterMenu({ toolbar }: { toolbar: ViewToolbarStore }) {
  const intl = useIntl();
  return (
    <ViewToolbarExtensionFilterMenu
      store={toolbar}
      shortcutKey={null}
      ariaLabel={intl.formatMessage(filterNameMessages.filterQueueAria)}
    />
  );
}
