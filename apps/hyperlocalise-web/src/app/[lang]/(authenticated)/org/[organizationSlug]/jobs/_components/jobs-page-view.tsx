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
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import {
  formatJobFailureReason,
  readJobFailureDetails,
  shouldShowJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";
import { nativeJobSourceFileDisplayLabel } from "@/lib/projects/jobs/native-job-source-file-display";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import { JobsBulkActionBar } from "./jobs-bulk-action-bar";
import { JobsGroupedList, type JobsListSelection } from "./jobs-grouped-list";
import { jobsGroupedListMessages as listMessages } from "./jobs-grouped-list.messages";
import { JobsKanbanBoard } from "./jobs-kanban-board";
import { JobsListToolbar } from "./jobs-list-toolbar";
import type { JobsSource } from "./jobs-list-url-state";
import type { JobsPageStore } from "./jobs-page-store";
import {
  buildJobDetailHref,
  readJobsViewMode,
  writeJobsViewMode,
  type JobsViewMode,
} from "./jobs-view-helpers";
import { jobsPageViewMessages } from "./jobs-page-view.messages";
import { MyJobsView } from "./my-jobs-view";
import { formatLocaleList, getCrowdinTargetLocales } from "./provider-crowdin-job-display";

import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";
import {
  ProjectPageShell,
  ProjectSectionHeader,
} from "../../projects/[projectId]/_components/project-page-shell";

export type JobsScope = "all" | "personal";

export type ApiJob = {
  id: string;
  projectId: string | null;
  createdByUserId: string | null;
  ownerUserId?: string | null;
  assigneeType?: "user" | "agent" | null;
  kind: "translation" | "research" | "review" | "proofread" | "sync" | "asset_management";
  type: "string" | "file" | "keys" | null;
  status: "queued" | "running" | "succeeded" | "failed" | "waiting_for_review" | "cancelled";
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  workflowRunId: string | null;
  lastError: string | null;
  inputPayload: unknown;
  outcomeKind: string | null;
  outcomePayload: unknown;
  reviewCriteria: string | null;
  reviewTargetLocale: string | null;
  syncConnectorKind: string | null;
  syncDirection: string | null;
  assetType: string | null;
  assetOperation: string | null;
  externalProviderKind: string | null;
  externalJobId?: string | null;
  externalTaskId: string | null;
  externalStatus: string | null;
  externalTitle: string | null;
  externalDueDate: string | null;
  dueAt?: string | null;
  externalTargetLocales: string[] | null;
  externalAssignedUsers: string[] | null;
  externalSyncState: string | null;
  sourceFilename?: string | null;
  sourcePath?: string | null;
};

export type JobRow = ApiJob & {
  projectName: string | null;
};

export const jobsStatusOptions = [
  "all",
  "queued",
  "running",
  "succeeded",
  "failed",
  "waiting_for_review",
  "cancelled",
] as const;

export type JobsStatusFilter = (typeof jobsStatusOptions)[number];

/**
 * `quiet` is a low-emphasis editor link for finished or background work, so the rows that need
 * someone keep the only primary buttons.
 */
type JobLinkKind = "title" | "card" | "details" | "content-editor" | "quiet";

export type JobsLinkRenderer = (props: {
  href: string;
  kind: JobLinkKind;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) => ReactNode;

export type JobsErrorRenderer = (props: { error: unknown; organizationSlug: string }) => ReactNode;

const jobStatusLabels = {
  queued: "Queued",
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
  waiting_for_review: "Waiting for review",
  cancelled: "Cancelled",
} as const satisfies Record<ApiJob["status"], string>;

export function formatJobStatusLabel(status: ApiJob["status"]) {
  return jobStatusLabels[status];
}

const RELATIVE_TIME_FORMATTER = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export function formatRelativeTime(value: string | null, now = Date.now()) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const deltaSeconds = Math.round((date.getTime() - now) / 1000);
  const absoluteSeconds = Math.abs(deltaSeconds);
  if (absoluteSeconds < 60) return RELATIVE_TIME_FORMATTER.format(deltaSeconds, "second");
  if (absoluteSeconds < 3_600)
    return RELATIVE_TIME_FORMATTER.format(Math.round(deltaSeconds / 60), "minute");
  if (absoluteSeconds < 86_400)
    return RELATIVE_TIME_FORMATTER.format(Math.round(deltaSeconds / 3_600), "hour");
  if (absoluteSeconds < 2_592_000)
    return RELATIVE_TIME_FORMATTER.format(Math.round(deltaSeconds / 86_400), "day");
  if (absoluteSeconds < 31_536_000)
    return RELATIVE_TIME_FORMATTER.format(Math.round(deltaSeconds / 2_592_000), "month");
  return RELATIVE_TIME_FORMATTER.format(Math.round(deltaSeconds / 31_536_000), "year");
}

export function sourceLabel(job: ApiJob) {
  return getTmsProviderBranding(job.externalProviderKind).name;
}

export function JobSourceLabel({ job, compact = false }: { job: ApiJob; compact?: boolean }) {
  const { name } = getTmsProviderBranding(job.externalProviderKind);

  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2">
      <TmsProviderBrandMark providerKind={job.externalProviderKind} compact={compact} />
      <span className={cn("truncate font-medium text-foreground", compact ? "text-xs" : "text-sm")}>
        {name}
      </span>
    </span>
  );
}

