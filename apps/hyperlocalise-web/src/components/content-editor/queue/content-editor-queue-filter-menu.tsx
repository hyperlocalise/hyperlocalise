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
import { QueriesIcon } from "@/components/ui/app-icons";
import {
  CircleDashedIcon,
  DotsThreeCircleIcon,
  RobotIcon,
  SortAscendingIcon,
  TranslateIcon,
  UserCircleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { makeAutoObservable, observableRef } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import type { ViewToolbarFilterCategory } from "@/components/ui/view-toolbar";
import {
  useViewToolbarExtension,
  ViewToolbarExtensionFilterMenu,
} from "@/components/ui/view-toolbar-connected";
import { ViewToolbarStore, type ViewToolbarExtension } from "@/components/ui/view-toolbar-store";
import {
  crowdinQaQualifiersForProvider,
  isAdvancedQueueFilterSupportedForProvider,
  isCatQueueFilterEmpty,
  machineTranslationQualifiersForProvider,
  unresolvedIssueQualifiersForProvider,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { qaMessages } from "@/components/qa/qa.messages";
import { translationQaScanCheckTypes, type TranslationQaCheckType } from "@/lib/qa/types";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";

import {
  contentEditorQueueFilterValues,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "./content-editor-queue-filter";
import { queueFilterMessageByValue } from "./content-editor-queue-filter-messages";
import { translationOriginMessages } from "@/components/content-editor/shared/translation-origin.messages";
import { translationOrigins } from "@/lib/projects/translations/translation-origin-rule";
import {
  contentEditorAdvancedFilterMessages,
  contentEditorQueueFilterQualifierMessages,
} from "./content-editor-advanced-filter.messages";
import { TRANSLATED_BY_AGENT_QUALIFIER } from "@/lib/projects/translations/translated-by-qualifier";
import { contentEditorTranslatedByMessages } from "./content-editor-translated-by.messages";
import { contentEditorQueueFilterCategoryMessages } from "./content-editor-queue-filter-categories.messages";
import {
  useContentEditorTranslatedByOptions,
  type TranslatedByOption,
} from "./use-content-editor-translated-by-options";

const STATUS_FIELD = "status";
const OTHER_FIELD = "other";
/** The option that picks a filter with no qualifier ("All" in its category). */
const ANY_QUALIFIER = "*";

const statusFilters: readonly ContentEditorQueueFilter[] = [
  "untranslated",
  "needs_review",
  "reviewed",
  "source_changed",
  "changed_since_sync",
  "unsaved",
  "skipped",
];
const otherFilters: readonly ContentEditorQueueFilter[] = ["with_comments", "hidden", "not_hidden"];
const qualifiedFilters = [
  "qa_issues",
  "machine_translated",
  "origin",
  "translated_by",
  "has_issues",
] as const satisfies readonly ContentEditorQueueFilter[];

function isListedIn(list: readonly ContentEditorQueueFilter[], value: string) {
  return (list as readonly string[]).includes(value);
}

/** Where the current filter shows as checked in the filter menu. */
function selectedQueueFilterValues({
  queueFilter,
  queueFilterQualifier,
  advancedActive,
}: {
  queueFilter: ContentEditorQueueFilter;
  queueFilterQualifier?: string;
  advancedActive: boolean;
}): Partial<Record<string, readonly string[]>> {
  if (advancedActive || queueFilter === "all") {
    return {};
  }
  if (isListedIn(statusFilters, queueFilter)) {
    return { [STATUS_FIELD]: [queueFilter] };
  }
  if (isListedIn(otherFilters, queueFilter)) {
    return { [OTHER_FIELD]: [queueFilter] };
  }
  return { [queueFilter]: [queueFilterQualifier ?? ANY_QUALIFIER] };
}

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

export function resolveQueueFilterButtonMessage({
  queueFilter,
  queueSort,
  queueAdvanced,
}: {
  queueFilter: ContentEditorQueueFilter;
  queueSort: ContentEditorQueueSort;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
}) {
  if (!isCatQueueFilterEmpty(queueAdvanced)) {
    // Shown with `{ count }`, the number of the dialog's fields that are set.
    return contentEditorAdvancedFilterMessages.titleWithCount;
  }
  if (queueFilter === "all" && queueSort === "untranslated_first") {
    return contentEditorQueuePanelMessages.filterAllUntranslatedFirst;
  }
  return queueFilterMessageByValue[queueFilter];
}

export type ContentEditorQueueFilterSelectionInput = {
  filter: ContentEditorQueueFilter;
  qualifier?: string;
  sort?: ContentEditorQueueSort;
};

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

const qualifiedFilterIcons: Record<(typeof qualifiedFilters)[number], React.ReactNode> = {
  qa_issues: <WarningCircleIcon className="size-3.5" aria-hidden />,
  machine_translated: <RobotIcon className="size-3.5" aria-hidden />,
  origin: <TranslateIcon className="size-3.5" aria-hidden />,
  translated_by: <UserCircleIcon className="size-3.5" aria-hidden />,
  has_issues: <QueriesIcon className="size-3.5" aria-hidden />,
};

/**
 * The queue's filters as a `ViewToolbar` filter menu. Each kind of filter is a category; the
 * queue keeps one filter at a time, so picking a value replaces the current one and picking
 * the checked value clears it. The menu registers with the workspace's toolbar store, so other
 * features' categories share it.
 */
export const ContentEditorQueueFilterMenu = observer(function ContentEditorQueueFilterMenu({
  queueFilter,
  queueSort,
  queueFilterQualifier,
  queueAdvanced,
  availableQueueFilters = contentEditorQueueFilterValues,
  availableQueueSorts = [],
  providerKind,
  organizationSlug,
  projectId,
  activeLabel,
  onSelect,
  onOpenAdvanced,
}: {
  queueFilter: ContentEditorQueueFilter;
  queueSort: ContentEditorQueueSort;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  availableQueueFilters?: ContentEditorQueueFilter[];
  availableQueueSorts?: ContentEditorQueueSort[];
  providerKind?: string | null;
  /** Needed to list members and jobs for the "Translated by" filter. */
  organizationSlug?: string;
  projectId?: string;
  /** Names the filter on the trigger while one is set. */
  activeLabel?: string;
  onSelect: (input: ContentEditorQueueFilterSelectionInput) => void;
  onOpenAdvanced: () => void;
}) {
  const intl = useIntl();
  const workspace = useOptionalCatWorkspace();
  // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
  // what render reads from it, so this MobX store's changes would never show.
  const [localToolbar] = useState(() => new ViewToolbarStore());
  const toolbar = workspace?.viewToolbar ?? localToolbar;
  const [translatedBy] = useState(() => new TranslatedByOptionsState());

  const extension = useMemo<ViewToolbarExtension>(() => {
    const available = new Set(availableQueueFilters);
    const advancedActive = !isCatQueueFilterEmpty(queueAdvanced);
    const supportsUntranslatedFirst =
      available.has("all") && availableQueueSorts.includes("untranslated_first");
    const showAdvanced = isAdvancedQueueFilterSupportedForProvider(providerKind);
    const allLabel = intl.formatMessage(contentEditorQueuePanelMessages.filterSubmenuAll);
    const filterLabel = (filter: ContentEditorQueueFilter) =>
      intl.formatMessage(queueFilterMessageByValue[filter]);
    const listOptions = (filters: readonly ContentEditorQueueFilter[]) =>
      filters
        .filter((filter) => available.has(filter))
        .map((filter) => ({ value: filter, label: filterLabel(filter) }));
    const qualifierOptions = (qualifiers: readonly string[]) => [
      { value: ANY_QUALIFIER, label: allLabel },
      ...qualifiers.map((qualifier) => ({
        value: qualifier,
        label: queueFilterQualifierLabel(intl, qualifier),
      })),
    ];
    const qualifiersFor = (filter: (typeof qualifiedFilters)[number]): readonly string[] => {
      switch (filter) {
        case "qa_issues":
          return crowdinQaQualifiersForProvider(providerKind);
        case "machine_translated":
          return machineTranslationQualifiersForProvider(providerKind);
        case "origin":
          return translationOrigins;
        case "has_issues":
          return unresolvedIssueQualifiersForProvider(providerKind);
        case "translated_by":
          return [];
      }
    };

    const buildCategories = () => {
      const categories: ViewToolbarFilterCategory[] = [];
      const statusOptions = listOptions(statusFilters);
      if (statusOptions.length > 0) {
        categories.push({
          id: STATUS_FIELD,
          label: intl.formatMessage(contentEditorQueueFilterCategoryMessages.status),
          icon: <CircleDashedIcon className="size-3.5" aria-hidden />,
          options: statusOptions,
        });
      }
      for (const filter of qualifiedFilters) {
        if (!available.has(filter)) {
          continue;
        }
        if (filter === "translated_by") {
          categories.push({
            id: filter,
            label: filterLabel(filter),
            icon: qualifiedFilterIcons[filter],
            options: [
              { value: ANY_QUALIFIER, label: allLabel },
              {
                value: TRANSLATED_BY_AGENT_QUALIFIER,
                label: intl.formatMessage(contentEditorTranslatedByMessages.agent),
              },
              ...translatedBy.options.map((option) => ({
                value: option.qualifier,
                label: option.label,
              })),
            ],
            loading: translatedBy.wanted && translatedBy.loading,
            onOpen: () => translatedBy.want(),
          });
          continue;
        }
        categories.push({
          id: filter,
          label: filterLabel(filter),
          icon: qualifiedFilterIcons[filter],
          options: qualifierOptions(qualifiersFor(filter)),
        });
      }
      const otherOptions = listOptions(otherFilters);
      if (otherOptions.length > 0) {
        categories.push({
          id: OTHER_FIELD,
          label: intl.formatMessage(contentEditorQueueFilterCategoryMessages.other),
          icon: <DotsThreeCircleIcon className="size-3.5" aria-hidden />,
          options: otherOptions,
        });
      }
      return categories;
    };

    const selected = selectedQueueFilterValues({
      queueFilter,
      queueFilterQualifier,
      advancedActive,
    });
    const showAll = () => onSelect({ filter: "all", sort: "file_order" });
    const untranslatedFirstActive =
      !advancedActive && queueFilter === "all" && queueSort === "untranslated_first";

    return {
      id: CONTENT_EDITOR_QUEUE_FILTER_EXTENSION_ID,
      order: 0,
      filterCategories: buildCategories,
      selectedFilterValues: () => selected,
      onToggleFilterValue: (field, value) => {
        if (selected[field]?.includes(value)) {
          showAll();
          return;
        }
        const filter = field === STATUS_FIELD || field === OTHER_FIELD ? value : field;
        const qualifier = value === ANY_QUALIFIER || filter === value ? undefined : value;
        onSelect({ filter: filter as ContentEditorQueueFilter, qualifier });
      },
      onClearFilterField: () => showAll(),
      quickFilters: () => [
        ...(supportsUntranslatedFirst
          ? [
              {
                id: "untranslated-first",
                label: intl.formatMessage(
                  contentEditorQueuePanelMessages.filterAllUntranslatedFirst,
                ),
                active: untranslatedFirstActive,
                icon: <SortAscendingIcon className="size-3" weight="duotone" aria-hidden />,
                onToggle: () =>
                  untranslatedFirstActive
                    ? showAll()
                    : onSelect({ filter: "all", sort: "untranslated_first" }),
              },
            ]
          : []),
        ...(showAdvanced
          ? [
              {
                id: "advanced",
                label: intl.formatMessage(contentEditorQueuePanelMessages.filterAdvanced),
                active: advancedActive,
                onToggle: onOpenAdvanced,
              },
            ]
          : []),
      ],
      activeFilterLabel: () => activeLabel ?? null,
    };
  }, [
    activeLabel,
    availableQueueFilters,
    availableQueueSorts,
    intl,
    onOpenAdvanced,
    onSelect,
    providerKind,
    queueAdvanced,
    queueFilter,
    queueFilterQualifier,
    queueSort,
    translatedBy,
  ]);
  useViewToolbarExtension(toolbar, extension);

  return (
    <>
      {translatedBy.wanted ? (
        <TranslatedByOptionsLoader
          state={translatedBy}
          organizationSlug={organizationSlug}
          projectId={projectId}
        />
      ) : null}
      <ViewToolbarExtensionFilterMenu
        store={toolbar}
        shortcutKey={null}
        ariaLabel={intl.formatMessage(contentEditorQueuePanelMessages.filterQueueAria)}
      />
    </>
  );
});
