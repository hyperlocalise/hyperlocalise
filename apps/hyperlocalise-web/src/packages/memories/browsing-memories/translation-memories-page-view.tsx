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
import { ViewToolbarViews } from "@/components/ui/view-toolbar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { useLoadingRows } from "@/lib/primitives/last-visit/use-last-visit";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import type { FileProgress } from "@/components/ui/file-progress";
import { Button } from "@/components/ui/button";

import {
  MEMORY_IMPORT_ACCEPT,
  MEMORY_IMPORT_MAX_MEGABYTES,
} from "@/lib/memory/interchange-formats";

import { GroupedTable } from "@/components/ui/grouped-table";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { PageShell } from "@/components/ui/page-shell";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import {
  MemoryLibraryActiveFilters,
  MemoryLibraryFilterMenu,
  type MemoryLibraryFilterOptions,
} from "./filtering-memories/memory-library-filters";
import { memoryLibraryFiltersMessages } from "./filtering-memories/memory-library-filters.messages";
import {
  providerLabel,
  withMemoryImportFile,
  type MemoryCreateErrors,
  type MemoryCreateForm,
  type MemoryLibraryFilters as Filters,
  type MemoryListLinks,
  type MemoryListQuery,
  type MemoryListRow,
  type MemorySourceCounts,
} from "./memory-list";
import {
  MemoryLibraryTotals,
  type MemoryLibraryTotalsState,
} from "./totalling-memories/memory-library-totals";
import { TranslationMemoriesEmptyState } from "./translation-memories-empty-state";
import {
  TranslationMemoriesEmptyAction,
  useTranslationMemoriesTableColumns,
} from "./listing-memories/translation-memories-table";
import { MemoryRowMenuItems } from "./listing-memories/memory-row-actions";
import { memoryRowActionsMessages } from "./listing-memories/memory-row-actions.messages";
import { translationMemoriesPageViewMessages } from "./translation-memories-page-view.messages";