function targetLocales(job: ApiJob) {
  if (job.externalTargetLocales?.length) return job.externalTargetLocales.join(", ");
  if (job.reviewTargetLocale) return job.reviewTargetLocale;
  const nativeTargetLocales = getInputPayloadStringArray(job, "targetLocales");
  if (nativeTargetLocales.length > 0) return nativeTargetLocales.join(", ");
  return "—";
}

function assignees(job: ApiJob, intl?: IntlShape) {
  if (job.externalAssignedUsers?.length) return job.externalAssignedUsers.join(", ");
  if (job.assigneeType === "agent") {
    return intl ? intl.formatMessage(jobsPageViewMessages.assigneeAgent) : "Agent";
  }
  return "—";
}

function formatJobName(value: string) {
  return value.slice(0, 72);
}

function getInputPayloadString(job: ApiJob, key: string) {
  if (typeof job.inputPayload !== "object" || !job.inputPayload || !(key in job.inputPayload)) {
    return null;
  }
  const value = (job.inputPayload as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function getInputPayloadStringArray(job: ApiJob, key: string) {
  if (typeof job.inputPayload !== "object" || !job.inputPayload || !(key in job.inputPayload)) {
    return [];
  }
  const value = (job.inputPayload as Record<string, unknown>)[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];
}

export function getJobName(job: ApiJob, intl?: IntlShape) {
  if (job.externalTitle) return formatJobName(job.externalTitle);
  const metadataTitle =
    typeof job.inputPayload === "object" &&
    job.inputPayload &&
    "metadata" in job.inputPayload &&
    typeof (job.inputPayload as { metadata?: unknown }).metadata === "object" &&
    (job.inputPayload as { metadata?: { title?: unknown } }).metadata &&
    typeof (job.inputPayload as { metadata: { title?: unknown } }).metadata.title === "string"
      ? (job.inputPayload as { metadata: { title: string } }).metadata.title
      : null;
  if (metadataTitle) return formatJobName(metadataTitle);
  if (job.kind === "review" && job.reviewCriteria) {
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.reviewJobName, { criteria: job.reviewCriteria })
        : `Review: ${job.reviewCriteria}`,
    );
  }
  if (job.kind === "sync" && job.syncConnectorKind) {
    const direction =
      job.syncDirection ??
      (intl ? intl.formatMessage(jobsPageViewMessages.syncDirectionFallback) : "sync");
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.syncJobName, {
            direction,
            connector: job.syncConnectorKind,
          })
        : `${direction} ${job.syncConnectorKind}`,
    );
  }
  if (job.kind === "asset_management" && job.assetType) {
    const operation =
      job.assetOperation ??
      (intl ? intl.formatMessage(jobsPageViewMessages.assetOperationFallback) : "manage");
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.assetJobName, {
            operation,
            assetType: job.assetType,
          })
        : `${operation} ${job.assetType}`,
    );
  }
  const researchScope = getInputPayloadString(job, "scope");
  if (job.kind === "research" && researchScope) {
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.researchJobName, { scope: researchScope })
        : `Research: ${researchScope}`,
    );
  }
  const sourceText = getInputPayloadString(job, "sourceText");
  if (sourceText) return formatJobName(sourceText);
  const sourceFileLabel = nativeJobSourceFileDisplayLabel({
    inputPayload: job.inputPayload,
    sourceFilename: job.sourceFilename,
    sourcePath: job.sourcePath,
  });
  if (sourceFileLabel) return formatJobName(sourceFileLabel);
  return job.id;
}

