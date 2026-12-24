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
import { Row } from "@/components/ui/layout/row";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { WorkspaceListHeader } from "@/components/workspace-list-header";
import { Textarea } from "@/components/ui/textarea";

import {
  MEMORY_IMPORT_ACCEPT,
  MEMORY_IMPORT_MAX_MEGABYTES,
} from "@/lib/memory/interchange-formats";

import { TmsLiveProjectPicker } from "../../_components/tms-live-project-picker";
import { groupByTmsProvider } from "../../_components/tms-resource-groups";
import { GroupedTable } from "@/components/ui/grouped-table";
import { TmsProviderGroupIcon } from "@/lib/providers/shared/tms-provider-group-icon";
import { FilterField, FilterSelectTrigger } from "@/components/ui/filter-field";
import { PageShell } from "@/components/ui/page-shell";
import {
  withMemoryImportFile,
  type MemoryCreateForm,
} from "../store/translation-memories-page-store";
import type { MemoryListRow } from "./memory-list";
import { providerLabel } from "./memory-list";
import { TranslationMemoriesEmptyState } from "./translation-memories-empty-state";
import {
  TranslationMemoriesEmptyAction,
  useTranslationMemoriesTableColumns,
  type TranslationMemoriesTableQuery,
} from "./translation-memories-table";
import { translationMemoriesPageViewMessages } from "./translation-memories-page-view.messages";

export const MEMORIES_PAGE_SIZE = 100;

export type { MemoryCreateForm } from "../store/translation-memories-page-store";

