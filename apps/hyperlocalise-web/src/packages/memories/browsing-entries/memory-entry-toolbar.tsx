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
  useMemoryEntriesLayout,
  useMemoryEntryColumns,
} from "@/packages/memories/browsing-entries/memory-entries-table";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { ListToolbar } from "@/components/ui/list-toolbar";
import {
  CalendarBlankIcon,
  ChartBarIcon,
  CopyIcon,
  GlobeIcon,
  PlugIcon,
  SignInIcon,
  TranslateIcon,
  UploadSimpleIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { TypographyP } from "@/components/ui/typography";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { Box } from "@/components/ui/layout/box";
import {
  ViewToolbarActiveFilters,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { dateFilterCategory } from "@/components/ui/view-toolbar-date-filter";
import {
  activeFiltersOf,
  selectedDatePeriod,
  toggleDatePeriod,
} from "@/components/ui/view-toolbar-filter-values";
import { languageFilterOption } from "@/components/ui/view-toolbar-language-option";

import type {
  MemoryEntryShownStatus,
  MemoryEntryUsage,
} from "@/packages/memories/describing-entries/memory-entry";
import { memoryEntryOriginOption } from "@/packages/memories/describing-entries/memory-entry-origin";

import { MEMORY_ENTRY_ORIGINS, type MemoryEntryFilters } from "./memory-entry-filters";
import { memoryEntryToolbarMessages as messages } from "./memory-entry-toolbar.messages";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

type ReviewView = "all" | MemoryEntryShownStatus;

const REVIEW_VIEWS: ReviewView[] = ["all", "approved", "pending", "rejected", "archived"];

function reviewViewLabel(
  intl: IntlShape,
  view: ReviewView,
  counts: { pending: number; rejected: number },
): string {
  switch (view) {
    case "all":
      return intl.formatMessage(messages.reviewTabAll);
    case "approved":
      return intl.formatMessage(messages.reviewTabApproved);
    case "pending":
      return intl.formatMessage(messages.reviewTabDrafts, { count: counts.pending });
    case "rejected":
      return intl.formatMessage(messages.reviewTabRejected, { count: counts.rejected });
    case "archived":
      return intl.formatMessage(messages.reviewTabArchived);
  }
}

/** Which way each order starts, as in the table's headings. */
const FIRST_DIRECTION: Record<MemoryEntryFilters["sort"], MemoryEntryFilters["sortDir"]> = {
  created_at: "desc",
  updated_at: "desc",
  source_text: "asc",
  target_text: "asc",
  review_status: "asc",
  suggested_count: "desc",
};

/** Fields that hold one value of the list state. */
const VALUE_FIELDS = [
  "sourceLocale",
  "targetLocale",
  "origin",
  "createdByUserId",
  "provider",
  "importBatchId",
] as const satisfies readonly (keyof MemoryEntryFilters)[];

type MemoryEntryFilterField = (typeof VALUE_FIELDS)[number] | "modified" | FlagField;

/** Fields that are on or off. */
type FlagField = "sameAsSource" | "neverSuggested";

const isValueField = (field: MemoryEntryFilterField): field is (typeof VALUE_FIELDS)[number] =>
  (VALUE_FIELDS as readonly string[]).includes(field);

function selectedValues(state: MemoryEntryFilters) {
  const selected: Partial<Record<MemoryEntryFilterField, readonly string[]>> = {
    modified: selectedDatePeriod({ from: state.modifiedFrom, to: state.modifiedTo }),
    sameAsSource: state.sameAsSource ? ["true"] : [],
    neverSuggested: state.neverSuggested ? ["true"] : [],
  };
  for (const field of VALUE_FIELDS) {
    selected[field] = state[field] ? [state[field]] : [];
  }
  return selected;
}

/** What the list state becomes when a value is picked; picking the one that is on takes it off. */
function toggleValue(
  state: MemoryEntryFilters,
  field: MemoryEntryFilterField,
  value: string,
): Partial<MemoryEntryFilters> {
  if (isValueField(field)) return { [field]: state[field] === value ? undefined : value };
  if (field !== "modified") return { [field]: state[field] ? undefined : true };
  const range = toggleDatePeriod({ from: state.modifiedFrom, to: state.modifiedTo }, value);
  return { modifiedFrom: range.from, modifiedTo: range.to };
}

function clearField(field: MemoryEntryFilterField): Partial<MemoryEntryFilters> {
  return field === "modified"
    ? { modifiedFrom: undefined, modifiedTo: undefined }
    : { [field]: undefined };
}

/**
 * Nobody can tell that an entry was unused for six months before suggestions were counted for that
 * long. Until then the field says when it will work, in place of an option.
 */
function usageCategory(
  intl: IntlShape,
  usage: MemoryEntryUsage,
  isOn: boolean,
): ViewToolbarFilterCategory<MemoryEntryFilterField> {
  const { countedSince, unusedKnownFrom } = usage;
  // A link can turn it on early. It then finds nothing, and can be taken off.
  const known = isOn || (unusedKnownFrom !== null && Date.parse(unusedKnownFrom) <= Date.now());
  return {
    id: "neverSuggested",
    label: intl.formatMessage(messages.usageLabel),
    icon: <ChartBarIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    secondary: true,
    options: known ? [{ value: "true", label: intl.formatMessage(messages.neverSuggested) }] : [],
    footer: known ? undefined : (
      <TypographyP size="xsmall" tone="subtle">
        {countedSince && unusedKnownFrom ? (
          <FormattedMessage
            {...messages.neverSuggestedFrom}
            values={{
              since: formatFullDay(countedSince, intl),
              from: formatFullDay(unusedKnownFrom, intl),
            }}
          />
        ) : (
          <FormattedMessage {...messages.neverSuggestedNotCounted} />
        )}
      </TypographyP>
    ),
  };
}

/** Someone who may have added entries. */
export type MemoryEntryCreator = {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
};

function filterCategories({
  intl,
  state,
  localeOptions,
  providers,
  members,
  membersLoading,
  usage,
  onStateChange,
}: {
  intl: IntlShape;
  state: MemoryEntryFilters;
  localeOptions: readonly string[];
  providers: readonly string[];
  members: readonly MemoryEntryCreator[];
  membersLoading: boolean;
  usage?: MemoryEntryUsage;
  onStateChange: (patch: Partial<MemoryEntryFilters>) => void;
}): ViewToolbarFilterCategory<MemoryEntryFilterField>[] {
  const locales = localeOptions.map((locale) => languageFilterOption(intl, locale));
  const creator = state.createdByUserId;
  return [
    {
      id: "sourceLocale",
      label: intl.formatMessage(messages.sourceLocaleLabel),
      icon: <GlobeIcon className="size-4" aria-hidden />,
      choice: "one",
      options: locales,
    },
    {
      id: "targetLocale",
      label: intl.formatMessage(messages.targetLocaleLabel),
      icon: <TranslateIcon className="size-4" aria-hidden />,
      choice: "one",
      options: locales,
    },
    {
      id: "origin",
      label: intl.formatMessage(messages.originLabel),
      icon: <SignInIcon className="size-4" aria-hidden />,
      choice: "one",
      options: MEMORY_ENTRY_ORIGINS.map((origin) => ({
        value: origin,
        ...memoryEntryOriginOption(intl, origin),
      })),
    },
    {
      id: "createdByUserId",
      label: intl.formatMessage(messages.creatorLabel),
      icon: <UserCircleIcon className="size-4" aria-hidden />,
      choice: "one",
      loading: membersLoading,
      options: [
        ...members.map(({ userId, displayName, avatarUrl }) =>
          personFilterOption({ userId, name: displayName, avatarUrl }),
        ),
        // Someone who left the workspace, picked from one of their entries.
        ...(creator && !members.some((member) => member.userId === creator)
          ? [
              personFilterOption({
                userId: creator,
                name: intl.formatMessage(messages.formerMember),
              }),
            ]
          : []),
      ],
    },
    dateFilterCategory({
      intl,
      id: "modified",
      label: intl.formatMessage(messages.sortUpdatedAt),
      icon: <CalendarBlankIcon className="size-4" aria-hidden />,
      range: { from: state.modifiedFrom, to: state.modifiedTo },
      onRangeChange: ({ from, to }) => onStateChange({ modifiedFrom: from, modifiedTo: to }),
    }),
    {
      id: "sameAsSource",
      label: intl.formatMessage(messages.targetTextLabel),
      icon: <CopyIcon className="size-4" aria-hidden />,
      choice: "one",
      operator: "none",
      secondary: true,
      options: [{ value: "true", label: intl.formatMessage(messages.chipSameAsSource) }],
    },
    ...(usage ? [usageCategory(intl, usage, Boolean(state.neverSuggested))] : []),
    ...(providers.length > 0
      ? [
          {
            id: "provider" as const,
            label: intl.formatMessage(messages.providerLabel),
            icon: <PlugIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            secondary: true,
            options: providers.map((provider) => ({ value: provider, label: provider })),
          },
        ]
      : []),
    // An import has no name to pick it by, so it is offered once an entry has led to it.
    ...(state.importBatchId
      ? [
          {
            id: "importBatchId" as const,
            label: intl.formatMessage(messages.importBatchLabel),
            icon: <UploadSimpleIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            operator: "none" as const,
            secondary: true,
            options: [
              {
                value: state.importBatchId,
                label: intl.formatMessage(messages.importBatchValue, {
                  id: state.importBatchId.slice(0, 8),
                }),
              },
            ],
          },
        ]
      : []),
  ];
}

/** The review views, search, filters and order above a translation memory's entries. */
export function MemoryEntryToolbar({
  state,
  savedViews,
  searchDraft,
  localeOptions,
  providers,
  members,
  membersLoading,
  onSearchDraftChange,
  onStateChange,
  onClearFilters,
  reviewCounts,
  usage,
}: {
  state: MemoryEntryFilters;
  /** Leave out for a list that can't save views. */
  savedViews?: SavedViews;
  searchDraft: string;
  localeOptions: readonly string[];
  /** The TMSs an entry can come from. */
  providers: readonly string[];
  /** The people in the workspace, to filter by who added an entry. */
  members: readonly MemoryEntryCreator[];
  membersLoading: boolean;
  onSearchDraftChange: (value: string) => void;
  onStateChange: (patch: Partial<MemoryEntryFilters>) => void;
  onClearFilters: () => void;
  /** Draft and rejected counts for the review views. */
  reviewCounts: { pending: number; rejected: number };
  /** Absent until the list has loaded, or while nobody counts. */
  usage?: MemoryEntryUsage;
}) {
  const intl = useIntl();
  const activeView: ReviewView = state.reviewStatus ?? "all";
  const categories = filterCategories({
    intl,
    state,
    localeOptions,
    providers,
    members,
    membersLoading,
    usage,
    onStateChange,
  });
  const selected = selectedValues(state);
  const activeFilters = activeFiltersOf(categories, selected);
  const onToggleValue = (field: MemoryEntryFilterField, value: string) =>
    onStateChange(toggleValue(state, field, value));

  const columns = useMemoryEntryColumns({
    localePair:
      state.sourceLocale && state.targetLocale
        ? { sourceLocale: state.sourceLocale, targetLocale: state.targetLocale }
        : null,
    showUsed: usage !== undefined,
  });
  const table = useMemoryEntriesLayout();
  const views = {
    views: REVIEW_VIEWS.map((view) => ({
      id: view,
      kind: "system" as const,
      label: reviewViewLabel(intl, view, reviewCounts),
    })),
    selectedViewId: activeView,
    onSelectView: (view: string, fromSaved = false) => {
      if (fromSaved) onClearFilters();
      onStateChange({
        reviewStatus: view === "all" ? undefined : (view as MemoryEntryShownStatus),
      });
    },
  };

  return (
    <ListToolbar
      views={
        savedViews ? (
          <ViewToolbarSavedViews savedViews={savedViews} {...views} />
        ) : (
          <ViewToolbarViews {...views} />
        )
      }
      search={{
        value: searchDraft,
        onChange: onSearchDraftChange,
        placeholder: intl.formatMessage(messages.searchPlaceholder),
        label: intl.formatMessage(messages.searchLabel),
      }}
      controls={
        <>
          <ViewToolbarFilterMenu<MemoryEntryFilterField>
            categories={categories}
            selectedValues={selected}
            onToggleValue={onToggleValue}
            activeCount={activeFilters.length}
          />
          <ViewToolbarDisplayMenu
            orderOptions={[
              { value: "created_at", label: intl.formatMessage(messages.sortCreatedAt) },
              { value: "updated_at", label: intl.formatMessage(messages.sortUpdatedAt) },
              { value: "source_text", label: intl.formatMessage(messages.sortSource) },
              { value: "target_text", label: intl.formatMessage(messages.sortTranslation) },
              { value: "review_status", label: intl.formatMessage(messages.sortReview) },
              ...(usage
                ? [
                    {
                      value: "suggested_count" as const,
                      label: intl.formatMessage(messages.sortUsed),
                    },
                  ]
                : []),
            ]}
            orderBy={state.sort}
            onOrderByChange={(sort) => onStateChange({ sort, sortDir: FIRST_DIRECTION[sort] })}
            orderDirection={state.sortDir}
            onOrderDirectionToggle={() =>
              onStateChange({ sortDir: state.sortDir === "asc" ? "desc" : "asc" })
            }
          />
          {/* On phones the rows have no columns. */}
          <Box hideBelow="small">
            <TableColumnsMenu columns={columns} table={table} />
          </Box>
        </>
      }
    >
      {savedViews ? <SavedViewEditor savedViews={savedViews} /> : null}
      <ViewToolbarActiveFilters<MemoryEntryFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) => onStateChange(clearField(field))}
        onClearAll={onClearFilters}
        variant="page"
      />
    </ListToolbar>
  );
}