const jobKindMessages = {
  translation: jobsPageViewMessages.kindTranslation,
  research: jobsPageViewMessages.kindResearch,
  review: jobsPageViewMessages.kindReview,
  proofread: jobsPageViewMessages.kindProofread,
  sync: jobsPageViewMessages.kindSync,
  asset_management: jobsPageViewMessages.kindAssetManagement,
} as const;

export function formatJobKind(job: ApiJob, intl?: IntlShape) {
  if (intl) {
    if (job.kind === "translation" && job.type) {
      return intl.formatMessage(jobsPageViewMessages.kindTranslationWithType, { type: job.type });
    }
    return intl.formatMessage(jobKindMessages[job.kind]);
  }
  if (job.kind === "translation" && job.type) return `${job.kind.replace("_", " ")} · ${job.type}`;
  return job.kind.replace("_", " ");
}

function jobMatchesFilters(job: JobRow, input: { search: string; statusFilter: JobsStatusFilter }) {
  const matchesStatus = input.statusFilter === "all" || job.status === input.statusFilter;
  const matchesSearch =
    !input.search ||
    [
      getJobName(job),
      job.projectName,
      job.id,
      job.kind,
      job.externalProviderKind,
      job.externalStatus,
      job.lastError,
      targetLocales(job),
      assignees(job),
      // The name may come from a title, so the file name is searched on its own too.
      nativeJobSourceFileDisplayLabel({
        inputPayload: job.inputPayload,
        sourceFilename: job.sourceFilename,
        sourcePath: job.sourcePath,
      }),
    ]
      .join(" ")
      .toLowerCase()
      .includes(input.search);
  return matchesStatus && matchesSearch;
}

export function getJobTargetLocaleIds(job: ApiJob) {
  const fallbackTargetLocales = job.externalTargetLocales?.length
    ? job.externalTargetLocales
    : job.reviewTargetLocale
      ? [job.reviewTargetLocale]
      : getInputPayloadStringArray(job, "targetLocales");
  return getCrowdinTargetLocales(null, fallbackTargetLocales);
}

export function taskDetailSummary(job: ApiJob, intl?: IntlShape) {
  const locales = formatLocaleList(getJobTargetLocaleIds(job));
  const people = assignees(job, intl);
  const assignmentSummary =
    locales === "—" && people === "—"
      ? intl
        ? intl.formatMessage(jobsPageViewMessages.noLocalesOrAssignees)
        : "No locales or assignees"
      : locales === "—"
        ? people
        : people === "—"
          ? locales
          : `${locales} · ${people}`;
  const failure = readJobFailureDetails(job);
  const failureParts = shouldShowJobFailureDetails(job, failure)
    ? [
        failure.reason ? formatJobFailureReason(failure.reason) : null,
        failure.failedLocales.length > 0
          ? intl
            ? intl.formatMessage(jobsPageViewMessages.unfinishedLocales, {
                locales: failure.failedLocales.join(", "),
              })
            : `Unfinished: ${failure.failedLocales.join(", ")}`
          : null,
      ].filter((part): part is string => Boolean(part))
    : [];
  if (failureParts.length === 0) {
    return assignmentSummary;
  }
  if (locales === "—" && people === "—") {
    return failureParts.join(" · ");
  }
  return `${assignmentSummary} · ${failureParts.join(" · ")}`;
}

function defaultRenderJobLink({
  href,
  kind,
  children,
  className,
  ariaLabel,
}: Parameters<JobsLinkRenderer>[0]) {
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
        nativeButton={false}
        render={<a href={href} />}
        variant="ghost"
        className="-mx-2 h-auto max-w-full min-w-0 justify-start px-2 py-1 text-left hover:bg-muted"
      >
        {children}
      </Button>
    );
  }

  if (kind === "content-editor") {
    return (
      <Button
        nativeButton={false}
        render={<a href={href} aria-label={ariaLabel} />}
        size="sm"
        className={cn("w-fit", className)}
      >
        <TranslateIcon />
        {children}
      </Button>
    );
  }

  if (kind === "quiet") {
    return (
      <Button
        nativeButton={false}
        render={<a href={href} aria-label={ariaLabel} />}
        variant="ghost"
        size="sm"
        className={cn("w-fit text-muted-foreground", className)}
      >
        <TranslateIcon />
        {children}
      </Button>
    );
  }

  return (
    <Button
      nativeButton={false}
      render={<a href={href} />}
      variant="outline"
      size="sm"
      className="w-fit"
    >
      {children}
    </Button>
  );
}

