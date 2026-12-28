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
import { FlowArrowIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { AutomationsIcon, ProjectsIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { automationListMessages as listMessages } from "./automation-list.messages";
import { automationToolbarMessages as messages } from "./automation-toolbar.messages";
import {
  countAutomations,
  type AutomationFilters,
  type ProjectNames,
  type TrackedAutomation,
} from "./tracked-automation";

const STATUS_FILTER_MESSAGES: Record<AutomationFilters["status"], MessageDescriptor> = {
  all: messages.filterAll,
  active: listMessages.statusActive,
  paused: listMessages.statusPaused,
  draft: listMessages.statusDraft,
};

type AutomationFilterField = "type" | "project";

const WORKSPACE_VALUE = "workspace";

/** The filters in the menu. The status has its own buttons above the list, with a count each. */
function filterCategories(
  intl: IntlShape,
  automations: readonly Pick<TrackedAutomation, "projectId">[],
  projectNames: ProjectNames,
  offersType: boolean,
): ViewToolbarFilterCategory<AutomationFilterField>[] {
  // Only projects that have an automation, as any other would empty the list.
  const projects = [...new Set(automations.map((automation) => automation.projectId))].flatMap(
    (projectId) => {
      const label = projectId ? projectNames?.get(projectId) : undefined;
      return projectId && label ? [{ value: projectId, label }] : [];
    },
  );
  return [
    {
      id: "project",
      label: intl.formatMessage(listMessages.columnProject),
      icon: <ProjectsIcon className="size-4" aria-hidden />,
      choice: "one",
      loading: projectNames === undefined,
      options: [
        {
          value: WORKSPACE_VALUE,
          label: intl.formatMessage(listMessages.projectWorkspace),
        },
        ...projects.toSorted((left, right) => left.label.localeCompare(right.label)),
      ],
    },
    ...(offersType
      ? [
          {
            id: "type" as const,
            label: intl.formatMessage(messages.filterTypeLabel),
            icon: <AutomationsIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            options: [
              {
                value: "agent",
                label: intl.formatMessage(listMessages.typeAgent),
                icon: <UnicornIcon className="size-3.5" />,
              },
              {
                value: "workflow",
                label: intl.formatMessage(listMessages.typeWorkflow),
                icon: <FlowArrowIcon className="size-4" aria-hidden />,
              },
            ],
          },
        ]
      : []),
  ];
}

type AutomationToolbarProps = {
  /** Every automation, before filtering. */
  automations: readonly Pick<TrackedAutomation, "projectId" | "status">[];
  filters: AutomationFilters;
  onFiltersChange: (filters: AutomationFilters) => void;
  projectNames?: ProjectNames;
  /** Offers to filter by project, for a list with automations of more than one. */
  offersProject: boolean;
  /** Offers to filter by type, for a list with both agents and workflows. */
  offersType: boolean;
};

function useFilterMenu({
  automations,
  filters,
  onFiltersChange,
  projectNames,
  offersProject,
  offersType,
}: AutomationToolbarProps) {
  const intl = useIntl();
  const categories = filterCategories(intl, automations, projectNames, offersType);
  const selectedValues = {
    type: filters.type === "all" ? [] : [filters.type],
    project: filters.projectId === undefined ? [] : [filters.projectId ?? WORKSPACE_VALUE],
  };
  const setFilter = (field: AutomationFilterField, value: string | null) =>
    onFiltersChange(
      field === "type"
        ? { ...filters, type: (value ?? "all") as AutomationFilters["type"] }
        : {
            ...filters,
            projectId: value === null ? undefined : value === WORKSPACE_VALUE ? null : value,
          },
    );
  return {
    categories,
    selectedValues,
    activeFilters: offersProject ? activeFiltersOf(categories, selectedValues) : [],
    setFilter,
    onToggleValue: (field: AutomationFilterField, value: string) =>
      setFilter(field, selectedValues[field][0] === value ? null : value),
  };
}

/** The search and the filter menu, for the page's header. */
export function AutomationSearch(props: AutomationToolbarProps) {
  const intl = useIntl();
  const { categories, selectedValues, activeFilters, onToggleValue } = useFilterMenu(props);
  const { filters, onFiltersChange, offersProject } = props;

  return (
    <Row spacing="1u" alignY="center" collapseBelow="small">
      <SearchField
        pageSearch
        width="large"
        value={filters.query}
        onValueChange={(query) => onFiltersChange({ ...filters, query })}
        label={intl.formatMessage(messages.searchPlaceholder)}
        placeholder={intl.formatMessage(messages.searchPlaceholder)}
      />
      {offersProject ? (
        <ViewToolbarFilterMenu<AutomationFilterField>
          categories={categories}
          selectedValues={selectedValues}
          onToggleValue={onToggleValue}
          activeCount={activeFilters.length}
        />
      ) : null}
    </Row>
  );
}

/** A button for each status with how many automations have it. */
export function AutomationStatusFilter({
  automations,
  filters,
  onFiltersChange,
  isLoading = false,
}: Pick<AutomationToolbarProps, "automations" | "filters" | "onFiltersChange"> & {
  /** Leaves the counts out, which are not known yet. */
  isLoading?: boolean;
}) {
  const intl = useIntl();
  const counts = countAutomations(automations);
  const statusFilters = (["all", "active", "paused", "draft"] as const).filter(
    // A saved view can ask for drafts when there are none.
    (status) => status !== "draft" || counts.draft > 0 || filters.status === "draft",
  );

  return (
    <div className="-mx-1 -my-2 overflow-x-auto px-1 py-2">
      <SegmentedControl<AutomationFilters["status"]>
        variant="pill"
        value={filters.status}
        aria-label={intl.formatMessage(messages.filterStatusLabel)}
        onValueChange={(status) => onFiltersChange({ ...filters, status })}
      >
        {statusFilters.map((status) => (
          <SegmentedControlItem key={status} value={status}>
            <FormattedMessage
              {...messages.filterCount}
              values={{
                label: intl.formatMessage(STATUS_FILTER_MESSAGES[status]),
                count: isLoading ? null : <span className="tabular-nums">{counts[status]}</span>,
              }}
            />
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

/** The filters that are on, above the list, where each can be changed or removed. */
export function AutomationActiveFilters(props: AutomationToolbarProps) {
  const { categories, selectedValues, activeFilters, setFilter, onToggleValue } =
    useFilterMenu(props);

  return (
    <ViewToolbarActiveFilters<AutomationFilterField>
      filters={activeFilters}
      categories={categories}
      selectedValues={selectedValues}
      onToggleValue={onToggleValue}
      onRemove={(field) => setFilter(field, null)}
      onClearAll={() =>
        props.onFiltersChange({ ...props.filters, type: "all", projectId: undefined })
      }
      variant="page"
    />
  );
}
