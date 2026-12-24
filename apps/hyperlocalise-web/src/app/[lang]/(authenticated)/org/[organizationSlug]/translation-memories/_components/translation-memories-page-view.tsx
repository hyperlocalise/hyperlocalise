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
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription } from "@/components/ui/empty";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { WorkspaceListHeader } from "@/components/workspace-list-header";
import { Textarea } from "@/components/ui/textarea";

import {
  MEMORY_IMPORT_ACCEPT,
  MEMORY_IMPORT_MAX_MEGABYTES,
} from "@/lib/memory/interchange-formats";

import { GroupedTable } from "@/components/ui/grouped-table";
import type { MemorySourceTotals } from "@/lib/go-svc/go-svc-client.types";
import { PageShell } from "@/components/ui/page-shell";
import {
  withMemoryImportFile,
  type MemoryCreateForm,
  type MemoryLibraryFilters as Filters,
} from "../store/translation-memories-page-store";
import {
  MemoryLibraryActiveFilters,
  MemoryLibraryFilterMenu,
  type MemoryLibraryFilterOptions,
} from "./memory-library-filters";
import { memoryLibraryFiltersMessages } from "./memory-library-filters.messages";
import { MemoryLibraryTotals, type MemoryLibraryTotalsState } from "./memory-library-totals";
import { providerLabel, type MemoryListRow } from "./memory-list";
import { TranslationMemoriesEmptyState } from "./translation-memories-empty-state";
import {
  TranslationMemoriesEmptyAction,
  useTranslationMemoriesTableColumns,
  type TranslationMemoriesTableQuery,
} from "./translation-memories-table";
import { translationMemoriesPageViewMessages } from "./translation-memories-page-view.messages";

