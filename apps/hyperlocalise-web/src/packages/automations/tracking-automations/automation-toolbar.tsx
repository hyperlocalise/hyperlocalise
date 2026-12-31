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
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { FlowArrowIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { AutomationsIcon, ProjectsIcon } from "@/components/ui/app-icons";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { automationListMessages as listMessages } from "./automation-list.messages";
import { automationToolbarMessages as messages } from "./automation-toolbar.messages";
import {
  countAutomations,
  NO_AUTOMATION_FILTERS,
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

type AutomationFilterProps = {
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
}: AutomationFilterProps) {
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

/** The line above the list: a view for each status with its count, the saved views, search and filters. */
export function AutomationToolbar({
  title,
  savedViews,
  isLoading = false,
  actions,
  ...props
}: AutomationFilterProps & {
  title: string;
  /** Leave out for a list that can't save views. */
  savedViews?: SavedViews;
  /** Leaves the counts out, which are not known yet. */
  isLoading?: boolean;
  /** The way to a new automation. */
  actions?: ReactNode;
}) {
  const intl = useIntl();
  const { categories, selectedValues, activeFilters, onToggleValue } = useFilterMenu(props);
  const { automations, filters, onFiltersChange, offersProject } = props;
  const counts = countAutomations(automations);
  const statuses = (["all", "active", "paused", "draft"] as const).filter(
    // A saved view can ask for drafts when there are none.
    (status) => status !== "draft" || counts.draft > 0 || filters.status === "draft",
  );
  const views = statuses.map((status) => {
    const label = intl.formatMessage(STATUS_FILTER_MESSAGES[status]);
    return {
      id: status,
      kind: "system" as const,
      label: isLoading
        ? label
        : intl.formatMessage(messages.filterCount, {
            label,
            count: intl.formatNumber(counts[status]),
          }),
    };
  });
  const selectStatus = (status: string, fromSaved = false) =>
    onFiltersChange({
      ...(fromSaved ? { ...NO_AUTOMATION_FILTERS, query: filters.query } : filters),
      status: status as AutomationFilters["status"],
    });

  return (
    <ListToolbar
      title={title}
      views={
        savedViews ? (
          <ViewToolbarSavedViews
            savedViews={savedViews}
            views={views}
            selectedViewId={filters.status}
            onSelectView={selectStatus}
          />
        ) : (
          <ViewToolbarViews
            views={views}
            selectedViewId={filters.status}
            onSelectView={(status) => selectStatus(status)}
          />
        )
      }
      search={{
        value: filters.query,
        onChange: (query) => onFiltersChange({ ...filters, query }),
        label: intl.formatMessage(messages.searchPlaceholder),
        placeholder: intl.formatMessage(messages.searchPlaceholder),
      }}
      controls={
        offersProject ? (
          <ViewToolbarFilterMenu<AutomationFilterField>
            categories={categories}
            selectedValues={selectedValues}
            onToggleValue={onToggleValue}
            activeCount={activeFilters.length}
          />
        ) : null
      }
      actions={actions}
    >
      {savedViews ? <SavedViewEditor savedViews={savedViews} /> : null}
      <AutomationActiveFilters {...props} />
    </ListToolbar>
  );
}

/** The filters that are on, where each can be changed or removed. */
function AutomationActiveFilters(props: AutomationFilterProps) {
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
