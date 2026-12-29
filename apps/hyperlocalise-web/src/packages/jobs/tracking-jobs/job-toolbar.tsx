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
import { observer } from "mobx-react-lite";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { CircleDashedIcon, UserPlusIcon } from "@phosphor-icons/react";
import { createElement, type ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarFilterCategory,
  type ViewToolbarViewItem,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import type { CustomField } from "@/packages/custom-fields/defining-fields/custom-field";
import {
  fieldFilterCategories,
  filteredFieldId,
  selectedFieldFilters,
  type FieldFilterId,
} from "@/packages/custom-fields/listing-by-fields/field-filters";
import type { FieldFilter } from "@/packages/custom-fields/listing-by-fields/field-list";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";
import { cn } from "@/lib/primitives/cn";

import { jobPlanCategories, type JobPlanField, type JobPlanFilters } from "./job-plan-categories";
import { toggleValue } from "./job-plan-filter";
import { JOB_STATUS_FILTERS, JOB_STATUS_STYLES, type JobStatusFilter } from "./job-status";
import { getJobStatusMessage } from "./job-status.messages";
import { jobToolbarMessages as messages } from "./job-toolbar.messages";

type JobFilterField = "status" | "availability" | JobPlanField | FieldFilterId;

/** Where the value of each language, person, due date and progress field is kept. */
const PLAN_KEYS = {
  language: "locales",
  assignee: "assignees",
  due: "due",
  progress: "progress",
} as const;

const isPlanField = (field: JobFilterField): field is JobPlanField => field in PLAN_KEYS;

const NO_FIELDS: readonly CustomField[] = [];
const NO_FIELD_FILTERS: readonly FieldFilter[] = [];

const AVAILABLE_TO_ME = "me";

/** The statuses people look for most. The filter menu has all of them. */
const STATUS_VIEWS = ["all", "waiting_for_review", "succeeded"] as const;

/** Lists to choose from, such as our own jobs and those of a TMS, in place of the status views. */
export type JobToolbarViews = {
  items: readonly ViewToolbarViewItem[];
  selectedId: string;
  onSelect: (viewId: string) => void;
};

/** Each status has the icon and color it has on the board. */
function statusCategory(intl: IntlShape): ViewToolbarFilterCategory<JobFilterField> {
  return {
    id: "status",
    label: intl.formatMessage(messages.statusLabel),
    icon: <CircleDashedIcon className="size-4" aria-hidden />,
    choice: "one",
    options: JOB_STATUS_FILTERS.map((status) => ({
      value: status,
      label: intl.formatMessage(getJobStatusMessage(status)),
      icon: createElement(JOB_STATUS_STYLES[status].icon, {
        "aria-hidden": true,
        className: cn("size-4", JOB_STATUS_STYLES[status].iconClassName),
      }),
    })),
  };
}

function availabilityCategory(intl: IntlShape): ViewToolbarFilterCategory<JobFilterField> {
  return {
    id: "availability",
    label: intl.formatMessage(messages.availabilityLabel),
    icon: <UserPlusIcon className="size-4" aria-hidden />,
    choice: "one",
    operator: "none",
    options: [{ value: AVAILABLE_TO_ME, label: intl.formatMessage(messages.availableToMe) }],
  };
}

/** The line above a list of jobs: its views, search, filters, display and buttons. */
export const JobToolbar = observer(function JobToolbar({
  title,
  views,
  searchDraft,
  onSearchDraftChange,
  statusFilter,
  onStatusFilterChange,
  onClearFilters,
  showStatusFilter = true,
  availableOnly = false,
  onAvailableOnlyChange,
  plan,
  fields = NO_FIELDS,
  fieldFilters = NO_FIELD_FILTERS,
  onToggleFieldFilter,
  onClearFieldFilter,
  savedViews,
  controls,
  actions,
}: {
  title?: ReactNode;
  views?: JobToolbarViews;
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  statusFilter: JobStatusFilter;
  onStatusFilterChange: (status: JobStatusFilter) => void;
  onClearFilters: () => void;
  /** Not on the board, which has a column for each status. */
  showStatusFilter?: boolean;
  /** Set to offer the Available to me filter: tasks nobody has yet that the reader may claim. */
  availableOnly?: boolean;
  onAvailableOnlyChange?: (availableOnly: boolean) => void;
  /** Set to offer the filters by language, person, due date and progress. */
  plan?: JobPlanFilters;
  /** The workspace's own fields that jobs can be filtered by. */
  fields?: readonly CustomField[];
  fieldFilters?: readonly FieldFilter[];
  onToggleFieldFilter?: (fieldId: string, value: string) => void;
  onClearFieldFilter?: (fieldId: string) => void;
  /** Leave out for a list that can't save views. */
  savedViews?: SavedViews;
  /** The display menu and the columns. */
  controls?: ReactNode;
  /** The page's buttons, the main one last. */
  actions?: ReactNode;
}) {
  const intl = useIntl();
  const categories: ViewToolbarFilterCategory<JobFilterField>[] = [
    ...(showStatusFilter ? [statusCategory(intl)] : []),
    ...jobPlanCategories(plan, intl),
    ...(onAvailableOnlyChange ? [availabilityCategory(intl)] : []),
    ...fieldFilterCategories(fields, intl),
  ];
  const selected = {
    status: showStatusFilter && statusFilter !== "all" ? [statusFilter] : [],
    availability: onAvailableOnlyChange && availableOnly ? [AVAILABLE_TO_ME] : [],
    language: plan?.value.locales ?? [],
    assignee: plan?.people ? plan.value.assignees : [],
    due: plan?.value.due ?? [],
    progress: plan?.offersProgress ? plan.value.progress : [],
    ...selectedFieldFilters(fields, fieldFilters),
  };
  const hasStatusViews = !views && showStatusFilter;
  // An open saved view shows all its filters. Without one, the status view says it already.
  const statusView =
    hasStatusViews && !savedViews?.selectedViewId
      ? STATUS_VIEWS.find((status) => status === statusFilter)
      : undefined;
  const activeFilters = activeFiltersOf(categories, selected).filter(
    ({ field }) => field !== "status" || !statusView,
  );
  const viewBar = {
    views:
      views?.items ??
      (hasStatusViews
        ? STATUS_VIEWS.map((status) => ({
            id: status,
            kind: "system" as const,
            label: intl.formatMessage(
              status === "all" ? messages.allJobs : getJobStatusMessage(status),
            ),
          }))
        : []),
    selectedViewId: views?.selectedId ?? statusView ?? "",
    onSelectView: (viewId: string, fromSaved = false) => {
      if (views) {
        views.onSelect(viewId);
        return;
      }
      if (fromSaved) onClearFilters();
      onStatusFilterChange(viewId as JobStatusFilter);
    },
  };
  const setPlanValues = (
    field: JobPlanField,
    change: (values: readonly string[]) => readonly string[],
  ) => {
    const key = PLAN_KEYS[field];
    plan?.onChange({ ...plan.value, [key]: change(plan.value[key]) });
  };
  const onToggleValue = (field: JobFilterField, value: string) => {
    const fieldId = filteredFieldId(field);
    if (fieldId) onToggleFieldFilter?.(fieldId, value);
    else if (isPlanField(field)) setPlanValues(field, (values) => toggleValue(values, value));
    else if (field === "availability") onAvailableOnlyChange?.(!availableOnly);
    else onStatusFilterChange(value === statusFilter ? "all" : (value as JobStatusFilter));
  };

  return (
    <ListToolbar
      title={title}
      views={
        savedViews ? (
          <ViewToolbarSavedViews savedViews={savedViews} {...viewBar} />
        ) : viewBar.views.length > 0 ? (
          <ViewToolbarViews {...viewBar} />
        ) : undefined
      }
      search={{
        value: searchDraft,
        onChange: onSearchDraftChange,
        placeholder: intl.formatMessage(messages.searchPlaceholder),
        label: intl.formatMessage(messages.searchLabel),
      }}
      controls={
        <>
          {categories.length > 0 ? (
            <ViewToolbarFilterMenu<JobFilterField>
              categories={categories}
              selectedValues={selected}
              onToggleValue={onToggleValue}
              activeCount={activeFilters.length}
            />
          ) : null}
          {controls}
        </>
      }
      actions={actions}
    >
      {savedViews ? <SavedViewEditor savedViews={savedViews} /> : null}
      <ViewToolbarActiveFilters<JobFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) => {
          const fieldId = filteredFieldId(field);
          if (fieldId) onClearFieldFilter?.(fieldId);
          else if (isPlanField(field)) setPlanValues(field, () => []);
          else if (field === "availability") onAvailableOnlyChange?.(false);
          else onStatusFilterChange("all");
        }}
        onClearAll={onClearFilters}
        variant="page"
      />
    </ListToolbar>
  );
});