export function JobsPageErrorMessage({ error }: { error: unknown }) {
  const intl = useIntl();

  return (
    <>
      <TypographyP className="text-destructive" size="small" weight="medium">
        <FormattedMessage {...jobsPageViewMessages.loadErrorTitle} />
      </TypographyP>
      <TypographyP className="mt-1" size="small" tone="subtle">
        {error instanceof Error
          ? error.message
          : intl.formatMessage(jobsPageViewMessages.loadErrorFallback)}
      </TypographyP>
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
        size="sm"
        className="h-9"
        onClick={() => onViewModeChange("row")}
      >
        <ListIcon />
        <FormattedMessage {...jobsPageViewMessages.viewModeRow} />
      </Button>
      <Button
        type="button"
        variant={viewMode === "kanban" ? "default" : "outline"}
        size="sm"
        className="h-9"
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
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderJobLink: JobsLinkRenderer;
  selection?: JobsListSelection;
  viewMode: JobsViewMode;
}) {
  if (viewMode === "kanban") {
    return (
      <JobsKanbanBoard
        buildJobDetailHref={buildDetailHref}
        emptyLabel={emptyLabel}
        isLoading={isLoading}
        jobs={jobs}
        now={now}
        organizationSlug={organizationSlug}
        projectId={projectId}
        renderJobLink={renderJobLink}
      />
    );
  }

  return (
    <JobsGroupedList
      buildJobDetailHref={buildDetailHref}
      emptyLabel={emptyLabel}
      isLoading={isLoading}
      jobs={jobs}
      now={now}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderJobLink={renderJobLink}
      selection={selection}
    />
  );
}

function JobsSectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="space-y-1">
      <TypographyP size="small" weight="medium" tone="content">
        {title}
      </TypographyP>
      {description ? (
        <TypographyP className="leading-6" size="small" tone="subtle">
          {description}
        </TypographyP>
      ) : null}
    </div>
  );
}

