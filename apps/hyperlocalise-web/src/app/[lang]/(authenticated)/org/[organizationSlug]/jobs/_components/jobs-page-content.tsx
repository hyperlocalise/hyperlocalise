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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import type { JobFiguresData } from "@/packages/jobs/tracking-jobs/job-figures";
import { useOpenCreateFromUrl } from "@/hooks/use-open-create-from-url";
import { useNow } from "@/hooks/use-now";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRouter } from "next/navigation";
import { hashKey, useQuery } from "@tanstack/react-query";
import { CaretDownIcon, PlusIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFieldTable } from "@/components/custom-fields/use-field-table";
import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { GoSvcJobApi } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { contentEditorNewTaskParam } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type { GoSvcTmsApi } from "@/lib/go-svc/go-svc-tms-api";
import { loadingError } from "@/lib/loading-error";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";
import { loadTmsLiveList } from "@/lib/providers/jobs/tms-provider-list-fetch";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";
import {
  hasJobPlanFilter,
  jobMatchesPlan,
  type JobPlanFilter,
} from "@/packages/jobs/tracking-jobs/job-plan-filter";
import type { JobLinkRenderer } from "@/packages/jobs/tracking-jobs/tracked-job";

import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";
import { useProjectPageQuery } from "../../projects/[projectId]/_components/project-page-shell";

import { WorkspaceNewJobDialog } from "./workspace-new-job-dialog";
import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import {
  type JobRow,
  type JobsErrorRenderer,
  type JobsScope,
  type JobsStatusFilter,
  getJobTargetLocaleIds,
} from "./job-row";
import { JOB_LIST_TABLE_ID } from "@/packages/jobs/tracking-jobs/job-list";
import { useJobListLayout } from "@/packages/jobs/tracking-jobs/job-list";
import { showsJobNumbers } from "@/packages/jobs/tracking-jobs/job-number-columns";
import { isJobSortColumn } from "@/packages/jobs/tracking-jobs/job-sort";
import { JobsLoadError } from "@/packages/jobs/tracking-jobs/jobs-section";
import { JobsPageView } from "./jobs-page-view";
import { jobsPageContentMessages } from "./jobs-page-content.messages";
import { jobsListViewFormat, jobsSavedViewList } from "./jobs-list-url-state";
import { jobDueDate } from "./jobs-view-helpers";
import { readEveryJob, readEveryJobNumbers } from "./read-every-job";
import { useJobNumbers } from "./use-job-numbers";
import { useJobPlanFilters } from "./use-job-plan-filters";
import { useJobsListUrlState } from "./use-jobs-list-url-state";
import {
  fetchMyNativeJobs,
  fetchNativeWorkspaceJobs,
  fetchTmsWorkspaceJobs,
  nativeJobsQueryKey as buildNativeJobsQueryKey,
  tmsJobsQueryKey as buildTmsJobsQueryKey,
  toJobRows,
  toNativeJobRows,
  fetchUnfinishedJobs,
  NATIVE_JOBS_LIMIT,
  fieldQueryParams,
  sameJobsInAnotherOrder,
  planQueryParams,
  type JobFieldQuery,
  type JobPlanQuery,
  type JobListResponse,
} from "./workspace-jobs-query";
import { WorkspaceMyAvailability } from "./workspace-my-availability";