/** The memories of the workspace and of a connected TMS, or what one is for while there are none. */
export function TranslationMemoriesPageView({
  links,
  renderProviderIcon,
  memories,
  query,
  hasMore,
  isLoadingMore,
  onLoadMore,
  sourceCounts,
  totals,
  filters,
  onFiltersChange,
  onClearFilters,
  hasOtherFilters,
  projects,
  tmsProjects,
  providerKinds,
  allowCreateMemories,
  hasConnectedProvider,
  liveProviderKind,
  needsTmsProject,
  importDialogOpen,
  onImportDialogOpenChange,
  createForm,
  onCreateFormChange,
  createErrors,
  createFailure,
  isCreating,
  importProgress,
  onSubmitCreateMemory,
  onCreateMemory,
  onImportMemory,
  onRenameMemory,
  onDeleteMemory,
  markAt,
  isDeleted,
}: {
  links: MemoryListLinks;
  /** The logo of a TMS. */
  renderProviderIcon: (providerKind: string) => ReactNode;
  /** The memories that match the filters, of every source. */
  memories: MemoryListRow[];
  query: MemoryListQuery;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  /** How many memories match in each source. A source is left out while that is not known. */
  sourceCounts: Partial<MemorySourceCounts>;
  totals: MemoryLibraryTotalsState;
  filters: Filters;
  onFiltersChange: (changes: Partial<Filters>) => void;
  onClearFilters: (options?: { keepSearch: boolean }) => void;
  /** Whether anything other than the search narrows the list. */
  hasOtherFilters: boolean;
  projects: MemoryLibraryFilterOptions["projects"];
  tmsProjects: MemoryLibraryFilterOptions["tmsProjects"];
  providerKinds: MemoryLibraryFilterOptions["providerKinds"];
  allowCreateMemories: boolean;
  hasConnectedProvider: boolean;
  /** The TMS whose memories are read live, or null when none is. */
  liveProviderKind: string | null;
  /** That TMS lists memories by project only, and none is chosen. */
  needsTmsProject: boolean;
  importDialogOpen: boolean;
  onImportDialogOpenChange: (open: boolean) => void;
  createForm: MemoryCreateForm;
  onCreateFormChange: (form: MemoryCreateForm) => void;
  createErrors: MemoryCreateErrors;
  /** Why the memory could not be made, as the notice of `useFailureNotice`. */
  createFailure?: ReactNode;
  isCreating: boolean;
  /** How far the file of the new memory is. */
  importProgress?: FileProgress;
  onSubmitCreateMemory: () => void;
  onCreateMemory: () => void;
  onImportMemory: () => void;
  onRenameMemory: (memory: MemoryListRow) => void;
  onDeleteMemory: (memory: MemoryListRow) => void;
  /** What just happened to a memory, beside its name. */
  markAt?: (memoryId: string) => ReactNode;
  /** The row of a memory that was just deleted stays for a moment, without links or actions. */
  isDeleted?: (memoryId: string) => boolean;
}) {
  const hasActiveFilters = hasOtherFilters || filters.searchQuery.trim() !== "";
  const intl = useIntl();
  const loadingRows = useLoadingRows(
    "translation-memories",
    query.isSuccess ? memories.length : null,
  );
  const columns = useTranslationMemoriesTableColumns(links, {
    markAt,
    isDeleted,
  });
  const table = useTableLayout("translation-memories");
  const filterOptions: MemoryLibraryFilterOptions = {
    filters,
    onChange: onFiltersChange,
    projects,
    tmsProjects,
    providerKinds,
    renderProviderIcon,
  };
  const { native, external_tms: external } = sourceCounts;
  const allCount = native === undefined || external === undefined ? undefined : native + external;
  const matchCount =
    filters.sourceFilter === "native"
      ? native
      : filters.sourceFilter === "external_tms"
        ? external
        : allCount;
  const viewLabel = (
    message: (typeof translationMemoriesPageViewMessages)["sourceAll"],
    count: number | undefined,
  ) =>
    count === undefined
      ? intl.formatMessage(message)
      : `${intl.formatMessage(message)} ${intl.formatNumber(count)}`;

  const isEmpty = query.isSuccess && memories.length === 0 && !hasMore;
  const showNoFilterMatches = isEmpty && hasActiveFilters && !needsTmsProject;
  const showFirstRunExplainer =
    isEmpty && !hasActiveFilters && allowCreateMemories && !liveProviderKind;
  const connectAction = !hasConnectedProvider ? (
    <TranslationMemoriesEmptyAction integrationsLink={links.integrations} />
  ) : undefined;
  const emptyDescription = liveProviderKind
    ? intl.formatMessage(translationMemoriesPageViewMessages.emptyDescriptionWithProvider, {
        provider: providerLabel(liveProviderKind),
      })
    : intl.formatMessage(
        hasConnectedProvider
          ? translationMemoriesPageViewMessages.nativeEmptyDescription
          : translationMemoriesPageViewMessages.emptyDescriptionWithoutProvider,
      );
  return (
    <SearchMatchProvider matcher={wordsMatcher(filters.searchQuery)}>
      <PageShell spacing="3u" data-testid="page-translation-memories">
        {showFirstRunExplainer ? null : (
          <MemoryLibraryTotals
            totals={totals}
            liveProviderName={liveProviderKind ? providerLabel(liveProviderKind) : null}
          />
        )}

        <ListToolbar
          title={intl.formatMessage(translationMemoriesPageViewMessages.pageTitle)}
          views={
            <ViewToolbarViews
              views={[
                {
                  id: "all",
                  kind: "system",
                  label: viewLabel(translationMemoriesPageViewMessages.sourceAll, allCount),
                },
                {
                  id: "native",
                  kind: "system",
                  label: viewLabel(translationMemoriesPageViewMessages.sourceNative, native),
                },
                {
                  id: "external_tms",
                  kind: "system",
                  label: viewLabel(translationMemoriesPageViewMessages.sourceExternalTms, external),
                },
              ]}
              selectedViewId={filters.sourceFilter}
              onSelectView={(sourceFilter) => onFiltersChange({ sourceFilter })}
            />
          }
          search={{
            value: filters.searchQuery,
            onChange: (searchQuery) => onFiltersChange({ searchQuery }),
            placeholder: intl.formatMessage(translationMemoriesPageViewMessages.searchPlaceholder),
          }}
          controls={
            <>
              <MemoryLibraryFilterMenu {...filterOptions} />
              {showNoFilterMatches || showFirstRunExplainer ? null : (
                <TableColumnsMenu columns={columns} table={table} />
              )}
            </>
          }
          actions={
            allowCreateMemories && !showFirstRunExplainer ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={onImportMemory}>
                  <UploadSimpleIcon />
                  <FormattedMessage {...translationMemoriesPageViewMessages.importMemory} />
                </Button>
                <Button type="button" size="sm" onClick={onCreateMemory}>
                  <PlusIcon />
                  <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
                </Button>
              </>
            ) : null
          }
        >
          <MemoryLibraryActiveFilters
            {...filterOptions}
            trailing={
              query.isSuccess && matchCount !== undefined
                ? intl.formatMessage(memoryLibraryFiltersMessages.matchCount, { count: matchCount })
                : undefined
            }
          />
        </ListToolbar>

        {needsTmsProject && liveProviderKind ? (
          <Alert intent="info" announce="static">
            <AlertTitle>
              <FormattedMessage {...translationMemoriesPageViewMessages.chooseTmsProjectTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage
                {...translationMemoriesPageViewMessages.chooseTmsProjectDescription}
                values={{ provider: providerLabel(liveProviderKind) }}
              />
            </AlertDescription>
          </Alert>
        ) : null}

        {showNoFilterMatches ? (
          <NothingFound
            things="memories"
            size="compact"
            frame="dashed"
            query={filters.searchQuery}
            isFiltered={hasOtherFilters}
            onClearSearch={() => onFiltersChange({ searchQuery: "" })}
            onClearFilters={() => onClearFilters({ keepSearch: true })}
          />
        ) : null}

        {showFirstRunExplainer ? (
          <TranslationMemoriesEmptyState
            onCreate={onCreateMemory}
            onImport={onImportMemory}
            connectAction={connectAction}
          />
        ) : null}

        {showNoFilterMatches || showFirstRunExplainer ? null : (
          <GroupedTable
            ariaLabel={intl.formatMessage(translationMemoriesPageViewMessages.pageTitle)}
            columns={columns}
            table={table}
            getRowId={(memory) => memory.id}
            rowMenu={(memory) =>
              isDeleted?.(memory.id)
                ? null
                : {
                    label: intl.formatMessage(memoryRowActionsMessages.trigger, {
                      memoryName: memory.name,
                    }),
                    items: (
                      <MemoryRowMenuItems
                        links={links}
                        memory={memory}
                        onRename={onRenameMemory}
                        onDelete={onDeleteMemory}
                      />
                    ),
                  }
            }
            things="memories"
            showGroupHeaders={false}
            loadingRows={loadingRows}
            groups={[
              {
                id: "memories",
                title: intl.formatMessage(translationMemoriesPageViewMessages.pageTitle),
                count: matchCount ?? memories.length,
                items: memories,
                query,
                emptyTitle: intl.formatMessage(translationMemoriesPageViewMessages.emptyTitle),
                emptyDescription,
                emptyAction: connectAction,
                hasMore,
                isLoadingMore,
                onLoadMore,
              },
            ]}
          />
        )}

        <FormDialog
          open={importDialogOpen}
          onOpenChange={onImportDialogOpenChange}
          title={<FormattedMessage {...translationMemoriesPageViewMessages.importDialogTitle} />}
          description={
            <FormattedMessage {...translationMemoriesPageViewMessages.importDialogDescription} />
          }
          failure={createFailure}
          note={<FormattedMessage {...translationMemoriesPageViewMessages.importNote} />}
          submitLabel={<FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />}
          submitIcon={<PlusIcon data-icon="inline-start" />}
          pending={isCreating}
          onSubmit={onSubmitCreateMemory}
        >
          <FormDialogName
            label={intl.formatMessage(translationMemoriesPageViewMessages.nameLabel)}
            placeholder={intl.formatMessage(translationMemoriesPageViewMessages.namePlaceholder)}
            value={createForm.name}
            error={createErrors.name}
            disabled={isCreating}
            onValueChange={(name) => onCreateFormChange({ ...createForm, name })}
          />
          <FormDialogText
            label={intl.formatMessage(translationMemoriesPageViewMessages.descriptionLabel)}
            placeholder={intl.formatMessage(
              translationMemoriesPageViewMessages.descriptionPlaceholder,
            )}
            value={createForm.description}
            disabled={isCreating}
            onValueChange={(description) => onCreateFormChange({ ...createForm, description })}
          />
          {createForm.importFile ? (
            <FileRow
              file={createForm.importFile}
              progress={importProgress ?? { state: "picked" }}
              problem={createErrors.importFile}
              disabled={isCreating}
              onRemove={() => onCreateFormChange(withMemoryImportFile(createForm, null))}
            />
          ) : (
            <FileDropArea
              accept={MEMORY_IMPORT_ACCEPT}
              // Otherwise Create would make an empty memory, without the file that was refused.
              includeRefused
              disabled={isCreating}
              hint={
                <FormattedMessage
                  {...translationMemoriesPageViewMessages.importFileHint}
                  values={{ maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES }}
                />
              }
              error={createErrors.importFile}
              onFiles={([file]) =>
                onCreateFormChange(withMemoryImportFile(createForm, file ?? null))
              }
            />
          )}
        </FormDialog>
      </PageShell>
    </SearchMatchProvider>
  );
}
