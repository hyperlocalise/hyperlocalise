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
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MagnifyingGlassIcon, PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";

import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { TypographyP } from "@/components/ui/typography";

import {
  memoryImportFormatFromFilename,
  suggestedMemoryNameFromFilename,
} from "@/lib/memory/decode-import-file";

import { TmsLiveProjectPicker } from "../../_components/tms-live-project-picker";
import { groupByTmsProvider } from "../../_components/tms-resource-groups";
import { WorkspaceGroupedTable } from "../../_components/workspace-grouped-table";
import {
  WorkspaceFilterField,
  workspaceFilterTriggerClassName,
  WorkspacePageShell,
} from "../../_components/workspace-resource-shared";
import type { MemoryCreateForm } from "../store/translation-memories-page-store";
import type { MemoryListRow } from "./memory-list";
import { providerLabel } from "./memory-list";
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
  externalTotal,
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
}) {
  const intl = useIntl();
  const [importMode, setImportMode] = useState(false);
  const openImport = () => {
    setImportMode(true);
    onImportMemory();
  };
  const openCreate = () => {
    setImportMode(false);
    onCreateDialogOpenChange(true);
  };
  const columns = useTranslationMemoriesTableColumns(organizationSlug);
  const liveProjectSelectionRequired = useLiveProviderMemories && !selectedExternalProjectId;
  const showNativeSection = sourceFilter === "all" || sourceFilter === "native";
  const showExternalSection = sourceFilter === "all" || sourceFilter === "external_tms";
  const nativeSectionTitle = intl.formatMessage(
    translationMemoriesPageViewMessages.nativeSectionTitle,
  );
  const sourceFilterLabels = {
    all: `${intl.formatMessage(translationMemoriesPageViewMessages.sourceAll)} · ${intl.formatNumber(nativeTotal + externalTotal)}`,
    native: `${intl.formatMessage(translationMemoriesPageViewMessages.sourceNative)} · ${intl.formatNumber(nativeTotal)}`,
    external_tms: `${intl.formatMessage(translationMemoriesPageViewMessages.sourceExternalTms)} · ${intl.formatNumber(externalTotal)}`,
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
  const rows = [
    ...(showNativeSection ? nativeMemories : []),
    ...(showExternalSection ? externalMemories : []),
  ];
  const summaryRows = [...nativeMemories, ...externalMemories];
  const completeSummary =
    !nativeHasMore && !externalHasMore && summaryRows.length === nativeTotal + externalTotal;
  const units = summaryRows.reduce((sum, row) => sum + (row.segmentCount ?? 0), 0);
  const filterCount = [projectFilter, providerFilter, syncFilter].filter(
    (value) => value !== "all",
  ).length;
  const filtersLabel = intl.formatMessage({
    defaultMessage: "Filters",
    id: "xmH6BavYbL",
    description: "Memory library filters",
  });
  const searchLabel = intl.formatMessage(translationMemoriesPageViewMessages.searchPlaceholder);
  return (
    <WorkspacePageShell className="gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-bold">
            <FormattedMessage {...translationMemoriesPageViewMessages.pageTitle} />
          </h1>
          <p className="text-[15px] text-muted-foreground">
            <FormattedMessage
              defaultMessage="Keep trusted translations easy to find, maintain, and reuse."
              id="VhyUD22zVs"
              description="Memory library summary"
            />
          </p>
        </div>
        {allowCreateMemories ? (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openImport}
              className="h-10 w-full rounded-xl px-3.5 text-sm sm:w-fit"
            >
              <UploadSimpleIcon />
              <FormattedMessage {...translationMemoriesPageViewMessages.importMemory} />
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openCreate}
              className="h-10 w-full rounded-xl px-3.5 text-sm sm:w-fit"
            >
              <PlusIcon />
              <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
            </Button>
          </div>
        ) : null}
      </header>
      {filtersReady && hasMemories ? (
        <div className="flex flex-wrap items-center justify-between gap-4 border-y py-3.5 text-sm text-muted-foreground [&_strong]:me-2 [&_strong]:text-xl [&_strong]:text-foreground">
          <span>
            <strong>{intl.formatNumber(nativeTotal + externalTotal)}</strong>
            <FormattedMessage
              defaultMessage="{count, plural, one {memory} other {memories}}"
              id="FFjgPm6AcO"
              values={{ count: nativeTotal + externalTotal }}
              description="Memory count label"
            />
          </span>
          {completeSummary &&
            summaryRows.length > 0 &&
            summaryRows.every((row) => row.segmentCount !== null) && (
              <span>
                <strong>
                  {intl.formatNumber(units, { notation: "compact", maximumFractionDigits: 1 })}
                </strong>
                <FormattedMessage
                  defaultMessage="translation units"
                  id="nGf76scsqb"
                  description="Visible memory unit count"
                />
              </span>
            )}
          {completeSummary && (
            <span>
              <strong>
                {intl.formatNumber(
                  summaryRows.reduce(
                    (sum, row) => sum + (row.projectCount || Number(!!row.externalProjectId)),
                    0,
                  ),
                )}
              </strong>
              <FormattedMessage
                defaultMessage="project connections"
                id="hyVny0nKe7"
                description="Number of assignments across visible memories"
              />
            </span>
          )}
          <span className="text-[13px]">
            <FormattedMessage
              defaultMessage="{native, number} workspace · {external, number} provider-managed"
              id="UbEbZN5YA3"
              values={{ native: nativeTotal, external: externalTotal }}
              description="Memory source breakdown"
            />
          </span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative w-full sm:max-w-[430px]">
          <MagnifyingGlassIcon className="absolute start-3 top-3 size-4 text-muted-foreground" />
          <Input
            type="search"
            className="h-10 rounded-xl ps-9"
            value={searchQuery}
            placeholder={searchLabel}
            aria-label={searchLabel}
            onChange={(event) => onSearchQueryChange(event.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(sourceFilterLabels).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="rounded-lg px-3 py-2 text-[13px] text-muted-foreground hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary"
              aria-pressed={sourceFilter === value}
              onClick={() => {
                onSourceFilterChange(value);
                if (value === "native") {
                  onProviderFilterChange("all");
                  onSyncFilterChange("all");
                }
              }}
            >
              {label}
            </button>
          ))}
          {hasActiveFilters || (filtersReady && (hasMemories || projects.length > 0)) ? (
            <Popover>
              <PopoverTrigger render={<Button variant="outline" aria-label={filtersLabel} />}>
                {filtersLabel}
                {filterCount > 0 ? ` · ${filterCount}` : ""}
              </PopoverTrigger>
              <PopoverContent align="end" className="grid w-80 gap-4 p-5">
                <strong>
                  <FormattedMessage
                    defaultMessage="Filter memories"
                    id="tuQ9AjbpTL"
                    description="Library filters title"
                  />
                </strong>
                {!useLiveProviderMemories && projects.length > 0 ? (
                  <WorkspaceFilterField
                    label={intl.formatMessage(translationMemoriesPageViewMessages.projectLabel)}
                    className="w-full"
                  >
                    <Select
                      value={projectFilter}
                      onValueChange={(value) => onProjectFilterChange(value ?? "all")}
                    >
                      <SelectTrigger className={workspaceFilterTriggerClassName}>
                        <SelectValue>{selectedProjectName}</SelectValue>
                      </SelectTrigger>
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
                  </WorkspaceFilterField>
                ) : null}
                {hasExternalMemories && sourceFilter !== "native" ? (
                  <WorkspaceFilterField
                    label={intl.formatMessage(translationMemoriesPageViewMessages.providerLabel)}
                    className="w-full"
                  >
                    <Select
                      value={providerFilter}
                      onValueChange={(value) => onProviderFilterChange(value ?? "all")}
                    >
                      <SelectTrigger className={workspaceFilterTriggerClassName}>
                        <SelectValue>
                          {providerFilter === "all"
                            ? allProvidersLabel
                            : providerLabel(providerFilter)}
                        </SelectValue>
                      </SelectTrigger>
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
                  </WorkspaceFilterField>
                ) : null}
                {hasExternalMemories && sourceFilter !== "native" && !useLiveProviderMemories ? (
                  <WorkspaceFilterField
                    label={intl.formatMessage(translationMemoriesPageViewMessages.syncLabel)}
                    className="w-full"
                  >
                    <Select
                      value={syncFilter}
                      onValueChange={(value) => onSyncFilterChange(value ?? "all")}
                    >
                      <SelectTrigger className={workspaceFilterTriggerClassName}>
                        <SelectValue>
                          {syncFilterLabels[syncFilter as keyof typeof syncFilterLabels] ??
                            syncFilter}
                        </SelectValue>
                      </SelectTrigger>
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
                  </WorkspaceFilterField>
                ) : null}
                {hasActiveFilters ? (
                  <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
                    <FormattedMessage {...translationMemoriesPageViewMessages.clearFilters} />
                  </Button>
                ) : null}
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
      </div>
      {showNoFilterMatches ? (
        <div className="text-sm text-muted-foreground">
          <FormattedMessage
            {...translationMemoriesPageViewMessages.noFilterMatches}
            values={{
              clear: (chunks) => (
                <Button
                  type="button"
                  variant="link"
                  onClick={onClearFilters}
                  className="text-subtle-foreground underline hover:text-foreground"
                >
                  {chunks}
                </Button>
              ),
            }}
          />
        </div>
      ) : null}

      {filtersReady && !hasMemories && !hasActiveFilters ? (
        <section className="rounded-xl border border-border bg-card px-6 py-8 sm:px-8">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-lg font-semibold">
              <FormattedMessage {...translationMemoriesPageViewMessages.emptyTitle} />
            </h2>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...translationMemoriesPageViewMessages.emptyDescriptionCreate} />
            </TypographyP>
            <ol className="grid gap-3 pt-2 text-sm sm:grid-cols-3">
              <li className="rounded-lg bg-muted/40 p-3">
                <strong>
                  1. <FormattedMessage {...translationMemoriesPageViewMessages.emptyStepCreate} />
                </strong>
                <p className="mt-1 text-muted-foreground">
                  <FormattedMessage {...translationMemoriesPageViewMessages.emptyStepCreateHint} />
                </p>
              </li>
              <li className="rounded-lg bg-muted/40 p-3">
                <strong>
                  2. <FormattedMessage {...translationMemoriesPageViewMessages.emptyStepAssign} />
                </strong>
                <p className="mt-1 text-muted-foreground">
                  <FormattedMessage {...translationMemoriesPageViewMessages.emptyStepAssignHint} />
                </p>
              </li>
              <li className="rounded-lg bg-muted/40 p-3">
                <strong>
                  3. <FormattedMessage {...translationMemoriesPageViewMessages.emptyStepMaintain} />
                </strong>
                <p className="mt-1 text-muted-foreground">
                  <FormattedMessage
                    {...translationMemoriesPageViewMessages.emptyStepMaintainHint}
                  />
                </p>
              </li>
            </ol>
            <div className="flex flex-wrap gap-2 pt-2">
              {allowCreateMemories ? (
                <>
                  <Button type="button" onClick={openCreate}>
                    <PlusIcon />
                    <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
                  </Button>
                  <Button type="button" variant="outline" onClick={openImport}>
                    <UploadSimpleIcon />
                    <FormattedMessage {...translationMemoriesPageViewMessages.importMemory} />
                  </Button>
                </>
              ) : null}
              {!hasConnectedProvider && !showExternalSection ? (
                <TranslationMemoriesEmptyAction organizationSlug={organizationSlug} />
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {filtersReady && rows.length > 0 && !useLiveProviderMemories ? (
        <>
          <div className="overflow-x-auto rounded-[10px] border">
            <table className="w-full min-w-[760px] text-start text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  {columns.map((column) => (
                    <th key={column.id} className="px-4 py-3 text-start font-semibold">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t hover:bg-muted/30">
                    {columns.map((column) => (
                      <td key={column.id} className="max-w-80 px-4 py-3.5 wrap-anywhere">
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {((showNativeSection && nativeHasMore) || (showExternalSection && externalHasMore)) && (
            <Button
              variant="outline"
              className="self-center"
              disabled={nativeIsLoadingMore || externalIsLoadingMore}
              onClick={() => {
                if (showNativeSection && nativeHasMore) onNativeLoadMore();
                if (showExternalSection && externalHasMore) onExternalLoadMore();
              }}
            >
              <FormattedMessage
                defaultMessage="Load more"
                id="r3Pyq6ely2"
                description="Fetch additional memories"
              />
            </Button>
          )}
        </>
      ) : !(filtersReady && !hasMemories && !hasActiveFilters) || showExternalSection ? (
        <WorkspaceGroupedTable
          ariaLabel={intl.formatMessage(translationMemoriesPageViewMessages.pageTitle)}
          columns={columns}
          getRowId={(memory) => memory.id}
          groups={[
            ...(showNativeSection && !(filtersReady && !hasMemories && !hasActiveFilters)
              ? [
                  {
                    id: "hyperlocalise",
                    title: nativeSectionTitle,
                    providerKind: "native",
                    count: nativeTotal,
                    items: nativeMemories,
                    query: nativeQuery,
                    emptyTitle: nativeEmptyTitle,
                    isFiltered: hasActiveFilters,
                    noResults: groupNoResults,
                    emptyDescription: nativeEmptyDescription,
                    emptyAction: allowCreateMemories ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" size="sm" onClick={openCreate}>
                          <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={openImport}>
                          <FormattedMessage {...translationMemoriesPageViewMessages.importMemory} />
                        </Button>
                      </div>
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
                  providerKind: group.id,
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl [&_[data-slot=dialog-title]]:text-xl sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage
                {...(importMode
                  ? translationMemoriesPageViewMessages.importMemory
                  : translationMemoriesPageViewMessages.createDialogTitle)}
              />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...translationMemoriesPageViewMessages.createDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field className="gap-1.5">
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
            <Field className="gap-1.5">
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
            {importMode ? (
              <>
                <Field className="gap-1.5">
                  <FieldLabel>
                    <FormattedMessage {...translationMemoriesPageViewMessages.importFileLabel} />
                  </FieldLabel>
                  <input
                    id="create-translation-memory-file-import"
                    type="file"
                    accept=".csv,.tmx,text/csv,application/xml,text/xml"
                    className="sr-only"
                    disabled={isCreating}
                    aria-label={intl.formatMessage(
                      translationMemoriesPageViewMessages.importFileLabel,
                    )}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      const nextName =
                        createForm.name.trim() ||
                        (file ? suggestedMemoryNameFromFilename(file.name) : createForm.name);
                      onCreateFormChange({ ...createForm, name: nextName, importFile: file });
                      event.currentTarget.value = "";
                    }}
                  />
                  {createForm.importFile ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                      <TypographyP size="small">
                        <FormattedMessage
                          {...translationMemoriesPageViewMessages.selectedImportFile}
                          values={{
                            filename: createForm.importFile.name,
                            format: (
                              memoryImportFormatFromFilename(createForm.importFile.name) ?? "file"
                            ).toUpperCase(),
                          }}
                        />
                      </TypographyP>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isCreating}
                        onClick={() => onCreateFormChange({ ...createForm, importFile: null })}
                      >
                        <FormattedMessage
                          {...translationMemoriesPageViewMessages.clearImportFile}
                        />
                      </Button>
                    </div>
                  ) : (
                    <label
                      htmlFor="create-translation-memory-file-import"
                      className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-6 text-center transition-colors hover:bg-muted/40"
                    >
                      <UploadSimpleIcon className="size-5" />
                      <span className="text-sm font-medium text-foreground">
                        <FormattedMessage
                          {...translationMemoriesPageViewMessages.selectImportFile}
                        />
                      </span>
                      <span className="text-xs text-muted-foreground">
                        <FormattedMessage {...translationMemoriesPageViewMessages.importFileHint} />
                      </span>
                    </label>
                  )}
                  <FieldError
                    errors={
                      createErrors.importFile ? [{ message: createErrors.importFile }] : undefined
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>
                    <FormattedMessage
                      defaultMessage="Import units as"
                      id="bY2PZZwuqJ"
                      description="Initial review state"
                    />
                  </FieldLabel>
                  <div className="flex gap-2">
                    {(["pending", "approved"] as const).map((status) => (
                      <Button
                        key={status}
                        variant={
                          (createForm.reviewStatus ?? "pending") === status ? "default" : "outline"
                        }
                        disabled={isCreating}
                        onClick={() => onCreateFormChange({ ...createForm, reviewStatus: status })}
                      >
                        {status === "pending" ? (
                          <FormattedMessage
                            defaultMessage="Draft"
                            id="4aoTWT3azT"
                            description="Draft units"
                          />
                        ) : (
                          <FormattedMessage
                            defaultMessage="Approved"
                            id="S5flfFIJiO"
                            description="Approved units"
                          />
                        )}
                      </Button>
                    ))}
                  </div>
                </Field>
              </>
            ) : (
              <>
                {projects.length > 0 && (
                  <Field>
                    <FieldLabel>
                      <FormattedMessage
                        defaultMessage="Use in projects (optional)"
                        id="tAoLr8DYuF"
                        description="Assign memory when created"
                      />
                    </FieldLabel>
                    <Select
                      disabled={isCreating}
                      value={createForm.projectId ?? ""}
                      onValueChange={(value) =>
                        onCreateFormChange({ ...createForm, projectId: value ?? "" })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {projects.find((project) => project.id === createForm.projectId)
                            ?.name ?? (
                            <FormattedMessage
                              defaultMessage="Add a project…"
                              id="0CSppXxtHD"
                              description="Choose a project"
                            />
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">
                          <FormattedMessage
                            defaultMessage="No project"
                            id="7H98/Z/O7V"
                            description="No assignment"
                          />
                        </SelectItem>
                        {projects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            {project.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      <FormattedMessage
                        defaultMessage="Added as read only. Change access later in Projects."
                        id="6Nk5g3gN4P"
                        description="New project access"
                      />
                    </p>
                  </Field>
                )}
                <Button
                  disabled={isCreating}
                  variant="link"
                  className="justify-self-start px-0"
                  onClick={() => setImportMode(true)}
                >
                  <FormattedMessage
                    defaultMessage="Import from a file instead"
                    id="Sl65FqmVfT"
                    description="Switch to import"
                  />
                </Button>
              </>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onCreateDialogOpenChange(false)}
              disabled={isCreating}
            >
              <FormattedMessage {...translationMemoriesPageViewMessages.cancel} />
            </Button>
            <Button
              onClick={onSubmitCreateMemory}
              disabled={isCreating || (importMode && !createForm.importFile)}
            >
              {isCreating ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              {importMode ? (
                <FormattedMessage
                  defaultMessage="Preview import"
                  id="PK+1kDgHpH"
                  description="Create memory and preview upload"
                />
              ) : (
                <FormattedMessage {...translationMemoriesPageViewMessages.createMemory} />
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspacePageShell>
  );
}