function renderProductionJobLink({
  href,
  kind,
  children,
  className,
  ariaLabel,
}: Parameters<JobLinkRenderer>[0]) {
  if (kind === "card") {
    return (
      <OrgNavLink href={href} className={className} aria-label={ariaLabel}>
        {children}
      </OrgNavLink>
    );
  }

  if (kind === "menu") return <OrgNavLink href={href} />;

  if (kind === "title") {
    return (
      <Button
        render={<OrgNavLink href={href} />}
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
        render={<OrgNavLink href={href} aria-label={ariaLabel} />}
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
        render={<OrgNavLink href={href} aria-label={ariaLabel} />}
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
        render={<OrgNavLink href={href} aria-label={ariaLabel} />}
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
    <Button render={<OrgNavLink href={href} />} variant="outline" size="sm" width="content">
      {children}
    </Button>
  );
}

const renderProductionJobsError: JobsErrorRenderer = ({ error, organizationSlug }) => {
  if (isTmsUserConnectionRequiredError(error)) {
    return (
      <TmsUserConnectionErrorPanel
        organizationSlug={organizationSlug}
        resource="jobs"
        error={error}
      />
    );
  }

  return <JobsLoadError error={error} />;
};

function filterJobsByStatus(jobs: JobRow[], statusFilter: JobsStatusFilter): JobRow[] {
  if (statusFilter === "all") {
    return jobs;
  }

  return jobs.filter((job) => job.status === statusFilter);
}

/** The service filters our own jobs. A TMS lists its jobs without a filter. */
function filterTmsJobsByPlan(jobs: JobRow[], plan: JobPlanFilter, now: number, timeZone: string) {
  if (!hasJobPlanFilter(plan)) return jobs;
  return jobs.filter((job) =>
    jobMatchesPlan(
      { locales: getJobTargetLocaleIds(job), dueDate: jobDueDate(job), status: job.status },
      plan,
      now,
      timeZone,
    ),
  );
}

async function fetchNativeProjectJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  projectId: string,
  statusFilter: JobsStatusFilter,
  relationship?: "available",
  fields?: JobFieldQuery,
  plan?: JobPlanQuery,
  after?: string,
) {
  const body = await jobApi.listProject<JobListResponse>(organizationSlug, projectId, {
    ...plan,
    ...(after === undefined ? {} : { after }),
    limit: 100,
    ...fieldQueryParams(fields),
    ...(relationship ? { relationship } : {}),
    ...(statusFilter === "all" ? {} : { status: statusFilter }),
  });
  return body.jobs;
}

async function fetchTmsProjectJobs(
  tmsApi: GoSvcTmsApi,
  organizationSlug: string,
  projectId: string,
  loadTmsJobsFailedMessage: string,
  mine = false,
) {
  return loadTmsLiveList(
    async () =>
      (await tmsApi.listProjectJobs<JobListResponse>(organizationSlug, projectId, { mine })).jobs,
    loadTmsJobsFailedMessage,
  );
}

