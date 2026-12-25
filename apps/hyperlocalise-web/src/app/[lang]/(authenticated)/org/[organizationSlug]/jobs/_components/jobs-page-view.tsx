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
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { ArrowDownIcon, KanbanIcon, ListIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Row } from "@/components/ui/layout/row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Title, TypographyP } from "@/components/ui/typography";

import {
  type JobRow,
  type JobsErrorRenderer,
  type JobsScope,
  type JobsStatusFilter,
  jobMatchesFilters,
} from "./job-row";
import { WorkspaceJobSelectionBar } from "./workspace-job-selection-bar";
import { JobBoard } from "@/packages/jobs/tracking-jobs/job-board";
import { JobList, type JobListSelection } from "@/packages/jobs/tracking-jobs/job-list";
import type { JobLinkRenderer } from "@/packages/jobs/tracking-jobs/tracked-job";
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
      <Button render={<a href={href} aria-label={ariaLabel} />} size="sm" width="content">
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

export function JobsPageErrorMessage({ error }: { error: unknown }) {
  const intl = useIntl();

  return (
    <>
      <TypographyP tone="critical" size="small" weight="medium">
        <FormattedMessage {...jobsPageViewMessages.loadErrorTitle} />
      </TypographyP>
      <Box paddingTop="0.5u">
        <TypographyP size="small" tone="subtle">
          {error instanceof Error
            ? error.message
            : intl.formatMessage(jobsPageViewMessages.loadErrorFallback)}
        </TypographyP>
      </Box>
    </>
  );
}

function JobsViewModeToggle({
  viewMode,
  onViewModeChange,
}: {
  viewMode: JobsViewMode;
  onViewModeChange: (viewMode: JobsViewMode) => void;
}) {
  const intl = useIntl();

  return (
    <ButtonGroup aria-label={intl.formatMessage(jobsPageViewMessages.viewModeAriaLabel)}>
      <Button
        type="button"
        variant={viewMode === "row" ? "default" : "outline"}

        onClick={() => onViewModeChange("row")}
      >
        <ListIcon />
        <FormattedMessage {...jobsPageViewMessages.viewModeRow} />
      </Button>
      <Button
        type="button"
        variant={viewMode === "kanban" ? "default" : "outline"}

        onClick={() => onViewModeChange("kanban")}
      >
        <KanbanIcon />
        <FormattedMessage {...jobsPageViewMessages.viewModeBoard} />
      </Button>
    </ButtonGroup>
  );
}

function JobsCollection({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  emptyLabel,
  isLoading,
  jobs,
  newJobIds,
  now,
  organizationSlug,
  projectId,
  renderJobLink,
  selection,
  viewMode,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  emptyLabel: string;
  isLoading: boolean;
  jobs: JobRow[];
  newJobIds?: ReadonlySet<string>;
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobLinkRenderer;
  selection?: JobListSelection;
  viewMode: JobsViewMode;
}) {
  const trackedJobs = useTrackedJobs(jobs, {
    buildJobDetailHref: buildDetailHref,
    organizationSlug,
    projectId,
  });

  if (viewMode === "kanban") {
    return (
      <JobBoard
        emptyLabel={emptyLabel}
        isLoading={isLoading}
        jobs={trackedJobs}
        newJobIds={newJobIds}
        now={now}
        renderJobLink={renderJobLink}
        showProject={!projectId}
      />
    );
  }

  return (
    <JobList
      emptyLabel={emptyLabel}
      isLoading={isLoading}
      jobs={trackedJobs}
      newJobIds={newJobIds}
      now={now}
      renderJobLink={renderJobLink}
      selection={selection}
      showProject={!projectId}
    />
  );
}

function JobsSectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <Rows spacing="0.5u">
      <TypographyP size="small" weight="medium" tone="content">
        {title}
      </TypographyP>
      {description ? (
        <TypographyP lineHeight="loose" size="small" tone="subtle">
          {description}
        </TypographyP>
      ) : null}
    </Rows>
  );
}

