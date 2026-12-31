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
  ArrowsClockwiseIcon,
  DatabaseIcon,
  PencilSimpleIcon,
  PlugIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { PadlockIcon, ProjectsIcon } from "@/components/ui/app-icons";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import {
  NO_MEMORY_FILTERS,
  providerLabel,
  type MemoryAccessFilter,
  type MemoryLibraryFilters as Filters,
} from "../memory-list";
import { memoryLibraryFiltersMessages as messages } from "./memory-library-filters.messages";
import { translationMemoriesPageViewMessages as pageMessages } from "../translation-memories-page-view.messages";

type Field = "source" | "project" | "tmsProject" | "provider" | "sync" | "access" | "drafts";

/** The value of the one option that the drafts filter has. */
const WITH_DRAFTS = "with-drafts";

/** The changes that turn a field off. */
const FIELD_OFF: Record<Field, Partial<Filters>> = {
  source: { sourceFilter: NO_MEMORY_FILTERS.sourceFilter },
  project: { projectFilter: NO_MEMORY_FILTERS.projectFilter },
  tmsProject: { tmsProjectFilter: NO_MEMORY_FILTERS.tmsProjectFilter },
  provider: { providerFilter: NO_MEMORY_FILTERS.providerFilter },
  sync: { syncFilter: NO_MEMORY_FILTERS.syncFilter },
  access: { accessFilter: NO_MEMORY_FILTERS.accessFilter },
  drafts: { draftsOnly: NO_MEMORY_FILTERS.draftsOnly },
};

function fieldChange(field: Field, value: string): Partial<Filters> {
  switch (field) {
    case "source":
      return { sourceFilter: value === "native" ? "native" : "external_tms" };
    case "project":
      return { projectFilter: value };
    case "tmsProject":
      return { tmsProjectFilter: value };
    case "provider":
      return { providerFilter: value };
    case "sync":
      return { syncFilter: value };
    case "access":
      return { accessFilter: value as MemoryAccessFilter };
    case "drafts":
      return { draftsOnly: true };
  }
}

export type MemoryLibraryFilterOptions = {
  filters: Filters;
  onChange: (changes: Partial<Filters>) => void;
  projects: readonly { id: string; name: string }[];
  /** The projects of the TMS that is read live. Null when none is. */
  tmsProjects: { options: readonly { id: string; name: string }[]; loading: boolean } | null;
  /** The providers that manage memories here. */
  providerKinds: readonly string[];
  /** False when every memory is from the workspace, so there is no source to pick. */
  offersSource: boolean;
  /** The logo of a TMS. */
  renderProviderIcon: (providerKind: string) => ReactNode;
};

