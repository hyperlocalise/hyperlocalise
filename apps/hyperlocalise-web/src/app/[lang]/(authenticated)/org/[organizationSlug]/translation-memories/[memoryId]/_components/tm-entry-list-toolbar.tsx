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
  ChartBarIcon,
  CopyIcon,
  GlobeIcon,
  PlugIcon,
  SignInIcon,
  TranslateIcon,
  UploadSimpleIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedDate, FormattedMessage, useIntl, type IntlShape } from "react-intl";

import type { MemoryEntryUsageInfo } from "@/api/routes/memory/memory.schema";
import { TypographyP } from "@/components/ui/typography";
import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { ExpandingSearchField } from "@/components/ui/search-field";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { dateFilterCategory } from "@/components/ui/view-toolbar-date-filter";
import {
  activeFiltersOf,
  selectedDatePeriod,
  toggleDatePeriod,
} from "@/components/ui/view-toolbar-filter-values";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { tmEntryExplorerMessages as messages } from "./tm-entry-explorer.messages";
import {
  TM_ENTRY_ORIGINS,
  TM_ENTRY_PROVIDERS,
  type TmEntryListUrlState,
  type TmEntryReviewStatus,
} from "../store/tm-entry-list-state";

function originLabel(intl: IntlShape, origin: string): string {
  switch (origin) {
    case "manual":
      return intl.formatMessage(messages.originManual);
    case "import":
      return intl.formatMessage(messages.originImport);
    case "sync":
      return intl.formatMessage(messages.originSync);
    case "file_job":
      return intl.formatMessage(messages.originFileJob);
    case "approved_job":
      return intl.formatMessage(messages.originApprovedJob);
    default:
      return origin;
  }
}

type ReviewView = "all" | TmEntryReviewStatus;

const REVIEW_VIEWS: ReviewView[] = ["all", "approved", "pending", "rejected"];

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
  }
}

/** Fields that hold one value of the list state. */
const VALUE_FIELDS = [
  "sourceLocale",
  "targetLocale",
  "origin",
  "createdByUserId",
  "provider",
  "importBatchId",
] as const satisfies readonly (keyof TmEntryListUrlState)[];

type TmEntryFilterField = (typeof VALUE_FIELDS)[number] | "modified" | FlagField;

/** Fields that are on or off. */
type FlagField = "sameAsSource" | "neverSuggested";

const isValueField = (field: TmEntryFilterField): field is (typeof VALUE_FIELDS)[number] =>
  (VALUE_FIELDS as readonly string[]).includes(field);

function selectedValues(state: TmEntryListUrlState) {
  const selected: Partial<Record<TmEntryFilterField, readonly string[]>> = {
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
  state: TmEntryListUrlState,
  field: TmEntryFilterField,
  value: string,
): Partial<TmEntryListUrlState> {
  if (isValueField(field)) return { [field]: state[field] === value ? undefined : value };
  if (field !== "modified") return { [field]: state[field] ? undefined : true };
  const range = toggleDatePeriod({ from: state.modifiedFrom, to: state.modifiedTo }, value);
  return { modifiedFrom: range.from, modifiedTo: range.to };
}

function clearField(field: TmEntryFilterField): Partial<TmEntryListUrlState> {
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
  usage: MemoryEntryUsageInfo,
  isOn: boolean,
): ViewToolbarFilterCategory<TmEntryFilterField> {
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
              since: <FormattedDate value={countedSince} dateStyle="medium" />,
              from: <FormattedDate value={unusedKnownFrom} dateStyle="medium" />,
            }}
          />
        ) : (
          <FormattedMessage {...messages.neverSuggestedNotCounted} />
        )}
      </TypographyP>
    ),
  };
}

type Member = { userId: string; displayName: string; avatarUrl?: string | null };

