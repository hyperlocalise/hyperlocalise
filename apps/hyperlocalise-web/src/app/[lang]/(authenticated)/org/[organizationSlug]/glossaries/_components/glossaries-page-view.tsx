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
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Empty, EmptyContent, EmptyDescription } from "@/components/ui/empty";
import { Field, FieldControl, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { WorkspaceListHeader } from "@/components/workspace-list-header";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";

import { TmsLiveProjectPicker } from "../../_components/tms-live-project-picker";
import { groupByTmsProvider } from "../../_components/tms-resource-groups";
import { GroupedTable } from "@/components/ui/grouped-table";
import { TmsProviderGroupIcon } from "@/lib/providers/shared/tms-provider-group-icon";
import { PageShell } from "@/components/ui/page-shell";
import type { GlossarySort } from "@/lib/go-svc/go-svc-client.types";

import type {
  GlossaryCreateForm,
  GlossaryFilterField,
  GlossaryFilterValues,
} from "../store/glossaries-page-store";
import { GlossariesListFilters } from "./glossaries-list-filters";
import { mergeGlossaryPages, type GlossaryListRow } from "./glossary-list";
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
  hasConnectedProvider,
  useLiveProviderGlossaries,
  useLiveCrowdinGlossaries,
  connectedProviderKinds,
  selectedExternalProjectId,
  onSelectedExternalProjectIdChange,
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
  hasConnectedProvider: boolean;
  useLiveProviderGlossaries: boolean;
  useLiveCrowdinGlossaries: boolean;
  connectedProviderKinds?: readonly string[];
  selectedExternalProjectId: string;
  onSelectedExternalProjectIdChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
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
  projects: Array<{ id: string; name: string; sourceLocale: string }>;
  createErrors: { name?: string; projectIds?: string };
  isCreating: boolean;
  onSubmitCreateGlossary: () => void;
}) {
  const intl = useIntl();
  const columns = useGlossariesTableColumns(organizationSlug);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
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
  const providerConnectAction = !hasConnectedProvider ? (
    <GlossariesEmptyAction organizationSlug={organizationSlug} />
  ) : undefined;
  const hasAnyResults = nativeTotal > 0 || externalTotal > 0;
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
  const showNoFilterMatches = queriesHaveNoResults && hasActiveFilters;
  // A live provider keeps its table: the picker for its TMS projects is in there.
  const showTable = !showFirstRunExplainer && (!showNoFilterMatches || useLiveProviderGlossaries);
  const liveProviderControls = useLiveProviderGlossaries ? (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
      <TmsLiveProjectPicker
        organizationSlug={organizationSlug}
        value={selectedExternalProjectId}
        onValueChange={onSelectedExternalProjectIdChange}
        allowAll={useLiveCrowdinGlossaries}
      />
    </div>
  ) : null;
  const includeNative = filters.source !== "external_tms";
  const includeExternal = filters.source !== "native" && !liveProjectSelectionRequired;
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
      <Button type="button" size="sm" onClick={() => onCreateDialogOpenChange(true)}>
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
    <PageShell spacing="3u" data-testid="page-glossaries">
      <WorkspaceListHeader
        title={intl.formatMessage(glossariesPageViewMessages.pageTitle)}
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
        search={{
          value: searchQuery,
          onChange: onSearchQueryChange,
          placeholder: intl.formatMessage(glossariesPageViewMessages.searchPlaceholder),
        }}
      />

      {showFirstRunExplainer ? null : (
        <GlossariesListFilters
          filters={filters}
          projects={filterProjects}
          sort={sort}
          shownCount={unifiedGroup.count}
          totalCount={nativeQuery.isSuccess && externalQuery.isSuccess ? unfilteredTotal : null}
          onFilterChange={onFilterChange}
          onClearAll={onClearFilters}
          onSortChange={onSortChange}
        />
      )}

      {showNoFilterMatches ? (
        <Empty size="compact" frame="dashed">
          <EmptyDescription>
            <FormattedMessage {...glossariesPageViewMessages.noFilterMatches} />
          </EmptyDescription>
          <EmptyContent>
            <Button type="button" size="sm" variant="outline" onClick={onClearFilters}>
              <FormattedMessage {...glossariesPageViewMessages.clearFilters} />
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}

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
          getRowId={(glossary) => glossary.id}
          groups={
            allowCreateGlossaries && hasAnyResults
              ? [unifiedGroup]
              : [
                  {
                    id: "hyperlocalise",
                    title: nativeSectionTitle,
                    icon: <TmsProviderGroupIcon providerKind="native" />,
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
                    ) : !hasConnectedProvider ? (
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
                    icon: <TmsProviderGroupIcon providerKind={group.id} />,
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
          showGroupHeaders={!(allowCreateGlossaries && hasAnyResults)}
        />
      ) : null}

      <Dialog open={createDialogOpen} onOpenChange={onCreateDialogOpenChange}>
        <DialogContent size="lg" scroll="content">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...glossariesPageViewMessages.createDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...glossariesPageViewMessages.createDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <Box display="grid" spacing="2u">
            <Field density="compact">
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
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...glossariesPageViewMessages.projectLabel} />
              </FieldLabel>
              <Popover open={projectPickerOpen} onOpenChange={setProjectPickerOpen}>
                <PopoverTrigger
                  render={
                    <FieldControl
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isCreating}
                          align="between"
                          className="font-normal"
                        />
                      }
                    />
                  }
                >
                  <Text tagName="span" lineClamp={1} alignment="start" size="inherit">
                    {selectedProjectNames.length > 0
                      ? selectedProjectNames.join(", ")
                      : intl.formatMessage(glossariesPageViewMessages.projectPlaceholder)}
                  </Text>
                </PopoverTrigger>
                <PopoverContent align="start" width="xl" padding="0">
                  <Command>
                    <CommandInput
                      placeholder={intl.formatMessage(
                        glossariesPageViewMessages.projectSearchPlaceholder,
                      )}
                    />
                    <CommandList
                      aria-label={intl.formatMessage(glossariesPageViewMessages.projectLabel)}
                      aria-multiselectable={true}
                    >
                      <CommandGroup>
                        <CommandItems
                          items={selectableProjects}
                          search={(project) => ({ label: project.name })}
                        >
                          {(project) => {
                            const checked = createForm.projectIds.includes(project.id);
                            return (
                              <CommandItem
                                key={project.id}
                                value={project.id}
                                checked={checked}
                                onSelect={() =>
                                  onCreateFormChange({
                                    ...createForm,
                                    projectIds: checked
                                      ? createForm.projectIds.filter((id) => id !== project.id)
                                      : [...createForm.projectIds, project.id],
                                  })
                                }
                              >
                                <Text tagName="span" lineClamp={1} size="inherit">
                                  {project.name}
                                </Text>
                              </CommandItem>
                            );
                          }}
                        </CommandItems>
                      </CommandGroup>
                    </CommandList>
                    <CommandEmpty>
                      {intl.formatMessage(glossariesPageViewMessages.projectSelectionEmpty)}
                    </CommandEmpty>
                  </Command>
                </PopoverContent>
              </Popover>
              <FieldError
                errors={
                  createErrors.projectIds ? [{ message: createErrors.projectIds }] : undefined
                }
              />
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...glossariesPageViewMessages.projectOptional} />
              </Text>
            </Field>
            <Field density="compact">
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
          </Box>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onCreateDialogOpenChange(false)}
              disabled={isCreating}
            >
              <FormattedMessage {...glossariesPageViewMessages.cancel} />
            </Button>
            <Button onClick={onSubmitCreateGlossary} pending={isCreating}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...glossariesPageViewMessages.createGlossary} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