export const JobsPageContent = observer(function JobsPageContent({
  organizationSlug,
  scope = "all",
  projectId,
}: {
  organizationSlug: string;
  scope?: JobsScope;
  projectId?: string;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  // A vendor has only the Assigned list: the other lists are closed to them, so not asked for.
  const session = useOptionalAppShellSession();
  const isVendor = session?.isVendor ?? false;
  const canManageJobs = (session?.canManageJobs ?? false) && !isVendor;
  const pageStore = useJobsListUrlState(projectId);
  const statusFilter = pageStore.statusFilter;
  const listKind = projectId ? "project" : scope === "personal" ? "personal" : "workspace";
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: jobsSavedViewList(listKind),
    format: jobsListViewFormat(listKind),
    state: pageStore.shownState,
    onOpen: (state) => pageStore.openView(state),
    // My jobs has cards, not columns.
    tableId: listKind === "personal" ? undefined : JOB_LIST_TABLE_ID,
  });
  const parsedProviderProject = projectId ? parseProviderProjectId(projectId) : null;
  const isProviderProjectScope = Boolean(parsedProviderProject);
  const externalTmsEnabled = useExternalTmsEnabled();
  const activeTmsProviderQuery = useActiveTmsProvider(organizationSlug);
  const hasActiveTmsConnection = Boolean(activeTmsProviderQuery.data);
  const projectQuery = useProjectPageQuery(organizationSlug, projectId ?? "", {
    enabled: Boolean(projectId),
  });
  const loadTmsJobsFailedMessage = intl.formatMessage(jobsPageContentMessages.loadTmsJobsFailed);

  // Available to me: only tasks nobody has yet that the person may claim.
  const availableOnly = scope !== "personal" && pageStore.availableOnly;
  const fieldTable = useFieldTable({
    organizationSlug,
    target: "job",
    view: pageStore.tableView,
    onViewChange: (change) => pageStore.setTableView(change),
  });
  // A filter by a field that is gone would hide every job, with no way to see why.
  const knownField = (fieldId: string) =>
    fieldTable.customFields.query.isError || fieldTable.fields.some(({ id }) => id === fieldId);
  const { sort } = pageStore.tableView;
  const sortsByColumn = isJobSortColumn(sort?.fieldId);
  // Only the table shows a sort by a field, and the board has an order of its own.
  const showsSort = pageStore.viewMode === "table" || (sortsByColumn && !pageStore.isBoardView);
  const jobFields: JobFieldQuery | undefined =
    scope === "personal"
      ? undefined
      : {
          filters: pageStore.fieldFilters.filter(({ fieldId }) => knownField(fieldId)),
          sort: showsSort && sort && (sortsByColumn || knownField(sort.fieldId)) ? sort : null,
        };
  const waitsForFields =
    fieldTable.customFields.query.isLoading &&
    (pageStore.fieldFilters.length > 0 || (showsSort && sort !== null && !sortsByColumn));
  const now = useNow();
  const timeZone = displayTimeZone(intl);
  // My jobs has the reader's own work, so it takes no filter by person.
  const plan = scope === "personal" ? { ...pageStore.plan, assignees: [] } : pageStore.plan;
  const planQuery = planQueryParams(plan, now, timeZone);
  const nativeJobsQueryKey = buildNativeJobsQueryKey(organizationSlug, {
    scope,
    statusFilter,
    projectId,
    availableOnly,
    fields: jobFields,
    plan: planQuery,
  });
  const tmsJobsQueryKey = buildTmsJobsQueryKey(organizationSlug, { scope, projectId });

  const fetchNativeJobs = (fields: JobFieldQuery | undefined, after?: string) =>
    projectId
      ? fetchNativeProjectJobs(
          goSvcClient.job,
          organizationSlug,
          projectId,
          statusFilter,
          availableOnly ? "available" : undefined,
          fields,
          planQuery,
          after,
        )
      : fetchNativeWorkspaceJobs(
          goSvcClient.job,
          organizationSlug,
          statusFilter,
          availableOnly ? "available" : undefined,
          fields,
          planQuery,
          after,
        );
  const nativeJobsQuery = useQuery({
    queryKey: nativeJobsQueryKey,
    // The jobs already here are put in the new order at once, while the service looks for others.
    placeholderData: (jobs, query) =>
      sameJobsInAnotherOrder(query?.queryKey, nativeJobsQueryKey) ? jobs : undefined,
    enabled:
      !isVendor &&
      !isProviderProjectScope &&
      !waitsForFields &&
      (scope !== "personal" || !projectId),
    queryFn: () => fetchNativeJobs(jobFields),
  });
  // The service hands out the newest 100. The rest come in steps, in an order of their own, so they
  // are read together once people ask for more, and the list puts them in order.
  const nativeJobsHash = hashKey(nativeJobsQueryKey);
  const [readsEveryJob, setReadsEveryJob] = useState<string | null>(null);
  const hasMoreJobs = (nativeJobsQuery.data?.length ?? 0) >= NATIVE_JOBS_LIMIT;
  const everyJobQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "every"],
    enabled: hasMoreJobs && readsEveryJob === nativeJobsHash,
    queryFn: () =>
      readEveryJob(
        (after) => fetchNativeJobs(jobFields, after),
        () => {},
      ),
  });
  const everyJob = hasMoreJobs && !everyJobQuery.data?.isTooMany ? everyJobQuery.data?.jobs : null;
  // The list can't put jobs in the order of a workspace's own field.
  const canReadEveryJob = !everyJobQuery.data?.isTooMany && (!jobFields?.sort || sortsByColumn);
  const unfinishedJobsQuery = useQuery({
    queryKey: ["jobs", organizationSlug, "unfinished", scope, projectId ?? "workspace"],
    enabled: !isProviderProjectScope && (scope === "personal" || !isVendor),
    queryFn: async () => {
      const lists = await Promise.all(
        (scope === "personal"
          ? isVendor
            ? (["assigned"] as const)
            : (["assigned", "created"] as const)
          : [undefined]
        ).map((relationship) =>
          fetchUnfinishedJobs(
            goSvcClient.job,
            organizationSlug,
            relationship,
            undefined,
            projectId,
          ),
        ),
      );
      return {
        jobs: [...new Map(lists.flatMap(({ jobs }) => jobs).map((job) => [job.id, job])).values()],
        isCapped: lists.some(({ isCapped }) => isCapped),
      };
    },
  });
  const assignedNativeJobsQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "assigned"],
    enabled: scope === "personal" && !projectId,
    queryFn: async () =>
      fetchMyNativeJobs(goSvcClient.job, organizationSlug, statusFilter, "assigned", planQuery),
  });
  // Unclaimed tasks the person may claim (`task-audience.ts`), a vendor included.
  const availableNativeJobsQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "available"],
    enabled: scope === "personal" && !projectId,
    queryFn: async () =>
      fetchNativeWorkspaceJobs(
        goSvcClient.job,
        organizationSlug,
        "all",
        "available",
        undefined,
        planQuery,
      ),
  });
  const createdNativeJobsQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "created"],
    enabled: !isVendor && scope === "personal" && !projectId,
    queryFn: async () =>
      fetchMyNativeJobs(goSvcClient.job, organizationSlug, statusFilter, "created", planQuery),
  });
  const tmsJobsQuery = useQuery({
    queryKey: tmsJobsQueryKey,
    enabled: externalTmsEnabled && !isVendor && (isProviderProjectScope || !projectId),
    queryFn: async () => {
      if (parsedProviderProject && projectId) {
        return fetchTmsProjectJobs(
          goSvcClient.tms,
          organizationSlug,
          projectId,
          loadTmsJobsFailedMessage,
          scope === "personal",
        );
      }

      return fetchTmsWorkspaceJobs(
        goSvcClient.tms,
        organizationSlug,
        loadTmsJobsFailedMessage,
        scope === "personal",
      );
    },
  });

  const nativeJobs = toNativeJobRows(
    toJobRows(
      everyJob
        ? // The newer answer wins for a job that both have.
          [...new Map([...everyJob, ...nativeJobsQuery.data!].map((job) => [job.id, job])).values()]
        : (nativeJobsQuery.data ?? []),
    ),
  );
  const assignedNativeJobs = toNativeJobRows(toJobRows(assignedNativeJobsQuery.data ?? []));
  const createdNativeJobs = toNativeJobRows(toJobRows(createdNativeJobsQuery.data ?? []));
  const availableNativeJobs = toNativeJobRows(toJobRows(availableNativeJobsQuery.data ?? []));
  const allTmsJobs = toJobRows(tmsJobsQuery.data ?? []);
  // We can't tell how far a TMS job is. My jobs has them in one list with ours, so there a filter by
  // progress leaves them out. The TMS list doesn't offer it.
  const tmsJobs =
    scope === "personal" && plan.progress.length > 0
      ? []
      : filterTmsJobsByPlan(filterJobsByStatus(allTmsJobs, statusFilter), plan, now, timeZone);
  // The table of jobs with their fields has the same columns turned on.
  const { layout } = useJobListLayout();
  const numbersOf = useJobNumbers(organizationSlug, nativeJobs, {
    // My jobs has cards and the board has none of these columns.
    enabled: scope !== "personal" && !pageStore.isBoardView && showsJobNumbers(layout),
  });

  const nativeError =
    loadingError(nativeJobsQuery) ??
    loadingError(assignedNativeJobsQuery) ??
    loadingError(createdNativeJobsQuery);
  const isNativeLoading =
    scope === "personal"
      ? assignedNativeJobsQuery.isLoading || (!isVendor && createdNativeJobsQuery.isLoading)
      : waitsForFields || nativeJobsQuery.isLoading;

  const factsOf = (jobs: JobRow[]) =>
    jobs.map((job) => ({ status: job.status, dueDate: jobDueDate(job) }));
  const tmsFigures: JobFiguresData = {
    jobs: factsOf(allTmsJobs),
    state: tmsJobsQuery.data ? "ready" : tmsJobsQuery.error ? "failed" : "loading",
    onRetry: () => void tmsJobsQuery.refetch(),
  };
  const unfinishedJobs = factsOf(toNativeJobRows(toJobRows(unfinishedJobsQuery.data?.jobs ?? [])));

  const canCreateJob = Boolean(projectId);
  const created = useDoneMark();
  const [createdJobIds, setCreatedJobIds] = useState<ReadonlySet<string>>(() => new Set());
  useOpenCreateFromUrl(() => pageStore.setCreateJobOpen(true), { ready: canCreateJob });
  const router = useRouter();
  const sourceLocale = projectQuery.data?.sourceLocale?.trim() || "en";
  const targetLocales = projectQuery.data?.targetLocales ?? [];
  const planFilters = useJobPlanFilters({
    organizationSlug,
    value: pageStore.plan,
    onChange: (next) => pageStore.setPlan(next),
    project: projectId ? { targetLocales, isLoading: projectQuery.isLoading } : undefined,
    jobs: [
      ...allTmsJobs,
      ...nativeJobs,
      ...assignedNativeJobs,
      ...createdNativeJobs,
      ...availableNativeJobs,
    ],
    offersPeople: scope !== "personal" && !isVendor && !isProviderProjectScope,
    offersProgress: !isProviderProjectScope,
  });

  return (
    <>
      <JobsPageView
        assignedNativeJobs={assignedNativeJobs}
        availableNativeJobs={availableNativeJobs}
        canManageJobs={canManageJobs}
        createdNativeJobs={createdNativeJobs}
        fieldTable={fieldTable}
        figures={{
          native: {
            // My jobs has the jobs of a TMS in one list with ours.
            jobs: scope === "personal" ? [...unfinishedJobs, ...tmsFigures.jobs] : unfinishedJobs,
            state: unfinishedJobsQuery.data
              ? "ready"
              : unfinishedJobsQuery.isError
                ? "failed"
                : "loading",
            isCapped: unfinishedJobsQuery.data?.isCapped,
            onRetry: () => void unfinishedJobsQuery.refetch(),
          },
          tms: tmsFigures,
        }}
        moreNativeJobs={
          hasMoreJobs && !everyJob
            ? {
                onLoad: canReadEveryJob ? () => setReadsEveryJob(nativeJobsHash) : undefined,
                isLoading: everyJobQuery.isFetching,
              }
            : undefined
        }
        // Only for that moment, so another view of the list doesn't flash them again.
        newJobIds={created.markAt() ? createdJobIds : undefined}
        hasActiveTmsConnection={
          scope === "personal"
            ? hasActiveTmsConnection || tmsJobsQuery.isLoading || tmsJobsQuery.isFetching
            : !isVendor &&
              (hasActiveTmsConnection ||
                Boolean(tmsJobsQuery.data?.length) ||
                Boolean(tmsJobsQuery.error))
        }
        headerActions={
          !canCreateJob ? (
            scope === "personal" ? (
              <WorkspaceMyAvailability />
            ) : null
          ) : isProviderProjectScope ? (
            <>
              {created.markAt()}
              <Button type="button" size="sm" onClick={() => pageStore.setCreateJobOpen(true)}>
                <PlusIcon />
                <FormattedMessage {...jobsPageContentMessages.createJob} />
              </Button>
            </>
          ) : (
            // Native projects can also make a task from chosen strings, which are picked in the
            // content editor's queue rather than in this dialog.
            <>
              {created.markAt()}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button type="button" size="sm" />}>
                  <PlusIcon />
                  <FormattedMessage {...jobsPageContentMessages.createJob} />
                  <CaretDownIcon aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" width="sm">
                  <DropdownMenuItem onClick={() => pageStore.setCreateJobOpen(true)}>
                    <FormattedMessage {...jobsPageContentMessages.createJobFromFiles} />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      router.push(
                        `/org/${organizationSlug}/projects/${encodeURIComponent(projectId!)}/strings?${contentEditorNewTaskParam}=1`,
                      )
                    }
                  >
                    <FormattedMessage {...jobsPageContentMessages.createJobFromStrings} />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )
        }
        isNativeLoading={isNativeLoading}
        locales={targetLocales}
        isProviderProjectScope={isProviderProjectScope}
        isTmsLoading={tmsJobsQuery.isLoading && !tmsJobsQuery.data}
        nativeError={nativeError}
        nativeJobs={nativeJobs}
        numbersOf={numbersOf}
        pageStore={pageStore}
        planFilters={planFilters}
        nativeJobsReader={{
          readJobs: async (onRead) => {
            const { jobs, isTooMany } = await readEveryJob(
              (after) => fetchNativeJobs(jobFields, after),
              onRead,
            );
            return { jobs: toNativeJobRows(toJobRows(jobs)), isTooMany };
          },
          readNumbers: (jobIds) => readEveryJobNumbers(goSvcClient.job, organizationSlug, jobIds),
        }}
        organizationSlug={organizationSlug}
        projectId={projectId}
        renderError={renderProductionJobsError}
        renderJobLink={renderProductionJobLink}
        savedViews={savedViews}
        scope={scope}
        showCreatedByMe={!isVendor}
        tmsError={tmsJobsQuery.error}
        tmsJobs={tmsJobs}
      />
      {projectId ? (
        <WorkspaceNewJobDialog
          open={pageStore.createJobOpen}
          onOpenChange={(open) => pageStore.setCreateJobOpen(open)}
          organizationSlug={organizationSlug}
          projectId={projectId}
          sourceLocale={sourceLocale}
          targetLocales={targetLocales}
          defaultJobTemplateId={projectQuery.data?.defaultJobTemplateId ?? null}
          projectDueAt={projectQuery.data?.dueAt ?? null}
          projectFieldValues={projectQuery.data?.customFieldValues}
          onCreated={async (jobIds) => {
            await Promise.all([
              nativeJobsQuery.refetch(),
              externalTmsEnabled && tmsJobsQuery.refetch(),
            ]);
            setCreatedJobIds(new Set(jobIds));
            created.show(
              intl.formatMessage(createJobDialogMessages.createSuccessMany, {
                count: jobIds.length,
              }),
            );
          }}
        />
      ) : null}
    </>
  );
});
