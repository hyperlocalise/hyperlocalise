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
import { CircleDashedIcon, UserPlusIcon } from "@phosphor-icons/react";
import { createElement, type ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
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

import { JOB_STATUS_FILTERS, JOB_STATUS_STYLES, type JobStatusFilter } from "./job-status";
import { getJobStatusMessage } from "./job-status.messages";
import { jobToolbarMessages as messages } from "./job-toolbar.messages";

type JobFilterField = "status" | "availability" | FieldFilterId;

const NO_FIELDS: readonly CustomField[] = [];
const NO_FIELD_FILTERS: readonly FieldFilter[] = [];

const AVAILABLE_TO_ME = "me";

/** The search needs room too. The other views are under "N more". */
const VISIBLE_SAVED_VIEWS = 3;

/** The jobs list's filters. A status has the icon and color it has on the board. */
function filterCategories(
  intl: IntlShape,
  { offersStatus, offersAvailability }: { offersStatus: boolean; offersAvailability: boolean },
): ViewToolbarFilterCategory<JobFilterField>[] {
  const status: ViewToolbarFilterCategory<JobFilterField> = {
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
  return [
    ...(offersStatus ? [status] : []),
    ...(offersAvailability
      ? [
          {
            id: "availability" as const,
            label: intl.formatMessage(messages.availabilityLabel),
            icon: <UserPlusIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            operator: "none" as const,
            options: [
              { value: AVAILABLE_TO_ME, label: intl.formatMessage(messages.availableToMe) },
            ],
          },
        ]
      : []),
  ];
}

/** The search and filters above a list of jobs. */
export function JobToolbar({
  searchDraft,
  onSearchDraftChange,
  statusFilter,
  onStatusFilterChange,
  onClearFilters,
  showStatusFilter = true,
  availableOnly = false,
  onAvailableOnlyChange,
  fields = NO_FIELDS,
  fieldFilters = NO_FIELD_FILTERS,
  onToggleFieldFilter,
  onClearFieldFilter,
  savedViews,
  trailing,
}: {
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
  /** The workspace's own fields that jobs can be filtered by. */
  fields?: readonly CustomField[];
  fieldFilters?: readonly FieldFilter[];
  onToggleFieldFilter?: (fieldId: string, value: string) => void;
  onClearFieldFilter?: (fieldId: string) => void;
  /** Leave out for a list that can't save views. */
  savedViews?: SavedViews;
  trailing?: ReactNode;
}) {
  const intl = useIntl();
  const categories = [
    ...filterCategories(intl, {
      offersStatus: showStatusFilter,
      offersAvailability: onAvailableOnlyChange !== undefined,
    }),
    ...fieldFilterCategories(fields, intl),
  ];
  const selected = {
    status: showStatusFilter && statusFilter !== "all" ? [statusFilter] : [],
    availability: onAvailableOnlyChange && availableOnly ? [AVAILABLE_TO_ME] : [],
    ...selectedFieldFilters(fields, fieldFilters),
  };
  const activeFilters = activeFiltersOf(categories, selected);
  const onToggleValue = (field: JobFilterField, value: string) => {
    const fieldId = filteredFieldId(field);
    if (fieldId) onToggleFieldFilter?.(fieldId, value);
    else if (field === "availability") onAvailableOnlyChange?.(!availableOnly);
    else onStatusFilterChange(value === statusFilter ? "all" : (value as JobStatusFilter));
  };

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {savedViews ? (
          <ViewToolbarSavedViews
            savedViews={savedViews}
            maxVisibleSavedViews={VISIBLE_SAVED_VIEWS}
          />
        ) : null}
        <div className="min-w-[12rem] flex-1 md:max-w-md">
          <SearchField
            pageSearch
            value={searchDraft}
            onValueChange={onSearchDraftChange}
            placeholder={intl.formatMessage(messages.searchPlaceholder)}
            label={intl.formatMessage(messages.searchLabel)}
          />
        </div>
        <Row spacing="1u" pushToEnd alignY="center" width="auto">
          {categories.length > 0 ? (
            <ViewToolbarFilterMenu<JobFilterField>
              categories={categories}
              selectedValues={selected}
              onToggleValue={onToggleValue}
              activeCount={activeFilters.length}
            />
          ) : null}
          {trailing}
        </Row>
      </Row>
      {savedViews ? <SavedViewEditor savedViews={savedViews} /> : null}
      <ViewToolbarActiveFilters<JobFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) => {
          const fieldId = filteredFieldId(field);
          if (fieldId) onClearFieldFilter?.(fieldId);
          else if (field === "availability") onAvailableOnlyChange?.(false);
          else onStatusFilterChange("all");
        }}
        onClearAll={onClearFilters}
        variant="page"
      />
    </Rows>
  );
}
