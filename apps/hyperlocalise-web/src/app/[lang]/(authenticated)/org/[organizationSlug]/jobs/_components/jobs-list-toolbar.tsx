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
import { cn } from "@/lib/primitives/cn";

import { JOB_STATUS_FILTERS } from "../../_components/workspace-filter-params";
import { columnStyles } from "./jobs-kanban-board";
import { jobsListToolbarMessages as messages } from "./jobs-list-toolbar.messages";
import type { JobsListStatusFilter } from "./jobs-list-url-state";
import { getJobsStatusFilterMessage, jobsPageViewMessages } from "./jobs-page-view.messages";

type JobsFilterField = "status" | "availability";

const AVAILABLE_TO_ME = "me";

/** The jobs list's filters. A status has the icon and color it has on the board. */
function filterCategories(
  intl: IntlShape,
  offersAvailability: boolean,
): ViewToolbarFilterCategory<JobsFilterField>[] {
  return [
    {
      id: "status",
      label: intl.formatMessage(messages.statusLabel),
      icon: <CircleDashedIcon className="size-4" aria-hidden />,
      choice: "one",
      options: JOB_STATUS_FILTERS.map((status) => ({
        value: status,
        label: intl.formatMessage(getJobsStatusFilterMessage(status)),
        icon: createElement(columnStyles[status].icon, {
          "aria-hidden": true,
          weight: columnStyles[status].iconWeight,
          className: cn("size-4", columnStyles[status].iconClassName),
        }),
      })),
    },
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
export function JobsListToolbar({
  searchDraft,
  onSearchDraftChange,
  statusFilter,
  onStatusFilterChange,
  onClearFilters,
  showStatusFilter = true,
  availableOnly = false,
  onAvailableOnlyChange,
  trailing,
}: {
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  statusFilter: JobsListStatusFilter;
  onStatusFilterChange: (status: JobsListStatusFilter) => void;
  onClearFilters: () => void;
  showStatusFilter?: boolean;
  /** Set to offer the Available to me filter: tasks nobody has yet that the reader may claim. */
  availableOnly?: boolean;
  onAvailableOnlyChange?: (availableOnly: boolean) => void;
  trailing?: ReactNode;
}) {
  const intl = useIntl();
  const categories = filterCategories(intl, onAvailableOnlyChange !== undefined);
  const selected = {
    status: showStatusFilter && statusFilter !== "all" ? [statusFilter] : [],
    availability: onAvailableOnlyChange && availableOnly ? [AVAILABLE_TO_ME] : [],
  };
  const activeFilters = activeFiltersOf(categories, selected);
  const onToggleValue = (field: JobsFilterField, value: string) => {
    if (field === "availability") onAvailableOnlyChange?.(!availableOnly);
    else onStatusFilterChange(value === statusFilter ? "all" : (value as JobsListStatusFilter));
  };

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <div className="min-w-[12rem] flex-1 md:max-w-md">
          <SearchField
            pageSearch
            value={searchDraft}
            onValueChange={onSearchDraftChange}
            placeholder={intl.formatMessage(jobsPageViewMessages.filterSearchPlaceholder)}
            label={intl.formatMessage(messages.searchLabel)}
          />
        </div>
        <Row spacing="1u" pushToEnd alignY="center" width="auto">
          {showStatusFilter ? (
            <ViewToolbarFilterMenu<JobsFilterField>
              categories={categories}
              selectedValues={selected}
              onToggleValue={onToggleValue}
              activeCount={activeFilters.length}
            />
          ) : null}
          {trailing}
        </Row>
      </Row>
      <ViewToolbarActiveFilters<JobsFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) =>
          field === "availability" ? onAvailableOnlyChange?.(false) : onStatusFilterChange("all")
        }
        onClearAll={onClearFilters}
        variant="page"
      />
    </Rows>
  );
}