function JobsResourceSection({
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  description,
  emptyLabel,
  error,
  isLoading,
  jobs,
  now,
  organizationSlug,
  projectId,
  renderError,
  renderJobLink,
  selection,
  title,
  toolbar,
  viewMode,
}: {
  buildJobDetailHref?: typeof buildJobDetailHref;
  description?: string;
  emptyLabel: string;
  error?: unknown;
  isLoading: boolean;
  jobs: JobRow[];
  now?: number;
  organizationSlug: string;
  projectId?: string;
  renderError: JobsErrorRenderer;
  renderJobLink: JobsLinkRenderer;
  selection?: JobsListSelection;
  title: string;
  /** Shown between the header and the list, such as the bar for selected jobs. */
  toolbar?: ReactNode;
  viewMode: JobsViewMode;
}) {
  return (
    <div className="space-y-3">
      {viewMode === "kanban" ? (
        <JobsSectionHeader title={title} description={description} />
      ) : (
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">
            <FormattedMessage {...listMessages.allJobs} />
          </h2>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <ArrowDownIcon aria-hidden className="size-4" />
            <FormattedMessage {...listMessages.lastUpdated} />
          </span>
        </div>
      )}
      {toolbar}
      {error ? (
        <div className="rounded-xl border bg-card px-4 py-10 text-center">
          {renderError({ error, organizationSlug })}
        </div>
      ) : (
        <JobsCollection
          buildJobDetailHref={buildDetailHref}
          emptyLabel={emptyLabel}
          isLoading={isLoading}
          jobs={jobs}
          now={now}
          organizationSlug={organizationSlug}
          projectId={projectId}
          renderJobLink={renderJobLink}
          selection={selection}
          viewMode={viewMode}
        />
      )}
    </div>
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
  now,
  onClearFilters,
  onSearchDraftChange,
  onStatusFilterChange,
  pageStore,
  organizationSlug,
  projectId,
  renderError = ({ error }) => <JobsPageErrorMessage error={error} />,
  renderJobLink = defaultRenderJobLink,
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
  now?: number;
  onClearFilters?: () => void;
  onSearchDraftChange?: (value: string) => void;
  onStatusFilterChange?: (statusFilter: JobsStatusFilter) => void;
  pageStore?: JobsPageStore;
  organizationSlug: string;
  projectId?: string;
  renderError?: JobsErrorRenderer;
  renderJobLink?: JobsLinkRenderer;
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

  const filterJobs = (jobs: JobRow[]) => {
    const normalizedSearch = search.trim().toLowerCase();
    return jobs.filter((job) => jobMatchesFilters(job, { search: normalizedSearch, statusFilter }));
  };

  const visibleNativeJobs = useMemo(
    () => filterJobs(nativeJobs),
    [nativeJobs, search, statusFilter],
  );
  const visibleTmsJobs = useMemo(() => filterJobs(tmsJobs), [tmsJobs, search, statusFilter]);
  const visibleAssignedNativeJobs = useMemo(
    () => filterJobs(assignedNativeJobs),
    [assignedNativeJobs, search, statusFilter],
  );
  const visibleCreatedNativeJobs = useMemo(
    () => filterJobs(createdNativeJobs),
    [createdNativeJobs, search, statusFilter],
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
  const nativeSelection = useMemo<JobsListSelection | undefined>(() => {
    if (!isBulkSelectionEnabled || !pageStore || !selectedJobIds) return undefined;
    const selected = new Set(selectedJobIds);
    return {
      isSelected: (jobId) => selected.has(jobId),
      onToggle: (jobId) => pageStore.toggleJobSelected(jobId),
      onSetMany: (jobIds, selected) => pageStore.setJobsSelected(jobIds, selected),
    };
  }, [isBulkSelectionEnabled, pageStore, selectedJobIds]);

  const nativeEmptyLabel = projectId
    ? intl.formatMessage(jobsPageViewMessages.emptyNativeProject)
    : scope === "personal"
      ? intl.formatMessage(jobsPageViewMessages.emptyNativePersonal)
      : intl.formatMessage(jobsPageViewMessages.emptyNativeWorkspace);
  const tmsEmptyLabel = projectId
    ? intl.formatMessage(jobsPageViewMessages.emptyTmsProject)
    : scope === "personal"
      ? intl.formatMessage(jobsPageViewMessages.emptyTmsPersonal)
      : intl.formatMessage(jobsPageViewMessages.emptyTmsWorkspace);
  const nativeJobsTitle = intl.formatMessage(jobsPageViewMessages.nativeJobsTitle);
  const tmsJobsTitle = intl.formatMessage(jobsPageViewMessages.tmsJobsTitle);

  const nativeSection = (
    <JobsResourceSection
      buildJobDetailHref={buildDetailHref}
      emptyLabel={nativeEmptyLabel}
      error={nativeError}
      isLoading={isNativeLoading}
      jobs={visibleNativeJobs}
      now={now}
      organizationSlug={organizationSlug}
      projectId={projectId}
      renderError={renderError}
      renderJobLink={renderJobLink}
      selection={nativeSelection}
      title={nativeJobsTitle}
      toolbar={
        nativeSelection && pageStore ? (
          <JobsBulkActionBar
            organizationSlug={organizationSlug}
            selectedJobIds={pageStore.selectedJobIds}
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
      emptyLabel={tmsEmptyLabel}
      error={tmsError}
      isLoading={isTmsLoading}
      jobs={visibleTmsJobs}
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
    <section className="space-y-8">
      <JobsListToolbar
        searchDraft={search}
        onSearchDraftChange={setSearch}
        statusFilter={selectedStatusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        onClearFilters={handleClearFilters}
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
        <MyJobsView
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
          className="gap-4"
        >
          <TabsList variant="line" aria-label={intl.formatMessage(listMessages.source)}>
            <TabsTrigger value="native">
              <FormattedMessage {...listMessages.native} />
            </TabsTrigger>
            <TabsTrigger value="tms">
              <FormattedMessage {...listMessages.tms} />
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
    </section>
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
    <WorkspacePageShell data-testid={isPersonalWork ? "page-my-jobs" : "page-jobs"}>
      <PageHeader
        title={
          isPersonalWork
            ? intl.formatMessage(jobsPageViewMessages.pageTitleMyJobs)
            : intl.formatMessage(jobsPageViewMessages.pageTitleJobs)
        }
        actions={headerActions}
      />
      {jobsSection}
    </WorkspacePageShell>
  );
});