export function TranslationMemoriesPageView({
  organizationSlug,
  nativeMemories,
  externalMemories,
  nativeTotal,
  externalTotal: _externalTotal,
  nativeQuery,
  externalQuery,
  allowCreateMemories,
  hasConnectedProvider,
  useLiveProviderMemories,
  connectedProviderKinds,
  selectedExternalProjectId,
  onSelectedExternalProjectIdChange,
  searchQuery,
  onSearchQueryChange,
  sourceFilter,
  onSourceFilterChange,
  projectFilter,
  onProjectFilterChange,
  projects,
  providerFilter,
  onProviderFilterChange,
  syncFilter,
  onSyncFilterChange,
  providerKinds,
  hasExternalMemories,
  hasMemories,
  showNoFilterMatches,
  hasActiveFilters,
  onClearFilters,
  nativeHasMore,
  nativeIsLoadingMore,
  onNativeLoadMore,
  externalHasMore,
  externalIsLoadingMore,
  onExternalLoadMore,
  createDialogOpen,
  onCreateDialogOpenChange,
  createForm,
  onCreateFormChange,
  createErrors,
  isCreating,
  onSubmitCreateMemory,
  onImportMemory,
  onRenameMemory,
  onDeleteMemory,
}: {
  organizationSlug: string;
  nativeMemories: MemoryListRow[];
  externalMemories: MemoryListRow[];
  nativeTotal: number;
  externalTotal: number;
  nativeQuery: TranslationMemoriesTableQuery;
  externalQuery: TranslationMemoriesTableQuery;
  allowCreateMemories: boolean;
  hasConnectedProvider: boolean;
  useLiveProviderMemories: boolean;
  connectedProviderKinds?: readonly string[];
  selectedExternalProjectId: string;
  onSelectedExternalProjectIdChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  sourceFilter: string;
  onSourceFilterChange: (value: string) => void;
  projectFilter: string;
  onProjectFilterChange: (value: string) => void;
  projects: readonly { id: string; name: string }[];
  providerFilter: string;
  onProviderFilterChange: (value: string) => void;
  syncFilter: string;
  onSyncFilterChange: (value: string) => void;
  providerKinds: string[];
  hasExternalMemories: boolean;
  hasMemories: boolean;
  showNoFilterMatches: boolean;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  nativeHasMore: boolean;
  nativeIsLoadingMore: boolean;
  onNativeLoadMore: () => void;
  externalHasMore: boolean;
  externalIsLoadingMore: boolean;
  onExternalLoadMore: () => void;
  createDialogOpen: boolean;
  onCreateDialogOpenChange: (open: boolean) => void;
  createForm: MemoryCreateForm;
  onCreateFormChange: (form: MemoryCreateForm) => void;
  createErrors: { name?: string; importFile?: string };
  isCreating: boolean;
  onSubmitCreateMemory: () => void;
  onImportMemory: () => void;
  onRenameMemory: (memory: MemoryListRow) => void;
  onDeleteMemory: (memory: MemoryListRow) => void;
}) {
  const intl = useIntl();
  const columns = useTranslationMemoriesTableColumns(organizationSlug, {
    onRename: onRenameMemory,
    onDelete: onDeleteMemory,
  });
  const liveProjectSelectionRequired = useLiveProviderMemories && !selectedExternalProjectId;
  const showNativeSection = sourceFilter === "all" || sourceFilter === "native";
  const showExternalSection = sourceFilter === "all" || sourceFilter === "external_tms";
  const nativeSectionTitle = intl.formatMessage(
    translationMemoriesPageViewMessages.nativeSectionTitle,
  );
  const sourceFilterLabels = {
    all: `${intl.formatMessage(translationMemoriesPageViewMessages.sourceAll)} (${intl.formatNumber(nativeTotal + _externalTotal)})`,
    native: `${intl.formatMessage(translationMemoriesPageViewMessages.sourceNative)} (${intl.formatNumber(nativeTotal)})`,
    external_tms: `${intl.formatMessage(translationMemoriesPageViewMessages.sourceExternalTms)} (${intl.formatNumber(_externalTotal)})`,
  } as const;
  const syncFilterLabels = {
    all: intl.formatMessage(translationMemoriesPageViewMessages.syncAll),
    synced: intl.formatMessage(translationMemoriesPageViewMessages.syncSynced),
    stale: intl.formatMessage(translationMemoriesPageViewMessages.syncStale),
    syncing: intl.formatMessage(translationMemoriesPageViewMessages.syncSyncing),
    error: intl.formatMessage(translationMemoriesPageViewMessages.syncError),
  } as const;
  const allProvidersLabel = intl.formatMessage(translationMemoriesPageViewMessages.providerAll);
  const allProjectsLabel = intl.formatMessage(translationMemoriesPageViewMessages.projectAll);
  const selectedProjectName =
    projectFilter === "all"
      ? allProjectsLabel
      : (projects.find((project) => project.id === projectFilter)?.name ?? allProjectsLabel);
  const filtersReady =
    (!showNativeSection || nativeQuery.isSuccess) &&
    (!showExternalSection || externalQuery.isSuccess);
  const providerGroups = groupByTmsProvider({
    items: liveProjectSelectionRequired ? [] : externalMemories,
    connectedKinds: connectedProviderKinds ?? [],
  });
  const liveProviderKind = useLiveProviderMemories ? (connectedProviderKinds?.[0] ?? null) : null;
  const groupNoResults = {
    title: intl.formatMessage(translationMemoriesPageViewMessages.groupNoFilterMatches),
  };
  const nativeEmptyTitle = allowCreateMemories
    ? intl.formatMessage(translationMemoriesPageViewMessages.emptyTitle)
    : intl.formatMessage(translationMemoriesPageViewMessages.nativeEmptyTitle);
  const nativeEmptyDescription = allowCreateMemories
    ? intl.formatMessage(translationMemoriesPageViewMessages.emptyDescriptionCreate)
    : intl.formatMessage(translationMemoriesPageViewMessages.nativeEmptyDescription);
  const providerConnectAction = !hasConnectedProvider ? (
    <TranslationMemoriesEmptyAction organizationSlug={organizationSlug} />
  ) : undefined;
  // A live provider lists its memories per TMS project, and the picker for it is in the table.
  const showFirstRunExplainer =
    allowCreateMemories &&
    filtersReady &&
    !hasMemories &&
    !hasActiveFilters &&
    !useLiveProviderMemories;
  const showTable = !showFirstRunExplainer && (!showNoFilterMatches || useLiveProviderMemories);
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
              <Button
                type="button"
                size="sm"
                onClick={() => onCreateDialogOpenChange(true)}
                width="full-on-mobile"
              >
                <PlusIcon />
                <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
              </Button>
            </div>
          ) : null
        }
        views={[
          { value: "all", label: sourceFilterLabels.all },
          { value: "native", label: sourceFilterLabels.native },
          { value: "external_tms", label: sourceFilterLabels.external_tms },
        ]}
        selectedView={sourceFilter}
        onViewChange={(value) => {
          onSourceFilterChange(value);
          if (value === "native") {
            onProviderFilterChange("all");
            onSyncFilterChange("all");
          }
        }}
        search={{
          value: searchQuery,
          onChange: onSearchQueryChange,
          placeholder: intl.formatMessage(translationMemoriesPageViewMessages.searchPlaceholder),
        }}
        activeFilterCount={
          Number(projectFilter !== "all") +
          Number(providerFilter !== "all") +
          Number(syncFilter !== "all")
        }
        filters={
          hasActiveFilters || (filtersReady && (hasMemories || projects.length > 0)) ? (
            <Box display="grid" spacing="1.5u">
              {!useLiveProviderMemories && projects.length > 0 ? (
                <FilterField
                  label={intl.formatMessage(translationMemoriesPageViewMessages.projectLabel)}
                  width="sm"
                >
                  <Select
                    value={projectFilter}
                    onValueChange={(value) => onProjectFilterChange(value ?? "all")}
                  >
                    <FilterSelectTrigger>
                      <SelectValue>{selectedProjectName}</SelectValue>
                    </FilterSelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" label={allProjectsLabel}>
                        {allProjectsLabel}
                      </SelectItem>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={project.id} label={project.name}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FilterField>
              ) : null}
              {hasExternalMemories && sourceFilter !== "native" ? (
                <FilterField
                  label={intl.formatMessage(translationMemoriesPageViewMessages.providerLabel)}
                  width="sm"
                >
                  <Select
                    value={providerFilter}
                    onValueChange={(value) => onProviderFilterChange(value ?? "all")}
                  >
                    <FilterSelectTrigger>
                      <SelectValue>
                        {providerFilter === "all"
                          ? allProvidersLabel
                          : providerLabel(providerFilter)}
                      </SelectValue>
                    </FilterSelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" label={allProvidersLabel}>
                        {allProvidersLabel}
                      </SelectItem>
                      {providerKinds.map((kind) => (
                        <SelectItem key={kind} value={kind} label={providerLabel(kind)}>
                          {providerLabel(kind)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FilterField>
              ) : null}
              {hasExternalMemories && sourceFilter !== "native" && !useLiveProviderMemories ? (
                <FilterField
                  label={intl.formatMessage(translationMemoriesPageViewMessages.syncLabel)}
                  width="sm"
                >
                  <Select
                    value={syncFilter}
                    onValueChange={(value) => onSyncFilterChange(value ?? "all")}
                  >
                    <FilterSelectTrigger>
                      <SelectValue>
                        {syncFilterLabels[syncFilter as keyof typeof syncFilterLabels] ??
                          syncFilter}
                      </SelectValue>
                    </FilterSelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" label={syncFilterLabels.all}>
                        {syncFilterLabels.all}
                      </SelectItem>
                      <SelectItem value="synced" label={syncFilterLabels.synced}>
                        {syncFilterLabels.synced}
                      </SelectItem>
                      <SelectItem value="stale" label={syncFilterLabels.stale}>
                        {syncFilterLabels.stale}
                      </SelectItem>
                      <SelectItem value="syncing" label={syncFilterLabels.syncing}>
                        {syncFilterLabels.syncing}
                      </SelectItem>
                      <SelectItem value="error" label={syncFilterLabels.error}>
                        {syncFilterLabels.error}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </FilterField>
              ) : null}
              {hasActiveFilters ? (
                <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
                  <FormattedMessage {...translationMemoriesPageViewMessages.clearFilters} />
                </Button>
              ) : null}
            </Box>
          ) : undefined
        }
      />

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
          onCreate={() => onCreateDialogOpenChange(true)}
          onImport={onImportMemory}
          connectAction={providerConnectAction}
        />
      ) : null}

      {showTable ? (
        <GroupedTable
          ariaLabel={intl.formatMessage(translationMemoriesPageViewMessages.pageTitle)}
          columns={columns}
          getRowId={(memory) => memory.id}
          groups={[
            ...(showNativeSection
              ? [
                  {
                    id: "hyperlocalise",
                    title: nativeSectionTitle,
                    icon: <TmsProviderGroupIcon providerKind="native" />,
                    count: nativeTotal,
                    items: nativeMemories,
                    query: nativeQuery,
                    emptyTitle: nativeEmptyTitle,
                    isFiltered: hasActiveFilters,
                    noResults: groupNoResults,
                    emptyDescription: nativeEmptyDescription,
                    emptyAction: allowCreateMemories ? (
                      <Row
                        spacing="1u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onCreateDialogOpenChange(true)}
                        >
                          <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={onImportMemory}>
                          <FormattedMessage {...translationMemoriesPageViewMessages.importMemory} />
                        </Button>
                      </Row>
                    ) : !hasConnectedProvider ? (
                      <TranslationMemoriesEmptyAction organizationSlug={organizationSlug} />
                    ) : undefined,
                    hasMore: nativeHasMore,
                    isLoadingMore: nativeIsLoadingMore,
                    onLoadMore: onNativeLoadMore,
                  },
                ]
              : []),
            ...(showExternalSection
              ? providerGroups.map((group, index) => ({
                  id: group.id,
                  title: group.title,
                  icon: <TmsProviderGroupIcon providerKind={group.id} />,
                  isFiltered: hasActiveFilters && !liveProjectSelectionRequired,
                  noResults: groupNoResults,
                  count: liveProjectSelectionRequired ? 0 : group.items.length,
                  items: group.items,
                  query: liveProjectSelectionRequired
                    ? { isLoading: false, isError: false, isSuccess: true, error: null }
                    : externalQuery,
                  emptyTitle: liveProjectSelectionRequired
                    ? intl.formatMessage(translationMemoriesPageViewMessages.chooseTmsProjectTitle)
                    : !hasConnectedProvider
                      ? intl.formatMessage(
                          translationMemoriesPageViewMessages.emptyTitleConnectProvider,
                        )
                      : intl.formatMessage(translationMemoriesPageViewMessages.externalEmptyTitle, {
                          provider: group.title,
                        }),
                  emptyDescription: liveProjectSelectionRequired
                    ? intl.formatMessage(
                        translationMemoriesPageViewMessages.chooseTmsProjectDescription,
                      )
                    : !hasConnectedProvider
                      ? intl.formatMessage(
                          translationMemoriesPageViewMessages.emptyDescriptionWithoutProvider,
                        )
                      : intl.formatMessage(
                          translationMemoriesPageViewMessages.emptyDescriptionWithProvider,
                          {
                            provider: group.title,
                          },
                        ),
                  emptyAction: liveProjectSelectionRequired ? undefined : providerConnectAction,
                  headerActions:
                    liveProviderKind && group.id === liveProviderKind ? (
                      <TmsLiveProjectPicker
                        organizationSlug={organizationSlug}
                        value={selectedExternalProjectId}
                        onValueChange={onSelectedExternalProjectIdChange}
                      />
                    ) : undefined,
                  hasMore:
                    !liveProjectSelectionRequired &&
                    externalHasMore &&
                    index === providerGroups.length - 1,
                  isLoadingMore: externalIsLoadingMore,
                  onLoadMore: onExternalLoadMore,
                }))
              : []),
          ]}
        />
      ) : null}

      <Dialog open={createDialogOpen} onOpenChange={onCreateDialogOpenChange}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...translationMemoriesPageViewMessages.createDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...translationMemoriesPageViewMessages.createDialogDescription} />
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
              onClick={() => onCreateDialogOpenChange(false)}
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
