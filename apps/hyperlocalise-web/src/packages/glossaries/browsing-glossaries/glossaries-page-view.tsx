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
import { PageHeader } from "@/components/ui/page-header";
import type { ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useLoadingRows } from "@/lib/primitives/last-visit/use-last-visit";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";

import { groupByTmsProvider } from "./listing-glossaries/provider-groups";
import { GroupedTable } from "@/components/ui/grouped-table";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import type { TableSort } from "@/components/ui/table-column-layout";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { PageShell } from "@/components/ui/page-shell";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";

import {
  CreateGlossaryDialog,
  type GlossaryCreateProject,
} from "./creating-glossaries/create-glossary-dialog";
import { GlossariesListToolbar } from "./filtering-glossaries/glossaries-list-filters";
import {
  mergeGlossaryPages,
  type GlossaryCreateErrors,
  type GlossaryCreateForm,
  type GlossaryFilterField,
  type GlossaryFilterValues,
  type GlossaryListLinks,
  type GlossaryListQuery,
  type GlossaryListRow,
  type GlossarySort,
} from "./glossary-list";
import { GlossariesEmptyState } from "./glossaries-empty-state";
import { useGlossariesTableColumns } from "./listing-glossaries/glossaries-table";
import { ConnectProviderButton } from "./connect-provider-button";
import { glossariesPageViewMessages } from "./glossaries-page-view.messages";

/** The orders of the server that belong to a column. */
const COLUMN_SORTS: Partial<Record<GlossarySort, TableSort>> = {
  name_asc: { columnId: "name", descending: false },
  name_desc: { columnId: "name", descending: true },
  updated_asc: { columnId: "updated", descending: false },
  updated_desc: { columnId: "updated", descending: true },
};
const DEFAULT_SORT: GlossarySort = "updated_desc";

function sortOfColumn(sort: TableSort | null): GlossarySort {
  if (sort?.columnId === "name") return sort.descending ? "name_desc" : "name_asc";
  if (sort?.columnId === "updated") return sort.descending ? "updated_desc" : "updated_asc";
  return DEFAULT_SORT;
}