export function TranslationMemoriesPageView({
  organizationSlug,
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
  hasActiveFilters,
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
  isCreating,
  onSubmitCreateMemory,
  onCreateMemory,
  onImportMemory,
  onRenameMemory,
  onDeleteMemory,
}: {
  organizationSlug: string;
  /** The memories that match the filters, of every source. */
  memories: MemoryListRow[];
  query: TranslationMemoriesTableQuery;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  /** How many memories match in each source. A source is left out while that is not known. */
  sourceCounts: Partial<MemorySourceTotals>;
  totals: MemoryLibraryTotalsState;
  filters: Filters;
  onFiltersChange: (changes: Partial<Filters>) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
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
  createErrors: { name?: string; importFile?: string };
  isCreating: boolean;
  onSubmitCreateMemory: () => void;
  onCreateMemory: () => void;
  onImportMemory: () => void;
  onRenameMemory: (memory: MemoryListRow) => void;
  onDeleteMemory: (memory: MemoryListRow) => void;
}) {
  const intl = useIntl();
  const columns = useTranslationMemoriesTableColumns(organizationSlug, {
    onRename: onRenameMemory,
    onDelete: onDeleteMemory,
  });
  const filterOptions: MemoryLibraryFilterOptions = {
    filters,
    onChange: onFiltersChange,
    projects,
    tmsProjects,
    providerKinds,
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
      : `${intl.formatMessage(message)} (${intl.formatNumber(count)})`;

  const isEmpty = query.isSuccess && memories.length === 0 && !hasMore;
  const showNoFilterMatches = isEmpty && hasActiveFilters && !needsTmsProject;
  const showFirstRunExplainer =
    isEmpty && !hasActiveFilters && allowCreateMemories && !liveProviderKind;
  const connectAction = !hasConnectedProvider ? (
    <TranslationMemoriesEmptyAction organizationSlug={organizationSlug} />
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
    <PageShell spacing="3u" data-testid="page-translation-memories">
      <WorkspaceListHeader
        title={intl.formatMessage(translationMemoriesPageViewMessages.pageTitle)}
        searchAlwaysOpen
        actions={
          allowCreateMemories ? (
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onImportMemory}
                width="full-on-mobile"
              >
                <UploadSimpleIcon />
                <FormattedMessage {...translationMemoriesPageViewMessages.importMemory} />
              </Button>
              <Button type="button" size="sm" onClick={onCreateMemory} width="full-on-mobile">
                <PlusIcon />
                <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
              </Button>
            </div>
          ) : null
        }
        views={[
          {
            value: "all",
            label: viewLabel(translationMemoriesPageViewMessages.sourceAll, allCount),
          },
          {
            value: "native",
            label: viewLabel(translationMemoriesPageViewMessages.sourceNative, native),
          },
          {
            value: "external_tms",
            label: viewLabel(translationMemoriesPageViewMessages.sourceExternalTms, external),
          },
        ]}
        selectedView={filters.sourceFilter}
        onViewChange={(sourceFilter) => onFiltersChange({ sourceFilter })}
        search={{
          value: filters.searchQuery,
          onChange: (searchQuery) => onFiltersChange({ searchQuery }),
          placeholder: intl.formatMessage(translationMemoriesPageViewMessages.searchPlaceholder),
        }}
        statusLabel={
          hasActiveFilters && query.isSuccess && matchCount !== undefined
            ? intl.formatMessage(memoryLibraryFiltersMessages.matchCount, { count: matchCount })
            : undefined
        }
        filters={<MemoryLibraryFilterMenu {...filterOptions} />}
      />
      <MemoryLibraryActiveFilters {...filterOptions} />

      {showFirstRunExplainer ? null : (
        <MemoryLibraryTotals
          totals={totals}
          liveProviderName={liveProviderKind ? providerLabel(liveProviderKind) : null}
        />
      )}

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
        <Empty size="compact" frame="dashed">
          <EmptyDescription>
            <FormattedMessage {...translationMemoriesPageViewMessages.noFilterMatches} />
          </EmptyDescription>
          <EmptyContent>
            <Button type="button" size="sm" variant="outline" onClick={onClearFilters}>
              <FormattedMessage {...translationMemoriesPageViewMessages.clearFilters} />
            </Button>
          </EmptyContent>
        </Empty>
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
          getRowId={(memory) => memory.id}
          showGroupHeaders={false}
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

      <Dialog open={importDialogOpen} onOpenChange={onImportDialogOpenChange}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...translationMemoriesPageViewMessages.importDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...translationMemoriesPageViewMessages.importDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <Box display="grid" spacing="2u">
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...translationMemoriesPageViewMessages.nameLabel} />
              </FieldLabel>
              <Input
                value={createForm.name}
                onChange={(event) =>
                  onCreateFormChange({ ...createForm, name: event.target.value })
                }
                disabled={isCreating}
                placeholder={intl.formatMessage(
                  translationMemoriesPageViewMessages.namePlaceholder,
                )}
              />
              <FieldError
                errors={createErrors.name ? [{ message: createErrors.name }] : undefined}
              />
            </Field>
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...translationMemoriesPageViewMessages.descriptionLabel} />
              </FieldLabel>
              <Textarea
                value={createForm.description}
                onChange={(event) =>
                  onCreateFormChange({ ...createForm, description: event.target.value })
                }
                disabled={isCreating}
                placeholder={intl.formatMessage(
                  translationMemoriesPageViewMessages.descriptionPlaceholder,
                )}
              />
            </Field>
            <Field density="compact">
              <FieldLabel htmlFor="create-translation-memory-file">
                <FormattedMessage {...translationMemoriesPageViewMessages.importFileLabel} />
              </FieldLabel>
              {createForm.importFile ? (
                <FileRow
                  file={createForm.importFile}
                  disabled={isCreating}
                  onRemove={() => onCreateFormChange(withMemoryImportFile(createForm, null))}
                />
              ) : (
                <FileDropArea
                  id="create-translation-memory-file"
                  accept={MEMORY_IMPORT_ACCEPT}
                  // Otherwise Create would make an empty memory, without the file that was refused.
                  includeRefused
                  size="compact"
                  disabled={isCreating}
                  hint={
                    <FormattedMessage
                      {...translationMemoriesPageViewMessages.importFileHint}
                      values={{ maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES }}
                    />
                  }
                  onFiles={([file]) =>
                    onCreateFormChange(withMemoryImportFile(createForm, file ?? null))
                  }
                />
              )}
              <FieldError
                errors={
                  createErrors.importFile ? [{ message: createErrors.importFile }] : undefined
                }
              />
            </Field>
          </Box>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onImportDialogOpenChange(false)}
              disabled={isCreating}
            >
              <FormattedMessage {...translationMemoriesPageViewMessages.cancel} />
            </Button>
            <Button onClick={onSubmitCreateMemory} pending={isCreating}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
