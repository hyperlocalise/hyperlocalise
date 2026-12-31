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
import { useNow } from "@/hooks/use-now";
import { JobListControls } from "@/packages/jobs/tracking-jobs/job-list-controls";
import { JobFigures, type JobFiguresData } from "@/packages/jobs/tracking-jobs/job-figures";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { observer } from "mobx-react-lite";
import { TranslateIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";

import {
  type JobRow,
  type JobsErrorRenderer,
  type JobsScope,
  type JobsStatusFilter,
  jobMatchesFilters,
} from "./job-row";
import type { FieldTableSource } from "@/components/custom-fields/use-field-table";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";
import type { TableSort } from "@/components/ui/table-column-layout";
import { fieldSearchText } from "@/packages/custom-fields/listing-by-fields/field-list";
import { WorkspaceJobActions } from "./workspace-job-selection-bar";
import type { JobListSelection } from "@/packages/jobs/tracking-jobs/job-list";
import type { JobLinkRenderer } from "@/packages/jobs/tracking-jobs/tracked-job";
import { JobsLoadError, JobsSection } from "@/packages/jobs/tracking-jobs/jobs-section";
import type { JobPlanFilters } from "@/packages/jobs/tracking-jobs/job-plan-categories";
import { JobToolbar, type JobToolbarViews } from "@/packages/jobs/tracking-jobs/job-toolbar";
import type { JobsSource } from "./jobs-list-url-state";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";
import type { JobsPageStore } from "./jobs-page-store";
import {
  buildJobDetailHref,
  readJobsViewMode,
  writeJobsViewMode,
  type JobsViewMode,
} from "./jobs-view-helpers";
import { jobsPageViewMessages } from "./jobs-page-view.messages";
import { WorkspaceMyJobs } from "./workspace-my-jobs";
import type { JobNumbersOf } from "./use-job-numbers";
import { useJobsDownload } from "./use-jobs-download";
import type { NativeJobsReader } from "./read-every-job";
import { useTrackedJobs, useTrackJobs } from "./use-tracked-jobs";

import { PageShell } from "@/components/ui/page-shell";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { ProjectPageShell } from "../../projects/[projectId]/_components/project-page-shell";

function defaultRenderJobLink({
  href,
  kind,
  children,
  className,
  ariaLabel,
}: Parameters<JobLinkRenderer>[0]) {
  if (kind === "card") {
    return (
      <a href={href} className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }

  if (kind === "menu") return <a href={href} />;

  if (kind === "title") {
    return (
      <Button
        render={<a href={href} />}
        variant="ghost"
        align="start"
        width="shrink"
        height="line"
        flushStart
      >
        {children}
      </Button>
    );
  }

  if (kind === "content-editor" || kind === "row-content-editor") {
    return (
      <Button
        render={<a href={href} aria-label={ariaLabel} />}
        variant="outline"
        size={kind === "content-editor" ? "sm" : "xs"}
        width="content"
      >
        <TranslateIcon />
        {children}
      </Button>
    );
  }

  if (kind === "card-content-editor") {
    return (
      <Button
        render={<a href={href} aria-label={ariaLabel} />}
        size="icon-compact"
        height="line"
        revealOnHover
      >
        <TranslateIcon />
        {children}
      </Button>
    );
  }

  if (kind === "quiet") {
    return (
      <Button
        render={<a href={href} aria-label={ariaLabel} />}
        variant="quiet"
        size="sm"
        width="content"
      >
        <TranslateIcon />
        {children}
      </Button>
    );
  }

  return (
    <Button render={<a href={href} />} variant="outline" size="sm" width="content">
      {children}
    </Button>
  );
}

/** One source's jobs, with their names, labels and links worked out. */
function WorkspaceJobsSection({
  buildJobDetailHref: buildDetailHref,
  jobs,
  numbersOf,
  organizationSlug,
  projectId,
  ...section
}: Omit<ComponentProps<typeof JobsSection>, "jobs" | "showProject"> & {
  buildJobDetailHref: typeof buildJobDetailHref;
  jobs: JobRow[];
  numbersOf?: JobNumbersOf;
  organizationSlug: string;
  projectId?: string;
}) {
  const trackedJobs = useTrackedJobs(jobs, {
    buildJobDetailHref: buildDetailHref,
    numbersOf,
    organizationSlug,
    projectId,
  });

  return <JobsSection {...section} jobs={trackedJobs} showProject={!projectId} />;
}

export const JobsPageView = observer(function JobsPageView({
  assignedNativeJobs = [],
  availableNativeJobs = [],
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  canManageJobs = false,
  createdNativeJobs = [],
  fieldTable,
  figures,
  hasActiveTmsConnection = false,
  headerActions,
  initialSearch = "",
  initialStatusFilter = "all",
  moreNativeJobs,
  isNativeLoading,
  isProviderProjectScope = false,
  isTmsLoading = false,
  locales,
  nativeError,
  nativeJobs,
  newJobIds,
  now: fixedNow,
  numbersOf,
  onClearFilters,
  onSearchDraftChange,
  onStatusFilterChange,
  pageStore,
  planFilters,
  nativeJobsReader,
  organizationSlug,
  projectId,
  renderError = ({ error }) => <JobsLoadError error={error} />,
  renderJobLink = defaultRenderJobLink,
  savedViews,
  scope = "all",
  showCreatedByMe = true,
  searchDraft: controlledSearchDraft,
  statusFilter: controlledStatusFilter,
  tmsError,
  tmsJobs = [],
}: {
  assignedNativeJobs?: JobRow[];
  /** Unclaimed tasks the person may claim, shown above their own on My jobs. */
  availableNativeJobs?: JobRow[];
  buildJobDetailHref?: typeof buildJobDetailHref;
  /**
   * Admins and localization managers tick jobs in the row list to assign, set a due date, cancel
   * or delete them together. Needs `pageStore`, which holds the ticks.
   */
  canManageJobs?: boolean;
  createdNativeJobs?: JobRow[];
  /** The workspace's own fields on native jobs. Needs `pageStore`. */
  fieldTable?: FieldTableSource;
  /** Every unfinished job, whatever the filters show. Those of a TMS are apart. */
  figures?: { native: JobFiguresData; tms: JobFiguresData };
  hasActiveTmsConnection?: boolean;
  headerActions?: ReactNode;
  initialSearch?: string;
  initialStatusFilter?: JobsStatusFilter;
  isNativeLoading: boolean;
  /** There are more native jobs than the ones given here. */
  moreNativeJobs?: ComponentProps<typeof JobsSection>["more"];
  isProviderProjectScope?: boolean;
  isTmsLoading?: boolean;
  /** The project's languages, for the picture when there are no jobs. */
  locales?: readonly string[];
  nativeError?: unknown;
  nativeJobs: JobRow[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  /** The words, progress and open comments of the native jobs. */
  numbersOf?: JobNumbersOf;
  onClearFilters?: () => void;
  onSearchDraftChange?: (value: string) => void;
  onStatusFilterChange?: (statusFilter: JobsStatusFilter) => void;
  pageStore?: JobsPageStore;
  /** The filters by language, person, due date and progress. The jobs given here already follow them. */
  planFilters?: JobPlanFilters;
  /**
   * Reads the native jobs that the filters match, also those past what one list holds. Without it,
   * a file has the jobs given here.
   */
  nativeJobsReader?: NativeJobsReader;
  organizationSlug: string;
  projectId?: string;
  renderError?: JobsErrorRenderer;
  renderJobLink?: JobLinkRenderer;
  /** Leave out for a list that can't save views. */
  savedViews?: SavedViews;
  scope?: JobsScope;
  /** False for a vendor, who has only the Assigned list. */
  showCreatedByMe?: boolean;
  searchDraft?: string;
  statusFilter?: JobsStatusFilter;
  tmsError?: unknown;
  tmsJobs?: JobRow[];
}) {
  const intl = useIntl();
  const now = useNow(fixedNow);
  const isSearchControlled = onSearchDraftChange != null;
  const [uncontrolledSearch, setUncontrolledSearch] = useState(initialSearch);
  const search =
    pageStore?.searchDraft ??
    (isSearchControlled ? (controlledSearchDraft ?? "") : uncontrolledSearch);
  const setSearch = (value: string) => {
    if (pageStore) {
      pageStore.setSearchDraft(value);
    } else if (isSearchControlled) {
      onSearchDraftChange?.(value);
    } else {
      setUncontrolledSearch(value);
    }
  };
  const [localViewMode, setViewMode] = useState<JobsViewMode>(projectId ? "kanban" : "row");
  const viewMode = pageStore?.viewMode ?? localViewMode;
  const [isViewModeRestored, setIsViewModeRestored] = useState(false);
  const [uncontrolledStatusFilter, setUncontrolledStatusFilter] =
    useState<JobsStatusFilter>(initialStatusFilter);
  const selectedStatusFilter =
    pageStore?.statusFilter ?? controlledStatusFilter ?? uncontrolledStatusFilter;
  const [localSource, setLocalSource] = useState<JobsSource>("native");
  const isPersonalWork = scope === "personal";
  const showNativeSection = !isProviderProjectScope;
  const showTmsSection = isProviderProjectScope || (!projectId && hasActiveTmsConnection);
  const showSourceTabs = !isPersonalWork && showNativeSection && showTmsSection;
  const source = pageStore?.jobSource ?? localSource;
  const viewingTms = isProviderProjectScope || (showSourceTabs && source === "tms");
  // Only our own jobs have the workspace's fields.
  const shownFields = pageStore && !isPersonalWork && !viewingTms ? fieldTable : undefined;
  // The people of a TMS are not our members, and we don't have its strings to count.
  const shownPlan =
    planFilters && viewingTms
      ? { ...planFilters, people: undefined, offersProgress: false }
      : planFilters;
  const isPlanFiltered =
    shownPlan !== undefined &&
    (shownPlan.value.locales.length > 0 ||
      shownPlan.value.due.length > 0 ||
      (shownPlan.offersProgress === true && shownPlan.value.progress.length > 0) ||
      (shownPlan.people !== undefined && shownPlan.value.assignees.length > 0));
  const views: JobsViewMode[] = [
    "row",
    ...(projectId ? (["kanban"] as const) : []),
    ...(shownFields?.isUseful ? (["table"] as const) : []),
  ];
  const listViewMode = views.includes(viewMode) ? viewMode : "row";
  const isBoardView = listViewMode === "kanban";
  const statusFilter: JobsStatusFilter = isBoardView ? "all" : selectedStatusFilter;

  const handleStatusFilterChange = useCallback(
    (nextStatusFilter: JobsStatusFilter) => {
      if (pageStore) {
        pageStore.setStatusFilter(nextStatusFilter);
        return;
      }
      if (controlledStatusFilter === undefined) {
        setUncontrolledStatusFilter(nextStatusFilter);
      }
      onStatusFilterChange?.(nextStatusFilter);
    },
    [controlledStatusFilter, onStatusFilterChange, pageStore],
  );

  useEffect(() => {
    if (!projectId || pageStore) {
      return;
    }
    setViewMode(readJobsViewMode());
    setIsViewModeRestored(true);
  }, [pageStore, projectId]);

  useEffect(() => {
    if (!pageStore && isViewModeRestored && isBoardView && selectedStatusFilter !== "all") {
      handleStatusFilterChange("all");
    }
  }, [handleStatusFilterChange, isBoardView, isViewModeRestored, pageStore, selectedStatusFilter]);

  const handleViewModeChange = (nextViewMode: JobsViewMode) => {
    if (pageStore) {
      pageStore.selectViewMode(nextViewMode);
      return;
    }
    if (nextViewMode === "kanban" && selectedStatusFilter !== "all") {
      handleStatusFilterChange("all");
    }
    setViewMode(nextViewMode);
    writeJobsViewMode(nextViewMode);
  };

  const handleClearFilters = ({ keepSearch = false } = {}) => {
    if (pageStore) {
      pageStore.clearFilters({ keepSearch });
      return;
    }
    if (onClearFilters && !keepSearch) {
      onClearFilters();
      return;
    }
    if (!keepSearch) setSearch("");
    handleStatusFilterChange("all");
  };

  const searchedFields = shownFields?.fields;
  const filterJobs = useCallback(
    (jobs: JobRow[]) => {
      const normalizedSearch = search.trim().toLowerCase();
      return jobs.filter((job) =>
        jobMatchesFilters(job, {
          search: normalizedSearch,
          statusFilter,
          fieldText:
            normalizedSearch && searchedFields
              ? fieldSearchText(
                  searchedFields,
                  job.customFieldValues ?? NO_CUSTOM_FIELD_VALUES,
                  intl,
                )
              : undefined,
        }),
      );
    },
    [intl, search, searchedFields, statusFilter],
  );

  const visibleNativeJobs = useMemo(() => filterJobs(nativeJobs), [nativeJobs, filterJobs]);
  const visibleTmsJobs = useMemo(() => filterJobs(tmsJobs), [tmsJobs, filterJobs]);
  const visibleAssignedNativeJobs = useMemo(
    () => filterJobs(assignedNativeJobs),
    [assignedNativeJobs, filterJobs],
  );
  const visibleCreatedNativeJobs = useMemo(
    () => filterJobs(createdNativeJobs),
    [createdNativeJobs, filterJobs],
  );

  const setSource = (next: JobsSource) => {
    if (pageStore) pageStore.setJobSource(next);
    else setLocalSource(next);
  };

  const canEditJobs = Boolean(pageStore && canManageJobs && !isPersonalWork && !viewingTms);
  const isBulkSelectionEnabled = canEditJobs && !isBoardView;
  const visibleNativeJobIds = useMemo(
    () => visibleNativeJobs.map((job) => job.id),
    [visibleNativeJobs],
  );

  // Ticks follow what is shown: a filter, a delete or switching to the board drops the rest.
  useEffect(() => {
    pageStore?.retainSelectedJobs(isBulkSelectionEnabled ? visibleNativeJobIds : []);
  }, [isBulkSelectionEnabled, pageStore, visibleNativeJobIds]);

  // Read here, in the observer, so the plain list below re-renders when a tick changes.
  const selectedJobIds = pageStore?.selectedJobIds;
  const nativeSelection = useMemo<JobListSelection | undefined>(() => {
    if (!isBulkSelectionEnabled || !pageStore || !selectedJobIds) return undefined;
    const selected = new Set(selectedJobIds);
    return {
      isSelected: (jobId) => selected.has(jobId),
      count: selected.size,
      onSetMany: (jobIds, selected) => pageStore.setJobsSelected(jobIds, selected),
    };
  }, [isBulkSelectionEnabled, pageStore, selectedJobIds]);

  const isFiltered =
    statusFilter !== "all" ||
    isPlanFiltered ||
    (pageStore?.availableOnly ?? false) ||
    (shownFields !== undefined && (pageStore?.fieldFilters.length ?? 0) > 0);
  const nothingFound =
    search.trim() !== "" || isFiltered ? (
      <NothingFound
        things="jobs"
        size="compact"
        query={search}
        isFiltered={isFiltered}
        onClearSearch={() => setSearch("")}
        onClearFilters={() => handleClearFilters({ keepSearch: true })}
      />
    ) : null;
  const nativeJobsTitle = intl.formatMessage(jobsPageViewMessages.nativeJobsTitle);
  const tmsJobsTitle = intl.formatMessage(jobsPageViewMessages.tmsJobsTitle);
  const sorting = pageStore && {
    sort: pageStore.listSort,
    onSortChange: (sort: TableSort | null) => pageStore.setListSort(sort),
  };

  const trackJobs = useTrackJobs({
    buildJobDetailHref: buildDetailHref,
    organizationSlug,
    projectId,
  });
  const download = useJobsDownload({
    readJobs: async (onRead) => {
      if (viewingTms || !nativeJobsReader) {
        return { jobs: viewingTms ? visibleTmsJobs : visibleNativeJobs, isTooMany: false };
      }
      const { jobs, isTooMany } = await nativeJobsReader.readJobs(onRead);
      return { jobs: filterJobs(jobs), isTooMany };
    },
    readNumbers: async (jobIds) =>
      nativeJobsReader?.readNumbers(jobIds) ?? numbersOf ?? (() => null),
    trackJobs,
    showProject: !projectId,
    fromTms: viewingTms,
    sort: pageStore?.listSort ?? null,
    fields: listViewMode === "table" ? shownFields : undefined,
  });

  // Another search, filter or source starts at the first jobs again.
  const resetKey = JSON.stringify([
    viewingTms,
    search.trim(),
    statusFilter,
    shownPlan?.value,
    pageStore?.availableOnly,
    pageStore?.fieldFilters,
  ]);

  const renderNativeSection = (
    actions?: Pick<ComponentProps<typeof JobsSection>, "selectionBar" | "editing">,
  ) => (
    <WorkspaceJobsSection
      {...actions}
      buildJobDetailHref={buildDetailHref}
      nothingFound={nothingFound}
      error={nativeError ? renderError({ error: nativeError, organizationSlug }) : undefined}
      isLoading={isNativeLoading}
      jobs={visibleNativeJobs}
      more={moreNativeJobs}
      locales={locales}
      newJobIds={newJobIds}
      now={now}
      numbersOf={numbersOf}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderJobLink={renderJobLink}
      {...sorting}
      downloadNotice={download.notice}
      resetKey={resetKey}
      selection={nativeSelection}
      title={nativeJobsTitle}
      description={intl.formatMessage(jobsPageViewMessages.nativeJobsDescription)}
      view={listViewMode}
      fields={shownFields}
      notice={shownFields?.notice}
    />
  );
  const nativeSection =
    canEditJobs && pageStore ? (
      <WorkspaceJobActions
        organizationSlug={organizationSlug}
        selectedJobIds={pageStore.selectedJobIds}
        jobs={visibleNativeJobs}
        fields={shownFields?.fields}
        onSetField={shownFields?.setMany}
        onSelectAll={() => pageStore.setJobsSelected(visibleNativeJobIds, true)}
        onClearSelection={() => pageStore.clearSelectedJobs()}
        onJobsSettled={(changedJobIds) => pageStore.setJobsSelected(changedJobIds, false)}
      >
        {renderNativeSection}
      </WorkspaceJobActions>
    ) : (
      renderNativeSection()
    );
  const tmsSection = (
    <WorkspaceJobsSection
      buildJobDetailHref={buildDetailHref}
      nothingFound={nothingFound}
      fromTms
      error={tmsError ? renderError({ error: tmsError, organizationSlug }) : undefined}
      isLoading={isTmsLoading}
      jobs={visibleTmsJobs}
      locales={locales}
      newJobIds={newJobIds}
      now={now}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderJobLink={renderJobLink}
      {...sorting}
      downloadNotice={download.notice}
      resetKey={resetKey}
      title={tmsJobsTitle}
      description={intl.formatMessage(jobsPageViewMessages.tmsJobsDescription)}
      view={listViewMode}
    />
  );
  const pageTitle = projectId
    ? intl.formatMessage(jobsPageViewMessages.projectSectionLabel)
    : isPersonalWork
      ? intl.formatMessage(jobsPageViewMessages.pageTitleMyJobs)
      : intl.formatMessage(jobsPageViewMessages.pageTitleJobs);
  const renderToolbar = (lists?: JobToolbarViews) => (
    <JobToolbar
      title={pageTitle}
      views={lists}
      searchDraft={search}
      onSearchDraftChange={setSearch}
      statusFilter={selectedStatusFilter}
      onStatusFilterChange={handleStatusFilterChange}
      onClearFilters={() => handleClearFilters()}
      plan={shownPlan}
      savedViews={savedViews}
      showStatusFilter={
        pageStore?.showStatusFilter ?? (!isBoardView || selectedStatusFilter !== "all")
      }
      {...(pageStore && !isPersonalWork && !viewingTms
        ? {
            availableOnly: pageStore.availableOnly,
            onAvailableOnlyChange: (value: boolean) => pageStore.setAvailableOnly(value),
          }
        : {})}
      {...(pageStore && shownFields
        ? {
            fields: shownFields.fields,
            fieldFilters: pageStore.fieldFilters,
            onToggleFieldFilter: (fieldId: string, value: string) =>
              pageStore.toggleFieldFilter(fieldId, value),
            onClearFieldFilter: (fieldId: string) => pageStore.clearFieldFilter(fieldId),
          }
        : {})}
      controls={
        isPersonalWork ? null : (
          <JobListControls
            view={listViewMode}
            views={views}
            onViewChange={handleViewModeChange}
            fields={shownFields}
            showProject={!projectId}
            showNumbers={!viewingTms}
            download={download}
            isEmpty={
              viewingTms
                ? isTmsLoading || Boolean(tmsError) || visibleTmsJobs.length === 0
                : isNativeLoading || Boolean(nativeError) || visibleNativeJobs.length === 0
            }
          />
        )
      }
      actions={headerActions}
    />
  );
  const shownFigures = viewingTms ? figures?.tms : figures?.native;
  const jobsSection = (
    <SearchMatchProvider matcher={wordsMatcher(search)}>
      <Rows tagName="section" spacing="2u">
        {shownFigures ? <JobFigures {...shownFigures} now={now} /> : null}
        {isPersonalWork
          ? null
          : renderToolbar(
              showSourceTabs
                ? {
                    items: [
                      {
                        id: "native",
                        kind: "system",
                        label: intl.formatMessage(jobsPageViewMessages.native),
                      },
                      {
                        id: "tms",
                        kind: "system",
                        label: intl.formatMessage(jobsPageViewMessages.tms),
                      },
                    ],
                    selectedId: source,
                    onSelect: (next) => setSource(next === "tms" ? "tms" : "native"),
                  }
                : undefined,
            )}

        {isPersonalWork ? (
          <WorkspaceMyJobs
            assignedJobs={
              showTmsSection
                ? [...visibleAssignedNativeJobs, ...visibleTmsJobs]
                : visibleAssignedNativeJobs
            }
            availableJobs={availableNativeJobs}
            buildJobDetailHref={buildDetailHref}
            createdJobs={visibleCreatedNativeJobs}
            nothingFound={nothingFound}
            isAssignedLoading={isNativeLoading}
            isCreatedLoading={isNativeLoading}
            isTmsLoading={showTmsSection && isTmsLoading}
            nativeError={nativeError}
            now={now}
            onTabChange={pageStore ? (nextTab) => pageStore.setMyJobsTab(nextTab) : undefined}
            organizationSlug={organizationSlug}
            renderError={renderError}
            renderJobLink={renderJobLink}
            showCreatedTab={showCreatedByMe}
            tab={pageStore?.myJobsTab}
            tmsError={showTmsSection ? tmsError : undefined}
            renderToolbar={(tabs) =>
              renderToolbar({
                items: tabs?.views ?? [],
                selectedId: tabs?.selectedViewId ?? "",
                onSelect: (tab) => tabs?.onSelectView(tab),
              })
            }
          />
        ) : showNativeSection && !viewingTms ? (
          nativeSection
        ) : (
          tmsSection
        )}
        {shownFields?.dialogs}
      </Rows>
    </SearchMatchProvider>
  );

  if (projectId) {
    return <ProjectPageShell data-testid="page-project-jobs">{jobsSection}</ProjectPageShell>;
  }

  return (
    <PageShell data-testid={isPersonalWork ? "page-my-jobs" : "page-jobs"}>{jobsSection}</PageShell>
  );
});