function filterCategories({
  intl,
  state,
  localeOptions,
  members,
  membersLoading,
  usage,
  onStateChange,
}: {
  intl: IntlShape;
  state: TmEntryListUrlState;
  localeOptions: readonly string[];
  members: readonly Member[];
  membersLoading: boolean;
  usage?: MemoryEntryUsageInfo;
  onStateChange: (patch: Partial<TmEntryListUrlState>) => void;
}): ViewToolbarFilterCategory<TmEntryFilterField>[] {
  const locales = localeOptions.map((locale) => ({
    value: locale,
    label: formatLocaleOptionLabel(intl, locale),
  }));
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
      options: TM_ENTRY_ORIGINS.map((origin) => ({
        value: origin,
        label: originLabel(intl, origin),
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
    {
      id: "provider",
      label: intl.formatMessage(messages.providerLabel),
      icon: <PlugIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: TM_ENTRY_PROVIDERS.map((provider) => ({ value: provider, label: provider })),
    },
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
export function TmEntryListToolbar({
  organizationSlug,
  state,
  searchDraft,
  localeOptions,
  onSearchDraftChange,
  onStateChange,
  onClearFilters,
  reviewCounts,
  usage,
}: {
  organizationSlug: string;
  state: TmEntryListUrlState;
  searchDraft: string;
  localeOptions: string[];
  onSearchDraftChange: (value: string) => void;
  onStateChange: (patch: Partial<TmEntryListUrlState>) => void;
  onClearFilters: () => void;
  /** Draft and rejected counts for the review views. */
  reviewCounts: { pending: number; rejected: number };
  /** Absent until the list has loaded, or when go-svc does not count yet. */
  usage?: MemoryEntryUsageInfo;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const membersQuery = useQuery({
    queryKey: ["org-members", organizationSlug, "tm-entry-creators"],
    queryFn: () => client.member.list(organizationSlug),
    staleTime: 60_000,
    retry: false,
  });
  const activeView: ReviewView = state.reviewStatus ?? "all";
  const categories = filterCategories({
    intl,
    state,
    localeOptions,
    members: (membersQuery.data?.members ?? []).filter((member) => member.status === "active"),
    membersLoading: membersQuery.isLoading,
    usage,
    onStateChange,
  });
  const selected = selectedValues(state);
  const activeFilters = activeFiltersOf(categories, selected);
  const onToggleValue = (field: TmEntryFilterField, value: string) =>
    onStateChange(toggleValue(state, field, value));

  return (
    <Box>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <SegmentedControl
          aria-label={intl.formatMessage(messages.reviewTabsLabel)}
          variant="pill"
          size="compact"
          value={activeView}
          onValueChange={(view) =>
            onStateChange({ reviewStatus: view === "all" ? undefined : view })
          }
        >
          {REVIEW_VIEWS.map((view) => (
            <SegmentedControlItem key={view} value={view}>
              {reviewViewLabel(intl, view, reviewCounts)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <Row spacing="1u" pushToEnd alignY="center" width="auto">
          <ExpandingSearchField
            pageSearch
            value={searchDraft}
            onValueChange={onSearchDraftChange}
            placeholder={intl.formatMessage(messages.searchPlaceholder)}
            label={intl.formatMessage(messages.searchLabel)}
          />
          <ViewToolbarControls>
            <ViewToolbarFilterMenu<TmEntryFilterField>
              categories={categories}
              selectedValues={selected}
              onToggleValue={onToggleValue}
              activeCount={activeFilters.length}
            />
            <ViewToolbarDisplayMenu
              orderOptions={[
                { value: "created_at", label: intl.formatMessage(messages.sortCreatedAt) },
                { value: "updated_at", label: intl.formatMessage(messages.sortUpdatedAt) },
              ]}
              orderBy={state.sort}
              onOrderByChange={(sort) => onStateChange({ sort })}
              orderDirection={state.sortDir}
              onOrderDirectionToggle={() =>
                onStateChange({ sortDir: state.sortDir === "asc" ? "desc" : "asc" })
              }
            />
          </ViewToolbarControls>
        </Row>
      </Row>
      <ViewToolbarActiveFilters<TmEntryFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) => onStateChange(clearField(field))}
        onClearAll={onClearFilters}
        variant="page"
      />
    </Box>
  );
}