/** A jobs list that has no jobs at all, as opposed to none that match the filters. */
function JobsEmpty({ source }: { source: JobsSource }) {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="languages" />
        <EmptyTitle>
          <FormattedMessage
            {...(source === "tms"
              ? jobsPageViewMessages.emptyTmsTitle
              : jobsPageViewMessages.emptyTitle)}
          />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage
            {...(source === "tms"
              ? jobsPageViewMessages.emptyTmsDescription
              : jobsPageViewMessages.emptyDescription)}
          />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function JobsResourceSection({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  description,
  error,
  isFiltered,
  isLoading,
  jobs,
  newJobIds,
  now,
  organizationSlug,
  projectId,
  renderError,
  renderJobLink,
  selection,
  source = "native",
  title,
  selectionBar,
  viewMode,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  description?: string;
  error?: unknown;
  /** A search or filter narrows the list. */
  isFiltered: boolean;
  isLoading: boolean;
  jobs: JobRow[];
  newJobIds?: ReadonlySet<string>;
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderError: JobsErrorRenderer;
  renderJobLink: JobLinkRenderer;
  selection?: JobListSelection;
  source?: JobsSource;
  title: string;
  /** Shown under the list while jobs are selected. */
  selectionBar?: ReactNode;
  viewMode: JobsViewMode;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="1.5u">
      {viewMode === "kanban" ? (
        <JobsSectionHeader title={title} description={description} />
      ) : (
        <Row spacing="0" alignX="spaceBetween" alignY="center">
          <Title tagName="h2" typographyRole="card-title">
            <FormattedMessage {...jobsPageViewMessages.allJobs} />
          </Title>
          <Row
            tagName="span"
            spacing="0.5u"
            alignY="center"
            textSize="small"
            textTone="subtle"
            width="auto"
          >
            <ArrowDownIcon aria-hidden className="size-4" />
            <FormattedMessage {...jobsPageViewMessages.lastUpdated} />
          </Row>
        </Row>
      )}
      {error ? (
        <Box
          borderRadius="panel"
          border="standard"
          background="surface"
          paddingX="2u"
          paddingY="5u"
          textAlign="center"
        >
          {renderError({ error, organizationSlug })}
        </Box>
      ) : !isLoading && jobs.length === 0 && !isFiltered ? (
        <JobsEmpty source={source} />
      ) : (
        <JobsCollection
          buildJobDetailHref={buildDetailHref}
          emptyLabel={intl.formatMessage(jobsPageViewMessages.noMatches)}
          isLoading={isLoading}
          jobs={jobs}
          newJobIds={newJobIds}
          now={now}
          organizationSlug={organizationSlug}
          projectId={projectId}
          renderJobLink={renderJobLink}
          selection={selection}
          viewMode={viewMode}
        />
      )}
      {selectionBar}
    </Rows>
  );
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
  renderError = ({ error }) => <JobsPageErrorMessage error={error} />,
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
    <JobsResourceSection
      buildJobDetailHref={buildDetailHref}
      isFiltered={isFiltered}
      error={nativeError}
      isLoading={isNativeLoading}
      jobs={visibleNativeJobs}
      newJobIds={newJobIds}
      now={now}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderError={renderError}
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
      viewMode={listViewMode}
    />
  );
  const tmsSection = (
    <JobsResourceSection
      buildJobDetailHref={buildDetailHref}
      isFiltered={isFiltered}
      source="tms"
      error={tmsError}
      isLoading={isTmsLoading}
      jobs={visibleTmsJobs}
      newJobIds={newJobIds}
      now={now}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderError={renderError}
      renderJobLink={renderJobLink}
      title={tmsJobsTitle}
      description={intl.formatMessage(jobsPageViewMessages.tmsJobsDescription)}
      viewMode={listViewMode}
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
          projectId ? (
            <JobsViewModeToggle viewMode={viewMode} onViewModeChange={handleViewModeChange} />
          ) : null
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