function useMemoryFilterMenu({
  filters,
  onChange,
  projects,
  tmsProjects,
  providerKinds,
  renderProviderIcon,
  offersSource,
}: MemoryLibraryFilterOptions) {
  const intl = useIntl();
  // Memories of the workspace have no provider, and those read live have no sync state.
  const offersProvider = providerKinds.length > 0 && filters.sourceFilter !== "native";
  const iconProps = { className: "size-4", "aria-hidden": true } as const;
  const fields: ViewToolbarFilterCategory<Field>[] = [
    {
      id: "source",
      label: intl.formatMessage(pageMessages.sourceLabel),
      icon: <DatabaseIcon {...iconProps} />,
      options: offersSource
        ? [
            { value: "native", label: intl.formatMessage(pageMessages.sourceNative) },
            { value: "external_tms", label: intl.formatMessage(pageMessages.sourceExternalTms) },
          ]
        : [],
    },
    {
      id: "project",
      label: intl.formatMessage(messages.projectLabel),
      icon: <ProjectsIcon {...iconProps} />,
      options: projects.map(({ id, name }) => ({ value: id, label: name })),
    },
    {
      id: "tmsProject",
      label: intl.formatMessage(messages.tmsProjectLabel),
      icon: <ProjectsIcon {...iconProps} />,
      loading: tmsProjects?.loading,
      options: (tmsProjects?.options ?? []).map(({ id, name }) => ({ value: id, label: name })),
    },
    {
      id: "provider",
      label: intl.formatMessage(pageMessages.providerLabel),
      icon: <PlugIcon {...iconProps} />,
      options: (offersProvider ? providerKinds : []).map((kind) => ({
        value: kind,
        label: providerLabel(kind),
        icon: renderProviderIcon(kind),
      })),
    },
    {
      id: "sync",
      label: intl.formatMessage(pageMessages.syncLabel),
      icon: <ArrowsClockwiseIcon {...iconProps} />,
      options:
        offersProvider && !tmsProjects
          ? [
              { value: "synced", label: intl.formatMessage(pageMessages.syncSynced) },
              { value: "stale", label: intl.formatMessage(pageMessages.syncStale) },
              { value: "syncing", label: intl.formatMessage(pageMessages.syncSyncing) },
              { value: "error", label: intl.formatMessage(pageMessages.syncError) },
            ]
          : [],
    },
    {
      id: "access",
      label: intl.formatMessage(messages.accessLabel),
      icon: <PadlockIcon {...iconProps} />,
      options: [
        { value: "edit", label: intl.formatMessage(messages.accessEdit) },
        { value: "view", label: intl.formatMessage(messages.accessView) },
      ],
    },
    {
      id: "drafts",
      label: intl.formatMessage(messages.draftsLabel),
      icon: <PencilSimpleIcon {...iconProps} />,
      operator: "none",
      options: [{ value: WITH_DRAFTS, label: intl.formatMessage(messages.draftsToReview) }],
    },
  ];
  // A field without anything to pick is left out.
  const categories = fields
    .filter(({ options, loading }) => options.length > 0 || loading)
    .map((category) => ({ ...category, choice: "one" as const }));

  const chosen = (value: string) => (value === "all" || value === "" ? [] : [value]);
  const selectedValues: Record<Field, readonly string[]> = {
    source: chosen(filters.sourceFilter),
    project: chosen(filters.projectFilter),
    tmsProject: chosen(filters.tmsProjectFilter),
    provider: chosen(filters.providerFilter),
    sync: chosen(filters.syncFilter),
    access: chosen(filters.accessFilter),
    drafts: filters.draftsOnly ? [WITH_DRAFTS] : [],
  };

  return {
    categories,
    selectedValues,
    activeFilters: activeFiltersOf(categories, selectedValues),
    onToggleValue: (field: Field, value: string) =>
      onChange(
        selectedValues[field].includes(value) ? FIELD_OFF[field] : fieldChange(field, value),
      ),
  };
}

/** The Filter button of the library, with its menu. */
export function MemoryLibraryFilterMenu(props: MemoryLibraryFilterOptions) {
  const { categories, selectedValues, activeFilters, onToggleValue } = useMemoryFilterMenu(props);
  return (
    <ViewToolbarFilterMenu<Field>
      categories={categories}
      selectedValues={selectedValues}
      onToggleValue={onToggleValue}
      activeCount={activeFilters.length}
    />
  );
}

/** The filters that are on. People change or remove them here. */
export function MemoryLibraryActiveFilters({
  trailing,
  ...props
}: MemoryLibraryFilterOptions & {
  /** How many memories match. */
  trailing?: ReactNode;
}) {
  const { activeFilters, ...menu } = useMemoryFilterMenu(props);
  if (activeFilters.length === 0) return null;
  return (
    <ViewToolbarActiveFilters<Field>
      {...menu}
      filters={activeFilters}
      onRemove={(field) => props.onChange(FIELD_OFF[field])}
      onClearAll={() => props.onChange(Object.assign({}, ...Object.values(FIELD_OFF)))}
      trailing={trailing}
      variant="page"
    />
  );
}