/** The glossaries of the workspace and of a connected TMS, or what one is for while there are none. */
export function GlossariesPageView({
  links,
  nativeGlossaries,
  externalGlossaries,
  nativeTotal,
  externalTotal,
  nativeQuery,
  externalQuery,
  allowCreateGlossaries,
  hasConnectedProvider,
  useLiveProviderGlossaries,
  useLiveCrowdinGlossaries,
  connectedProviderKinds,
  isProviderProjectChosen,
  providerProjectPicker,
  renderProviderIcon,
  searchQuery,
  onSearchQueryChange,
  hasActiveFilters,
  onClearFilters,
  nativeHasMore,
  nativeIsLoadingMore,
  onNativeLoadMore,
  externalHasMore,
  externalIsLoadingMore,
  onExternalLoadMore,
  filters,
  onFilterChange,
  sort,
  onSortChange,
  unfilteredTotal,
  filterProjects,
  createDialogOpen,
  onCreateDialogOpenChange,
  createForm,
  onCreateFormChange,
  projects,
  createErrors,
  createFailure,
  isCreating,
  onSubmitCreateGlossary,
}: {
  links: GlossaryListLinks;
  nativeGlossaries: GlossaryListRow[];
  externalGlossaries: GlossaryListRow[];
  nativeTotal: number;
  externalTotal: number;
  nativeQuery: GlossaryListQuery;
  externalQuery: GlossaryListQuery;
  allowCreateGlossaries: boolean;
  hasConnectedProvider: boolean;
  useLiveProviderGlossaries: boolean;
  useLiveCrowdinGlossaries: boolean;
  connectedProviderKinds?: readonly string[];
  isProviderProjectChosen: boolean;
  /** Picks the TMS project whose glossaries are read live. */
  providerProjectPicker?: ReactNode;
  /** The logo of a TMS, or of Hyperlocalise for "native". */
  renderProviderIcon: (providerKind: string) => ReactNode;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  hasActiveFilters: boolean;
  onClearFilters: (options?: { keepSearch: boolean }) => void;
  nativeHasMore: boolean;
  nativeIsLoadingMore: boolean;
  onNativeLoadMore: () => void;
  externalHasMore: boolean;
  externalIsLoadingMore: boolean;
  onExternalLoadMore: () => void;
  filters: GlossaryFilterValues;
  onFilterChange: (field: GlossaryFilterField, value: string | null) => void;
  sort: GlossarySort;
  onSortChange: (sort: GlossarySort) => void;
  /** Glossaries the reader can open before any filter; null when that is not known. */
  unfilteredTotal: number | null;
  filterProjects: ReadonlyArray<{ id: string; name: string }>;
  createDialogOpen: boolean;
  onCreateDialogOpenChange: (open: boolean) => void;
  createForm: GlossaryCreateForm;
  onCreateFormChange: (form: GlossaryCreateForm) => void;
  projects: GlossaryCreateProject[];
  createErrors: GlossaryCreateErrors;
  createFailure?: ReactNode;
  isCreating: boolean;
  onSubmitCreateGlossary: () => void;
}) {
  const intl = useIntl();
  const columns = useGlossariesTableColumns(links);
  const table = useTableLayout("glossaries");
  const loadingRows = useLoadingRows(
    "glossaries",
    nativeQuery.isSuccess && externalQuery.isSuccess
      ? nativeGlossaries.length + externalGlossaries.length
      : null,
  );
  const liveProjectSelectionRequired =
    useLiveProviderGlossaries && !useLiveCrowdinGlossaries && !isProviderProjectChosen;
  const nativeEmptyTitle = allowCreateGlossaries
    ? intl.formatMessage(glossariesPageViewMessages.emptyTitle)
    : intl.formatMessage(glossariesPageViewMessages.nativeEmptyTitle);
  const nativeEmptyDescription = allowCreateGlossaries
    ? intl.formatMessage(glossariesPageViewMessages.emptyDescriptionCreate)
    : intl.formatMessage(glossariesPageViewMessages.nativeEmptyDescription);
  const nativeSectionTitle = intl.formatMessage(glossariesPageViewMessages.nativeSectionTitle);
  const providerGroups = groupByTmsProvider({
    items: liveProjectSelectionRequired ? [] : externalGlossaries,
    connectedKinds: connectedProviderKinds ?? [],
  });
  const liveProviderKind = useLiveProviderGlossaries ? (connectedProviderKinds?.[0] ?? null) : null;
  const providerConnectAction = !hasConnectedProvider ? (
    <ConnectProviderButton integrationsLink={links.integrations} />
  ) : undefined;
  const hasAnyResults = nativeTotal > 0 || externalTotal > 0;
  const nothingFound = {
    things: "glossaries",
    size: "compact",
    query: searchQuery,
    isFiltered: Boolean(filters.projectId || filters.locale || filters.source),
    onClearSearch: () => onSearchQueryChange(""),
    onClearFilters: () => onClearFilters({ keepSearch: true }),
  } as const;
  const groupNoResults = <NothingFound {...nothingFound} />;
  // One list from the start for people who get one, so that the rows stay in place.
  const showsOneList =
    allowCreateGlossaries && (hasAnyResults || nativeQuery.isLoading || externalQuery.isLoading);
  const queriesHaveNoResults = nativeQuery.isSuccess && externalQuery.isSuccess && !hasAnyResults;
  // Live non-Crowdin glossaries are listed per TMS project, so an empty list
  // there needs the project picker rather than the first-run explainer.
  const showFirstRunExplainer =
    allowCreateGlossaries &&
    queriesHaveNoResults &&
    !hasActiveFilters &&
    !(useLiveProviderGlossaries && !useLiveCrowdinGlossaries);
  const showNoFilterMatches = queriesHaveNoResults && hasActiveFilters;
  // A live provider keeps its table: the picker for its TMS projects is in there.
  const showTable = !showFirstRunExplainer && (!showNoFilterMatches || useLiveProviderGlossaries);
  const liveProviderControls = useLiveProviderGlossaries ? (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
      {providerProjectPicker}
    </div>
  ) : null;
  const includeNative = filters.source !== "external_tms";
  const includeExternal = filters.source !== "native" && !liveProjectSelectionRequired;
  const unifiedQuery: GlossaryListQuery = {
    isLoading:
      (includeNative && nativeQuery.isLoading) || (includeExternal && externalQuery.isLoading),
    isError: (includeNative && nativeQuery.isError) || (includeExternal && externalQuery.isError),
    isSuccess:
      (!includeNative || nativeQuery.isSuccess || nativeQuery.isError) &&
      (!includeExternal || externalQuery.isSuccess || externalQuery.isError),
    error: includeNative
      ? (nativeQuery.error ?? (includeExternal ? externalQuery.error : null))
      : externalQuery.error,
    refetch: () => {
      if (includeNative) nativeQuery.refetch?.();
      if (includeExternal) externalQuery.refetch?.();
    },
  };
  const unified = mergeGlossaryPages(
    [
      { rows: includeNative ? nativeGlossaries : [], hasMore: includeNative && nativeHasMore },
      {
        rows: includeExternal ? externalGlossaries : [],
        hasMore: includeExternal && externalHasMore,
      },
    ],
    sort,
  );
  const unifiedGroup = {
    id: "glossaries",
    title: intl.formatMessage(glossariesPageViewMessages.pageTitle),
    count:
      (filters.source === "external_tms" ? 0 : nativeTotal) +
      (filters.source === "native" || liveProjectSelectionRequired ? 0 : externalTotal),
    items: unified.rows,
    query: unifiedQuery,
    emptyTitle: liveProjectSelectionRequired
      ? intl.formatMessage(glossariesPageViewMessages.chooseTmsProjectTitle)
      : nativeEmptyTitle,
    emptyDescription: liveProjectSelectionRequired
      ? intl.formatMessage(glossariesPageViewMessages.chooseTmsProjectDescription)
      : nativeEmptyDescription,
    emptyAction: allowCreateGlossaries ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onCreateDialogOpenChange(true)}
      >
        <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
      </Button>
    ) : undefined,
    isFiltered: hasActiveFilters,
    noResults: groupNoResults,
    headerActions: liveProviderControls,
    hasMore: unified.nextList !== null,
    isLoadingMore: nativeIsLoadingMore || externalIsLoadingMore,
    onLoadMore: unified.nextList === 0 ? onNativeLoadMore : onExternalLoadMore,
  };
  return (
    <SearchMatchProvider matcher={wordsMatcher(searchQuery)}>
      <PageShell spacing="3u" data-testid="page-glossaries">
        {showFirstRunExplainer ? (
          <PageHeader title={intl.formatMessage(glossariesPageViewMessages.pageTitle)} />
        ) : (
          <GlossariesListToolbar
            title={intl.formatMessage(glossariesPageViewMessages.pageTitle)}
            search={{
              value: searchQuery,
              onChange: onSearchQueryChange,
              placeholder: intl.formatMessage(glossariesPageViewMessages.searchPlaceholder),
            }}
            actions={
              allowCreateGlossaries ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onCreateDialogOpenChange(true)}
                  width="full-on-mobile"
                >
                  <PlusIcon />
                  <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
                </Button>
              ) : null
            }
            filters={filters}
            projects={filterProjects}
            sort={sort}
            shownCount={unifiedGroup.count}
            totalCount={nativeQuery.isSuccess && externalQuery.isSuccess ? unfilteredTotal : null}
            onFilterChange={onFilterChange}
            onClearAll={() => onClearFilters()}
            onSortChange={onSortChange}
            columnsMenu={showTable ? <TableColumnsMenu columns={columns} table={table} /> : null}
          />
        )}

        {showNoFilterMatches ? <NothingFound {...nothingFound} frame="dashed" /> : null}

        {allowCreateGlossaries && hasAnyResults && liveProviderControls ? (
          <Row spacing="0" alignX="end" width="auto">
            {liveProviderControls}
          </Row>
        ) : null}

        {showFirstRunExplainer ? (
          <GlossariesEmptyState
            onCreate={() => onCreateDialogOpenChange(true)}
            secondaryAction={providerConnectAction}
          />
        ) : null}

        {showTable ? (
          <GroupedTable
            ariaLabel={intl.formatMessage(glossariesPageViewMessages.pageTitle)}
            columns={columns}
            table={table}
            serverSort={{
              columnIds: ["name", "updated"],
              sort: COLUMN_SORTS[sort] ?? null,
              onSortChange: (next) => onSortChange(sortOfColumn(next)),
            }}
            getRowId={(glossary) => glossary.id}
            groups={
              showsOneList
                ? [unifiedGroup]
                : [
                    {
                      id: "hyperlocalise",
                      title: nativeSectionTitle,
                      icon: renderProviderIcon("native"),
                      count: nativeTotal,
                      items: nativeGlossaries,
                      query: nativeQuery,
                      emptyTitle: nativeEmptyTitle,
                      isFiltered: hasActiveFilters,
                      noResults: groupNoResults,
                      emptyDescription: nativeEmptyDescription,
                      emptyAction: allowCreateGlossaries ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onCreateDialogOpenChange(true)}
                        >
                          <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
                        </Button>
                      ) : !hasConnectedProvider ? (
                        <ConnectProviderButton integrationsLink={links.integrations} />
                      ) : undefined,
                      hasMore: nativeHasMore,
                      isLoadingMore: nativeIsLoadingMore,
                      onLoadMore: onNativeLoadMore,
                    },
                    ...providerGroups.map((group, index) => ({
                      id: group.id,
                      isFiltered: hasActiveFilters && !liveProjectSelectionRequired,
                      noResults: groupNoResults,
                      title: group.title,
                      icon: renderProviderIcon(group.id),
                      count: liveProjectSelectionRequired ? 0 : group.items.length,
                      items: group.items,
                      query: liveProjectSelectionRequired
                        ? { isLoading: false, isError: false, isSuccess: true, error: null }
                        : externalQuery,
                      emptyTitle: liveProjectSelectionRequired
                        ? intl.formatMessage(glossariesPageViewMessages.chooseTmsProjectTitle)
                        : !hasConnectedProvider
                          ? intl.formatMessage(glossariesPageViewMessages.emptyTitleConnectProvider)
                          : intl.formatMessage(glossariesPageViewMessages.externalEmptyTitle, {
                              provider: group.title,
                            }),
                      emptyDescription: liveProjectSelectionRequired
                        ? intl.formatMessage(glossariesPageViewMessages.chooseTmsProjectDescription)
                        : !hasConnectedProvider
                          ? intl.formatMessage(
                              glossariesPageViewMessages.emptyDescriptionWithoutProvider,
                            )
                          : useLiveCrowdinGlossaries
                            ? intl.formatMessage(glossariesPageViewMessages.crowdinEmptyDescription)
                            : intl.formatMessage(
                                glossariesPageViewMessages.emptyDescriptionWithProvider,
                                {
                                  provider: group.title,
                                },
                              ),
                      emptyAction: liveProjectSelectionRequired ? undefined : providerConnectAction,
                      headerActions:
                        liveProviderKind && group.id === liveProviderKind
                          ? liveProviderControls
                          : undefined,
                      hasMore:
                        !liveProjectSelectionRequired &&
                        externalHasMore &&
                        index === providerGroups.length - 1,
                      isLoadingMore: externalIsLoadingMore,
                      onLoadMore: onExternalLoadMore,
                    })),
                  ].filter(
                    (group) =>
                      filters.source === null ||
                      (filters.source === "native"
                        ? group.id === "hyperlocalise"
                        : group.id !== "hyperlocalise"),
                  )
            }
            things="glossaries"
            showGroupHeaders={!showsOneList}
            loadingRows={loadingRows}
          />
        ) : null}

        <CreateGlossaryDialog
          open={createDialogOpen}
          onOpenChange={onCreateDialogOpenChange}
          form={createForm}
          onFormChange={onCreateFormChange}
          projects={projects}
          errors={createErrors}
          failure={createFailure}
          isCreating={isCreating}
          onSubmit={onSubmitCreateGlossary}
        />
      </PageShell>
    </SearchMatchProvider>
  );
}
