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
import { PlusIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { WorkspaceListHeader, workspaceListViewMessages } from "@/components/workspace-list-header";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { TypographyP } from "@/components/ui/typography";

import { TmsLiveProjectPicker } from "../../_components/tms-live-project-picker";
import { groupByTmsProvider } from "../../_components/tms-resource-groups";
import { WorkspaceGroupedTable } from "../../_components/workspace-grouped-table";
import {
  WorkspaceFilterField,
  WorkspacePageShell,
  WorkspaceFilterSelectTrigger,
} from "../../_components/workspace-resource-shared";
import type { GlossaryCreateForm } from "../store/glossaries-page-store";
import type { GlossaryListRow } from "./glossary-list";
import { GlossariesEmptyState } from "./glossaries-empty-state";
import {
  GlossariesEmptyAction,
  useGlossariesTableColumns,
  type GlossariesTableQuery,
} from "./glossaries-table";
import { glossariesPageViewMessages } from "./glossaries-page-view.messages";
import { ProjectSourceLocalePicker } from "../../projects/_components/project-locale-picker";

export const GLOSSARIES_PAGE_SIZE = 100;

export type { GlossaryCreateForm } from "../store/glossaries-page-store";

export function GlossariesPageView({
  organizationSlug,
  nativeGlossaries,
  externalGlossaries,
  nativeTotal,
  externalTotal,
  nativeQuery,
  externalQuery,
  allowCreateGlossaries,
  externalTmsEnabled = true,
  hasConnectedProvider,
  useLiveProviderGlossaries,
  useLiveCrowdinGlossaries,
  connectedProviderKinds,
  selectedExternalProjectId,
  onSelectedExternalProjectIdChange,
  searchQuery,
  onSearchQueryChange,
  hasActiveFilters,
  activeFilterCount,
  onClearFilters,
  nativeHasMore,
  nativeIsLoadingMore,
  onNativeLoadMore,
  externalHasMore,
  externalIsLoadingMore,
  onExternalLoadMore,
  crowdinOrderBy,
  onCrowdinOrderByChange,
  createDialogOpen,
  onCreateDialogOpenChange,
  createForm,
  onCreateFormChange,
  projects,
  createErrors,
  isCreating,
  onSubmitCreateGlossary,
}: {
  organizationSlug: string;
  nativeGlossaries: GlossaryListRow[];
  externalGlossaries: GlossaryListRow[];
  nativeTotal: number;
  externalTotal: number;
  nativeQuery: GlossariesTableQuery;
  externalQuery: GlossariesTableQuery;
  allowCreateGlossaries: boolean;
  externalTmsEnabled?: boolean;
  hasConnectedProvider: boolean;
  useLiveProviderGlossaries: boolean;
  useLiveCrowdinGlossaries: boolean;
  connectedProviderKinds?: readonly string[];
  selectedExternalProjectId: string;
  onSelectedExternalProjectIdChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  hasActiveFilters: boolean;
  activeFilterCount: number;
  onClearFilters: () => void;
  nativeHasMore: boolean;
  nativeIsLoadingMore: boolean;
  onNativeLoadMore: () => void;
  externalHasMore: boolean;
  externalIsLoadingMore: boolean;
  onExternalLoadMore: () => void;
  crowdinOrderBy: string;
  onCrowdinOrderByChange: (orderBy: string) => void;
  createDialogOpen: boolean;
  onCreateDialogOpenChange: (open: boolean) => void;
  createForm: GlossaryCreateForm;
  onCreateFormChange: (form: GlossaryCreateForm) => void;
  projects: Array<{ id: string; name: string; sourceLocale: string }>;
  createErrors: { name?: string; projectIds?: string };
  isCreating: boolean;
  onSubmitCreateGlossary: () => void;
}) {
  const intl = useIntl();
  const columns = useGlossariesTableColumns(organizationSlug);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [selectedView, setListView] = useState("all");
  const listView = externalTmsEnabled ? selectedView : "native";
  const liveProjectSelectionRequired =
    useLiveProviderGlossaries && !useLiveCrowdinGlossaries && !selectedExternalProjectId;
  const selectableProjects = useMemo(
    () => projects.filter((project) => project.sourceLocale === createForm.sourceLocale),
    [createForm.sourceLocale, projects],
  );
  const selectedProjectNames = useMemo(
    () =>
      selectableProjects
        .filter((project) => createForm.projectIds.includes(project.id))
        .map((project) => project.name),
    [createForm.projectIds, selectableProjects],
  );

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
  const providerConnectAction =
    externalTmsEnabled && !hasConnectedProvider ? (
      <GlossariesEmptyAction organizationSlug={organizationSlug} />
    ) : undefined;
  const hasAnyResults = nativeTotal > 0 || (externalTmsEnabled && externalTotal > 0);
  const groupNoResults = {
    title: intl.formatMessage(glossariesPageViewMessages.groupNoFilterMatches),
  };
  const queriesHaveNoResults = nativeQuery.isSuccess && externalQuery.isSuccess && !hasAnyResults;
  // Live non-Crowdin glossaries are listed per TMS project, so an empty list
  // there needs the project picker rather than the first-run explainer.
  const showFirstRunExplainer =
    allowCreateGlossaries &&
    queriesHaveNoResults &&
    !hasActiveFilters &&
    !(useLiveProviderGlossaries && !useLiveCrowdinGlossaries);
  const liveProviderControls = useLiveProviderGlossaries ? (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
      <TmsLiveProjectPicker
        organizationSlug={organizationSlug}
        value={selectedExternalProjectId}
        onValueChange={onSelectedExternalProjectIdChange}
        allowAll={useLiveCrowdinGlossaries}
      />
      {useLiveCrowdinGlossaries ? (
        <WorkspaceFilterField
          label={intl.formatMessage(glossariesPageViewMessages.sortLabel)}
          className="w-full sm:w-44"
          renderControl={(controlProps) => (
            <Select
              value={crowdinOrderBy}
              onValueChange={(value) => {
                if (value) onCrowdinOrderByChange(value);
              }}
            >
              <WorkspaceFilterSelectTrigger {...controlProps}>
                <SelectValue>
                  {crowdinOrderBy === "name asc"
                    ? intl.formatMessage(glossariesPageViewMessages.sortNameAsc)
                    : crowdinOrderBy === "name desc"
                      ? intl.formatMessage(glossariesPageViewMessages.sortNameDesc)
                      : intl.formatMessage(glossariesPageViewMessages.sortNewest)}
                </SelectValue>
              </WorkspaceFilterSelectTrigger>
              <SelectContent>
                <SelectItem
                  value="createdAt desc,name"
                  label={intl.formatMessage(glossariesPageViewMessages.sortNewest)}
                >
                  <FormattedMessage {...glossariesPageViewMessages.sortNewest} />
                </SelectItem>
                <SelectItem
                  value="name asc"
                  label={intl.formatMessage(glossariesPageViewMessages.sortNameAsc)}
                >
                  <FormattedMessage {...glossariesPageViewMessages.sortNameAsc} />
                </SelectItem>
                <SelectItem
                  value="name desc"
                  label={intl.formatMessage(glossariesPageViewMessages.sortNameDesc)}
                >
                  <FormattedMessage {...glossariesPageViewMessages.sortNameDesc} />
                </SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      ) : null}
    </div>
  ) : null;
  const includeNative = listView !== "external";
  const includeExternal = listView !== "native" && !liveProjectSelectionRequired;
  const unifiedQuery: GlossariesTableQuery = {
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
  const unifiedItems = [
    ...(listView === "external" ? [] : nativeGlossaries),
    ...(listView === "native" || liveProjectSelectionRequired ? [] : externalGlossaries),
  ];
  const unifiedGroup = {
    id: "glossaries",
    title: intl.formatMessage(glossariesPageViewMessages.pageTitle),
    count:
      (listView === "external" ? 0 : nativeTotal) +
      (listView === "native" || liveProjectSelectionRequired ? 0 : externalTotal),
    items: unifiedItems,
    query: unifiedQuery,
    emptyTitle: liveProjectSelectionRequired
      ? intl.formatMessage(glossariesPageViewMessages.chooseTmsProjectTitle)
      : nativeEmptyTitle,
    emptyDescription: liveProjectSelectionRequired
      ? intl.formatMessage(glossariesPageViewMessages.chooseTmsProjectDescription)
      : nativeEmptyDescription,
    emptyAction: allowCreateGlossaries ? (
      <Button type="button" size="sm" onClick={() => onCreateDialogOpenChange(true)}>
        <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
      </Button>
    ) : undefined,
    isFiltered: hasActiveFilters,
    noResults: groupNoResults,
    headerActions: liveProviderControls,
    hasMore:
      (listView !== "external" && nativeHasMore) ||
      (listView !== "native" && !liveProjectSelectionRequired && externalHasMore),
    isLoadingMore: nativeIsLoadingMore || externalIsLoadingMore,
    onLoadMore: () => {
      if (listView !== "external" && nativeHasMore) onNativeLoadMore();
      else if (listView !== "native" && !liveProjectSelectionRequired && externalHasMore) {
        onExternalLoadMore();
      }
    },
  };
  return (
    <WorkspacePageShell className="gap-6" data-testid="page-glossaries">
      <WorkspaceListHeader
        title={intl.formatMessage(glossariesPageViewMessages.pageTitle)}
        actions={
          allowCreateGlossaries ? (
            <Button
              type="button"
              size="sm"
              onClick={() => onCreateDialogOpenChange(true)}
              className="w-full sm:w-fit"
            >
              <PlusIcon />
              <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
            </Button>
          ) : null
        }
        views={
          externalTmsEnabled
            ? [
                { value: "all", label: intl.formatMessage(workspaceListViewMessages.all) },
                { value: "native", label: intl.formatMessage(workspaceListViewMessages.workspace) },
                {
                  value: "external",
                  label: intl.formatMessage(workspaceListViewMessages.external),
                },
              ]
            : []
        }
        selectedView={listView}
        onViewChange={setListView}
        search={{
          value: searchQuery,
          onChange: onSearchQueryChange,
          placeholder: intl.formatMessage(glossariesPageViewMessages.searchPlaceholder),
        }}
        activeFilterCount={activeFilterCount}
        filters={
          activeFilterCount > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
              <FormattedMessage {...glossariesPageViewMessages.clearFilters} />
            </Button>
          ) : undefined
        }
      />

      {queriesHaveNoResults && hasActiveFilters ? (
        <div className="text-sm text-muted-foreground">
          <FormattedMessage
            {...glossariesPageViewMessages.noFilterMatches}
            values={{
              clear: (chunks) => (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="text-subtle-foreground underline hover:text-foreground"
                >
                  {chunks}
                </button>
              ),
            }}
          />
        </div>
      ) : null}

      {allowCreateGlossaries && hasAnyResults && liveProviderControls ? (
        <div className="flex justify-end">{liveProviderControls}</div>
      ) : null}

      {showFirstRunExplainer ? (
        <GlossariesEmptyState
          onCreate={() => onCreateDialogOpenChange(true)}
          secondaryAction={providerConnectAction}
        />
      ) : (
        <WorkspaceGroupedTable
          ariaLabel={intl.formatMessage(glossariesPageViewMessages.pageTitle)}
          columns={columns}
          getRowId={(glossary) => glossary.id}
          groups={
            allowCreateGlossaries && hasAnyResults
              ? [unifiedGroup]
              : [
                  {
                    id: "hyperlocalise",
                    title: nativeSectionTitle,
                    providerKind: "native",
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
                        size="sm"
                        onClick={() => onCreateDialogOpenChange(true)}
                      >
                        <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
                      </Button>
                    ) : externalTmsEnabled && !hasConnectedProvider ? (
                      <GlossariesEmptyAction organizationSlug={organizationSlug} />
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
                    providerKind: group.id,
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
                    listView === "all" ||
                    (listView === "native"
                      ? group.id === "hyperlocalise"
                      : group.id !== "hyperlocalise"),
                )
          }
          showGroupHeaders={!(allowCreateGlossaries && hasAnyResults)}
        />
      )}

      <Dialog open={createDialogOpen} onOpenChange={onCreateDialogOpenChange}>
        <DialogContent className="max-h-[min(85dvh,42rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...glossariesPageViewMessages.createDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...glossariesPageViewMessages.createDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...glossariesPageViewMessages.nameLabel} />
              </FieldLabel>
              <Input
                value={createForm.name}
                onChange={(event) =>
                  onCreateFormChange({ ...createForm, name: event.target.value })
                }
                disabled={isCreating}
                placeholder={intl.formatMessage(glossariesPageViewMessages.namePlaceholder)}
              />
              <FieldError
                errors={createErrors.name ? [{ message: createErrors.name }] : undefined}
              />
            </Field>
            <ProjectSourceLocalePicker
              value={createForm.sourceLocale}
              onChange={(sourceLocale) =>
                onCreateFormChange({
                  ...createForm,
                  sourceLocale,
                  projectIds: createForm.projectIds.filter((projectId) =>
                    projects.some(
                      (project) =>
                        project.id === projectId && project.sourceLocale === sourceLocale,
                    ),
                  ),
                })
              }
              disabled={isCreating}
            />
            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...glossariesPageViewMessages.projectLabel} />
              </FieldLabel>
              <Popover open={projectPickerOpen} onOpenChange={setProjectPickerOpen}>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isCreating}
                      className="justify-between font-normal"
                      aria-label={intl.formatMessage(glossariesPageViewMessages.projectLabel)}
                    />
                  }
                >
                  <span className="truncate text-left">
                    {selectedProjectNames.length > 0
                      ? selectedProjectNames.join(", ")
                      : intl.formatMessage(glossariesPageViewMessages.projectPlaceholder)}
                  </span>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[min(24rem,calc(100vw-3rem))] p-0">
                  <Command>
                    <CommandInput
                      placeholder={intl.formatMessage(
                        glossariesPageViewMessages.projectSearchPlaceholder,
                      )}
                    />
                    <CommandList
                      label={intl.formatMessage(glossariesPageViewMessages.projectLabel)}
                      aria-multiselectable={true}
                    >
                      <CommandEmpty>
                        {intl.formatMessage(glossariesPageViewMessages.projectSelectionEmpty)}
                      </CommandEmpty>
                      <CommandGroup>
                        {selectableProjects.map((project) => {
                          const checked = createForm.projectIds.includes(project.id);
                          return (
                            <CommandItem
                              key={project.id}
                              value={`${project.id} ${project.name}`}
                              data-checked={checked || undefined}
                              aria-checked={checked}
                              onSelect={() =>
                                onCreateFormChange({
                                  ...createForm,
                                  projectIds: checked
                                    ? createForm.projectIds.filter((id) => id !== project.id)
                                    : [...createForm.projectIds, project.id],
                                })
                              }
                            >
                              <span className="truncate">{project.name}</span>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <FieldError
                errors={
                  createErrors.projectIds ? [{ message: createErrors.projectIds }] : undefined
                }
              />
              <TypographyP size="xsmall" tone="subtle">
                <FormattedMessage {...glossariesPageViewMessages.projectOptional} />
              </TypographyP>
            </Field>
            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...glossariesPageViewMessages.descriptionLabel} />
              </FieldLabel>
              <Textarea
                value={createForm.description}
                onChange={(event) =>
                  onCreateFormChange({ ...createForm, description: event.target.value })
                }
                disabled={isCreating}
                placeholder={intl.formatMessage(glossariesPageViewMessages.descriptionPlaceholder)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onCreateDialogOpenChange(false)}
              disabled={isCreating}
            >
              <FormattedMessage {...glossariesPageViewMessages.cancel} />
            </Button>
            <Button onClick={onSubmitCreateGlossary} disabled={isCreating}>
              {isCreating ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspacePageShell>
  );
}
