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
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { observer } from "mobx-react-lite";
import { TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  type JobRow,
  type JobsErrorRenderer,
  type JobsScope,
  type JobsStatusFilter,
  jobMatchesFilters,
} from "./job-row";
import { WorkspaceJobSelectionBar } from "./workspace-job-selection-bar";
import type { JobListSelection } from "@/packages/jobs/tracking-jobs/job-list";
import type { JobLinkRenderer } from "@/packages/jobs/tracking-jobs/tracked-job";
import { JobsLoadError, JobsSection } from "@/packages/jobs/tracking-jobs/jobs-section";
import { JobsViewSwitch } from "@/packages/jobs/tracking-jobs/jobs-view-switch";
import { JobToolbar } from "@/packages/jobs/tracking-jobs/job-toolbar";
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
import { useTrackedJobs } from "./use-tracked-jobs";

import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import {
  ProjectPageShell,
  ProjectSectionHeader,
} from "../../projects/[projectId]/_components/project-page-shell";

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

  if (kind === "content-editor") {
    return (
      <Button
        render={<a href={href} aria-label={ariaLabel} />}
        variant="outline"
        size="sm"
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
  organizationSlug,
  projectId,
  ...section
}: Omit<ComponentProps<typeof JobsSection>, "jobs" | "showProject"> & {
  buildJobDetailHref: typeof buildJobDetailHref;
  jobs: JobRow[];
  organizationSlug: string;
  projectId?: string;
}) {
  const trackedJobs = useTrackedJobs(jobs, {
    buildJobDetailHref: buildDetailHref,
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
  hasActiveTmsConnection = false,
  headerActions,
  initialSearch = "",
  initialStatusFilter = "all",
  isNativeLoading,
  isProviderProjectScope = false,
  isTmsLoading = false,
  locales,
  nativeError,
  nativeJobs,
  newJobIds,
  now,
  onClearFilters,
  onSearchDraftChange,
  onStatusFilterChange,
  pageStore,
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
  hasActiveTmsConnection?: boolean;
  headerActions?: ReactNode;
  initialSearch?: string;
  initialStatusFilter?: JobsStatusFilter;
  isNativeLoading: boolean;
  isProviderProjectScope?: boolean;
  isTmsLoading?: boolean;
  /** The project's languages, for the picture when there are no jobs. */
  locales?: readonly string[];
  nativeError?: unknown;
  nativeJobs: JobRow[];
  /** Jobs just created here, which flash once. */
  newJobIds?: ReadonlySet<string>;
  now?: number;
  onClearFilters?: () => void;
  onSearchDraftChange?: (value: string) => void;
  onStatusFilterChange?: (statusFilter: JobsStatusFilter) => void;
  pageStore?: JobsPageStore;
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
  const listViewMode = projectId ? viewMode : "row";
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

  const handleClearFilters = () => {
    if (pageStore) {
      pageStore.clearFilters();
      return;
    }
    if (onClearFilters) {
      onClearFilters();
      return;
    }
    setSearch("");
    handleStatusFilterChange("all");
  };

  const filterJobs = useCallback(
    (jobs: JobRow[]) => {
      const normalizedSearch = search.trim().toLowerCase();
      return jobs.filter((job) =>
        jobMatchesFilters(job, { search: normalizedSearch, statusFilter }),
      );
    },
    [search, statusFilter],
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

  const isPersonalWork = scope === "personal";
  const showNativeSection = !isProviderProjectScope;
  const showTmsSection = isProviderProjectScope || (!projectId && hasActiveTmsConnection);

  const showSourceTabs = !isPersonalWork && showNativeSection && showTmsSection;
  const [localSource, setLocalSource] = useState<JobsSource>("native");
  const source = pageStore?.jobSource ?? localSource;
  const setSource = (next: JobsSource) => {
    if (pageStore) pageStore.setJobSource(next);
    else setLocalSource(next);
  };
  const viewingTms = isProviderProjectScope || (showSourceTabs && source === "tms");

  const isBulkSelectionEnabled = Boolean(
    pageStore && canManageJobs && !isPersonalWork && !viewingTms && listViewMode === "row",
  );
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
    search.trim() !== "" || statusFilter !== "all" || (pageStore?.availableOnly ?? false);
  const nativeJobsTitle = intl.formatMessage(jobsPageViewMessages.nativeJobsTitle);
  const tmsJobsTitle = intl.formatMessage(jobsPageViewMessages.tmsJobsTitle);

  const nativeSection = (
    <WorkspaceJobsSection
      buildJobDetailHref={buildDetailHref}
      isFiltered={isFiltered}
      error={nativeError ? renderError({ error: nativeError, organizationSlug }) : undefined}
      isLoading={isNativeLoading}
      jobs={visibleNativeJobs}
      locales={locales}
      newJobIds={newJobIds}
      now={now}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderJobLink={renderJobLink}
      selection={nativeSelection}
      title={nativeJobsTitle}
      selectionBar={
        nativeSelection && pageStore ? (
          <WorkspaceJobSelectionBar
            organizationSlug={organizationSlug}
            selectedJobIds={pageStore.selectedJobIds}
            jobs={visibleNativeJobs}
            onSelectAll={() => pageStore.setJobsSelected(visibleNativeJobIds, true)}
            onClearSelection={() => pageStore.clearSelectedJobs()}
            onJobsSettled={(changedJobIds) => pageStore.setJobsSelected(changedJobIds, false)}
          />
        ) : null
      }
      description={intl.formatMessage(jobsPageViewMessages.nativeJobsDescription)}
      view={listViewMode}
    />
  );
  const tmsSection = (
    <WorkspaceJobsSection
      buildJobDetailHref={buildDetailHref}
      isFiltered={isFiltered}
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
      title={tmsJobsTitle}
      description={intl.formatMessage(jobsPageViewMessages.tmsJobsDescription)}
      view={listViewMode}
    />
  );
  const jobsSection = (
    <Rows tagName="section" spacing="4u">
      <JobToolbar
        searchDraft={search}
        onSearchDraftChange={setSearch}
        statusFilter={selectedStatusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        onClearFilters={handleClearFilters}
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
        trailing={
          projectId ? <JobsViewSwitch view={viewMode} onViewChange={handleViewModeChange} /> : null
        }
      />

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
          hasFilters={search.trim() !== "" || statusFilter !== "all"}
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
        />
      ) : showSourceTabs ? (
        <Tabs
          value={source}
          onValueChange={(value) => setSource(value === "tms" ? "tms" : "native")}
          spacing="2u"
        >
          <TabsList variant="line" aria-label={intl.formatMessage(jobsPageViewMessages.source)}>
            <TabsTrigger value="native">
              <FormattedMessage {...jobsPageViewMessages.native} />
            </TabsTrigger>
            <TabsTrigger value="tms">
              <FormattedMessage {...jobsPageViewMessages.tms} />
            </TabsTrigger>
          </TabsList>
          <TabsContent value="native">{nativeSection}</TabsContent>
          <TabsContent value="tms">{tmsSection}</TabsContent>
        </Tabs>
      ) : showNativeSection ? (
        nativeSection
      ) : (
        tmsSection
      )}
    </Rows>
  );

  if (projectId) {
    return (
      <ProjectPageShell data-testid="page-project-jobs">
        <ProjectSectionHeader
          section={intl.formatMessage(jobsPageViewMessages.projectSectionLabel)}
          actions={headerActions}
        />
        {jobsSection}
      </ProjectPageShell>
    );
  }

  return (
    <PageShell data-testid={isPersonalWork ? "page-my-jobs" : "page-jobs"}>
      <PageHeader
        title={
          isPersonalWork
            ? intl.formatMessage(jobsPageViewMessages.pageTitleMyJobs)
            : intl.formatMessage(jobsPageViewMessages.pageTitleJobs)
        }
        actions={headerActions}
      />
      {jobsSection}
    </PageShell>
  );
});
