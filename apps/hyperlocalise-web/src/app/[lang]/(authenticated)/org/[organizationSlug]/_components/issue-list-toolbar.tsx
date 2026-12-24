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
  CircleDashedIcon,
  FlagIcon,
  FolderSimpleIcon,
  GlobeIcon,
  TagIcon,
  UserIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Separator } from "@/components/ui/separator";
import { type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
  type ViewToolbarQuickFilter,
  type ViewToolbarViewItem,
} from "@/components/ui/view-toolbar";
import { SavedViewEditor } from "@/packages/saving-views/saved-view-editor";
import type { SavedViews } from "@/packages/saving-views/saved-views-store";
import { ViewToolbarSavedViews } from "@/packages/saving-views/view-toolbar-saved-views";
import { ExpandingSearchField } from "@/components/ui/search-field";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import {
  ISSUE_LIST_SORT_FIELDS,
  ISSUE_LIST_VIEWS,
  ISSUE_PRIORITIES,
  type IssueListView,
  type IssuePriority,
} from "@/lib/projects/issue-sheet/issue-list-constants";

import { IssuePriorityIcon } from "./issue-detail/issue-priority-icon";
import { IssueStatusIcon } from "@/components/issue-status-icon/issue-status-icon";
import {
  getIssueAssigneeFilterMessage,
  getIssueListSortMessage,
  getIssueListViewMessage,
  getIssueStatusFilterMessage,
  getIssueTypeFilterMessage,
  issueListFiltersBarMessages as messages,
} from "./issue-list-filters-bar.messages";
import {
  DEFAULT_ISSUE_LIST_SORT,
  getActiveIssueFilterChips,
  ISSUE_ASSIGNEE_FILTERS,
  ISSUE_STATUS_FILTERS,
  ISSUE_TYPE_FILTERS,
  type IssueAssigneeFilter,
  type IssueFilterChip,
  type IssueListUrlState,
  type IssueStatusFilter,
  type IssueTypeFilter,
} from "./issue-list-url-state";

type ProjectOption = { id: string; name: string };
type FilterKey = "status" | "issueType" | "priority" | "locale" | "assignee" | "projectId";
type ActiveFilterField = FilterKey | "search";

function mapIssueFilterChipToActiveFilter(
  intl: ReturnType<typeof useIntl>,
  chip: IssueFilterChip,
): ViewToolbarActiveFilter<ActiveFilterField> {
  switch (chip.key) {
    case "status":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.statusLabel),
        valueLabel: intl.formatMessage(getIssueStatusFilterMessage(chip.value)),
      };
    case "issueType":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.typeLabel),
        valueLabel: intl.formatMessage(getIssueTypeFilterMessage(chip.value)),
      };
    case "priority":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.priorityLabel),
        valueLabel: chip.value,
      };
    case "locale":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.localeLabel),
        valueLabel: chip.value,
      };
    case "assignee":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.assigneeLabel),
        valueLabel: intl.formatMessage(getIssueAssigneeFilterMessage(chip.value)),
      };
    case "projectId":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.projectLabel),
        valueLabel: chip.projectName,
      };
    case "search":
      return {
        id: chip.key,
        field: chip.key,
        fieldLabel: intl.formatMessage(messages.searchLabel),
        valueLabel: chip.value,
      };
  }
}

/**
 * Queries list toolbar built on the design system `ViewToolbar`: preset views on the left,
 * expandable search, progressive-disclosure filter and display menus, optional page actions on
 * the right, and removable active filter chips below.
 */
export function IssueListToolbar({
  state,
  searchDraft,
  onSearchDraftChange,
  onStateChange,
  onClearFilters,
  savedViews,
  projects,
  locales = [],
  searchPlaceholder,
  actions,
}: {
  state: IssueListUrlState;
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  onStateChange: (patch: Partial<IssueListUrlState>) => void;
  onClearFilters: () => void;
  /** The views people saved of this list, beside the built-in ones. */
  savedViews?: SavedViews;
  projects?: ProjectOption[];
  locales?: string[];
  searchPlaceholder?: string;
  actions?: ReactNode;
}) {
  const intl = useIntl();
  const resolvedSearchPlaceholder =
    searchPlaceholder ?? intl.formatMessage(messages.searchPlaceholder);
  const filterLabel = intl.formatMessage(messages.filterButton);
  const displayLabel = intl.formatMessage(messages.displayAction);

  const projectNameById = Object.fromEntries(
    (projects ?? []).map((project) => [project.id, project.name]),
  );
  const chips = getActiveIssueFilterChips(state, {
    includeProject: Boolean(projects),
    projectNameById,
  });
  const filterChipCount = chips.filter((chip) => chip.key !== "search").length;
  const activeFilters = chips.map((chip) => mapIssueFilterChipToActiveFilter(intl, chip));

  const views: ViewToolbarViewItem[] = ISSUE_LIST_VIEWS.map((id) => ({
    id,
    label: intl.formatMessage(getIssueListViewMessage(id)),
    kind: "system",
  }));

  const sortOptions = ISSUE_LIST_SORT_FIELDS.map((value) => ({
    value,
    label: intl.formatMessage(getIssueListSortMessage(value)),
  }));

  const localeOptions = [...new Set([...locales, ...(state.locale ? [state.locale] : [])])];

  const categories: ViewToolbarFilterCategory<FilterKey>[] = [
    {
      id: "status",
      label: intl.formatMessage(messages.statusLabel),
      icon: <CircleDashedIcon className="size-3.5" aria-hidden />,
      options: ISSUE_STATUS_FILTERS.map((value) => ({
        value,
        label: intl.formatMessage(getIssueStatusFilterMessage(value)),
        icon: <IssueStatusIcon status={value} className="size-3.5" />,
      })),
    },
    {
      id: "issueType",
      label: intl.formatMessage(messages.typeLabel),
      icon: <TagIcon className="size-3.5" aria-hidden />,
      options: ISSUE_TYPE_FILTERS.map((value) => ({
        value,
        label: intl.formatMessage(getIssueTypeFilterMessage(value)),
      })),
    },
    {
      id: "priority",
      label: intl.formatMessage(messages.priorityLabel),
      icon: <FlagIcon className="size-3.5" aria-hidden />,
      options: ISSUE_PRIORITIES.map((value) => ({
        value,
        label: value,
        icon: <IssuePriorityIcon priority={value} size="sm" />,
      })),
    },
    ...(localeOptions.length
      ? [
          {
            id: "locale" as const,
            label: intl.formatMessage(messages.localeLabel),
            icon: <GlobeIcon className="size-3.5" aria-hidden />,
            options: localeOptions.map((value) => ({
              value,
              label: formatLocaleOptionLabel(intl, value),
            })),
          },
        ]
      : []),
    {
      id: "assignee",
      label: intl.formatMessage(messages.assigneeLabel),
      icon: <UserIcon className="size-3.5" aria-hidden />,
      options: ISSUE_ASSIGNEE_FILTERS.map((value) => ({
        value,
        label: intl.formatMessage(getIssueAssigneeFilterMessage(value)),
      })),
    },
    ...(projects
      ? [
          {
            id: "projectId" as const,
            label: intl.formatMessage(messages.projectLabel),
            icon: <FolderSimpleIcon className="size-3.5" aria-hidden />,
            options: projects.map((project) => ({ value: project.id, label: project.name })),
          },
        ]
      : []),
  ];

  const selectedValues: Partial<Record<FilterKey, readonly string[]>> = {
    ...(state.status ? { status: [state.status] } : {}),
    ...(state.issueType ? { issueType: [state.issueType] } : {}),
    ...(state.priority ? { priority: [state.priority] } : {}),
    ...(state.locale ? { locale: [state.locale] } : {}),
    ...(state.assignee ? { assignee: [state.assignee] } : {}),
    ...(projects && state.projectId ? { projectId: [state.projectId] } : {}),
  };

  function handleToggleFilter(field: FilterKey, value: string) {
    switch (field) {
      case "status":
        onStateChange({
          status: state.status === value ? undefined : (value as IssueStatusFilter),
        });
        return;
      case "issueType":
        onStateChange({
          issueType: state.issueType === value ? undefined : (value as IssueTypeFilter),
        });
        return;
      case "priority":
        onStateChange({
          priority: state.priority === value ? undefined : (value as IssuePriority),
        });
        return;
      case "locale":
        onStateChange({ locale: state.locale === value ? undefined : value });
        return;
      case "assignee":
        onStateChange({
          assignee: state.assignee === value ? undefined : (value as IssueAssigneeFilter),
        });
        return;
      case "projectId":
        onStateChange({ projectId: state.projectId === value ? undefined : value });
        return;
    }
  }

  function selectBuiltInView(viewId: string, fromSaved: boolean) {
    if (fromSaved) {
      // The saved view's filters and sort were part of it, so they go with it.
      onClearFilters();
      onStateChange({ view: viewId as IssueListView, ...DEFAULT_ISSUE_LIST_SORT });
      return;
    }
    if (viewId !== state.view) {
      onStateChange({ view: viewId as IssueListView });
    }
  }

  const quickFilters: ViewToolbarQuickFilter[] = [
    {
      id: "open",
      label: intl.formatMessage(messages.statusOpen),
      active: state.status === "open",
      onToggle: () => handleToggleFilter("status", "open"),
    },
    {
      id: "unassigned",
      label: intl.formatMessage(messages.assigneeUnassigned),
      active: state.assignee === "unassigned",
      onToggle: () => handleToggleFilter("assignee", "unassigned"),
    },
    {
      id: "qa_failure",
      label: intl.formatMessage(messages.typeQaFailure),
      active: state.issueType === "qa_failure",
      tone: "warning",
      icon: <WarningCircleIcon className="size-3" weight="duotone" aria-hidden />,
      onToggle: () => handleToggleFilter("issueType", "qa_failure"),
    },
  ];

  return (
    <Rows spacing="0">
      <ViewToolbar variant="page">
        {savedViews ? (
          <ViewToolbarSavedViews
            savedViews={savedViews}
            views={views}
            selectedViewId={state.view}
            onSelectView={selectBuiltInView}
          />
        ) : (
          <ViewToolbarViews
            views={views}
            selectedViewId={state.view}
            onSelectView={(viewId) => selectBuiltInView(viewId, false)}
          />
        )}
        <ViewToolbarControls>
          <ExpandingSearchField
            pageSearch
            triggerVariant="quiet"
            value={searchDraft}
            onValueChange={onSearchDraftChange}
            placeholder={resolvedSearchPlaceholder}
            label={intl.formatMessage(messages.searchLabel)}
          />

          <ViewToolbarFilterMenu
            categories={categories}
            selectedValues={selectedValues}
            onToggleValue={handleToggleFilter}
            quickFilters={quickFilters}
            activeCount={filterChipCount}
            ariaLabel={filterLabel}
          />

          <ViewToolbarDisplayMenu
            orderOptions={sortOptions}
            orderBy={state.sort}
            onOrderByChange={(sort) => onStateChange({ sort })}
            orderDirection={state.sortDir}
            onOrderDirectionToggle={() =>
              onStateChange({ sortDir: state.sortDir === "asc" ? "desc" : "asc" })
            }
            ariaLabel={displayLabel}
          />

          {actions ? (
            <>
              <Separator orientation="vertical" length="short" aria-hidden />
              {actions}
            </>
          ) : null}
        </ViewToolbarControls>
      </ViewToolbar>

      {savedViews ? <SavedViewEditor savedViews={savedViews} /> : null}

      <ViewToolbarActiveFilters
        filters={activeFilters}
        onRemove={(field) => {
          if (field === "search") {
            onSearchDraftChange("");
            onStateChange({ search: "" });
            return;
          }
          onStateChange({ [field]: undefined });
        }}
        onClearAll={onClearFilters}
        variant="page"
      />
    </Rows>
  );
}
