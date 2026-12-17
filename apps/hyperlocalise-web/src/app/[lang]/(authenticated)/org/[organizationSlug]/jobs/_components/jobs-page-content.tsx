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
import { observer } from "mobx-react-lite";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CaretDownIcon, PlusIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcJobApi } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { contentEditorNewTaskParam } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { isNativeWorkspaceJob } from "@/lib/projects/workspace-resource-capabilities";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { readTmsProviderListResponse } from "@/lib/providers/jobs/tms-provider-list-fetch";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";

import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";
import { useProjectPageQuery } from "../../projects/[projectId]/_components/project-page-shell";

import { CreateJobDialog } from "./create-job-dialog";
import {
  JobsPageErrorMessage,
  JobsPageView,
  type ApiJob,
  type JobRow,
  type JobsErrorRenderer,
  type JobsLinkRenderer,
  type JobsScope,
  type JobsStatusFilter,
} from "./jobs-page-view";
import { jobsPageContentMessages } from "./jobs-page-content.messages";
import { useJobsListUrlState } from "./use-jobs-list-url-state";

function renderProductionJobLink({
  href,
  kind,
  children,
  className,
  ariaLabel,
}: Parameters<JobsLinkRenderer>[0]) {
  if (kind === "card") {
    return (
      <Link href={href} className={className} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }

  if (kind === "title") {
    return (
      <Button
        nativeButton={false}
        render={<Link href={href} />}
        variant="ghost"
        className="-mx-2 h-auto min-w-0 justify-start px-2 py-1 text-left hover:bg-muted"
      >
        {children}
      </Button>
    );
  }

  if (kind === "content-editor") {
    return (
      <Button
        nativeButton={false}
        render={<Link href={href} aria-label={ariaLabel} />}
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
        render={<Link href={href} aria-label={ariaLabel} />}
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
      render={<Link href={href} />}
      variant="outline"
      size="sm"
      className="w-fit"
    >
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

  return <JobsPageErrorMessage error={error} />;
};

type JobListResponse = ApiJob & { projectName?: string | null };

function toJobRows(jobs: JobListResponse[]): JobRow[] {
  return jobs.map((job) => ({
    ...job,
    projectName: job.projectName ?? null,
  }));
}

function filterJobsByStatus(jobs: JobRow[], statusFilter: JobsStatusFilter): JobRow[] {
  if (statusFilter === "all") {
    return jobs;
  }

  return jobs.filter((job) => job.status === statusFilter);
}

function toNativeJobRows(jobs: JobRow[]): JobRow[] {
  return jobs.filter(isNativeWorkspaceJob);
}

async function fetchNativeWorkspaceJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  statusFilter: JobsStatusFilter,
  relationship?: "assigned" | "created" | "available",
) {
  const body = await jobApi.list<JobListResponse>(organizationSlug, {
    limit: 100,
    ...(relationship ? { relationship } : {}),
    ...(statusFilter === "all" ? {} : { status: statusFilter }),
  });
  return body.jobs;
}

async function fetchNativeProjectJobs(
  jobApi: GoSvcJobApi,
  organizationSlug: string,
  projectId: string,
  statusFilter: JobsStatusFilter,
  relationship?: "available",
) {
  const body = await jobApi.listProject<JobListResponse>(organizationSlug, projectId, {
    limit: 100,
    ...(relationship ? { relationship } : {}),
    ...(statusFilter === "all" ? {} : { status: statusFilter }),
  });
  return body.jobs;
}

async function fetchTmsWorkspaceJobs(
  organizationSlug: string,
  loadTmsJobsFailedMessage: string,
  mine = false,
) {
  const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs.$get({
    param: { organizationSlug },
    query: { mine: mine ? "true" : "false", recent: "false" },
  });

  return readTmsProviderListResponse<JobListResponse>(response, "jobs", loadTmsJobsFailedMessage);
}

async function fetchTmsProjectJobs(
  organizationSlug: string,
  externalProjectId: string,
  loadTmsJobsFailedMessage: string,
  mine = false,
) {
  const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].projects[
    ":externalProjectId"
  ].jobs.$get({
    param: { organizationSlug, externalProjectId },
    query: { mine: mine ? "true" : "false", recent: "false" },
  });

  return readTmsProviderListResponse<JobListResponse>(response, "jobs", loadTmsJobsFailedMessage);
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
  const nativeJobsQueryKey = [
    "jobs",
    organizationSlug,
    "native",
    scope,
    statusFilter,
    projectId ?? "workspace",
    availableOnly ? "available" : "all",
  ] as const;
  const tmsJobsQueryKey = [
    "jobs",
    organizationSlug,
    "tms-live",
    scope,
    projectId ?? "workspace",
  ] as const;

  const nativeJobsQuery = useQuery({
    queryKey: nativeJobsQueryKey,
    enabled: !isVendor && !isProviderProjectScope && (scope !== "personal" || !projectId),
    queryFn: async () => {
      if (projectId) {
        return fetchNativeProjectJobs(
          goSvcClient.job,
          organizationSlug,
          projectId,
          statusFilter,
          availableOnly ? "available" : undefined,
        );
      }

      return fetchNativeWorkspaceJobs(
        goSvcClient.job,
        organizationSlug,
        statusFilter,
        availableOnly ? "available" : undefined,
      );
    },
  });
  const assignedNativeJobsQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "assigned"],
    enabled: scope === "personal" && !projectId,
    queryFn: async () =>
      fetchNativeWorkspaceJobs(goSvcClient.job, organizationSlug, statusFilter, "assigned"),
  });
  // Unclaimed tasks the person may claim (`task-audience.ts`), a vendor included.
  const availableNativeJobsQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "available"],
    enabled: scope === "personal" && !projectId,
    queryFn: async () =>
      fetchNativeWorkspaceJobs(goSvcClient.job, organizationSlug, "all", "available"),
  });
  const createdNativeJobsQuery = useQuery({
    queryKey: [...nativeJobsQueryKey, "created"],
    enabled: !isVendor && scope === "personal" && !projectId,
    queryFn: async () =>
      fetchNativeWorkspaceJobs(goSvcClient.job, organizationSlug, statusFilter, "created"),
  });
  const tmsJobsQuery = useQuery({
    queryKey: tmsJobsQueryKey,
    enabled: externalTmsEnabled && !isVendor && (isProviderProjectScope || !projectId),
    queryFn: async () => {
      if (parsedProviderProject) {
        return fetchTmsProjectJobs(
          organizationSlug,
          parsedProviderProject.externalProjectId,
          loadTmsJobsFailedMessage,
          scope === "personal",
        );
      }

      return fetchTmsWorkspaceJobs(
        organizationSlug,
        loadTmsJobsFailedMessage,
        scope === "personal",
      );
    },
  });

  const nativeJobs = toNativeJobRows(toJobRows(nativeJobsQuery.data ?? []));
  const assignedNativeJobs = toNativeJobRows(toJobRows(assignedNativeJobsQuery.data ?? []));
  const createdNativeJobs = toNativeJobRows(toJobRows(createdNativeJobsQuery.data ?? []));
  const availableNativeJobs = toNativeJobRows(toJobRows(availableNativeJobsQuery.data ?? []));
  const tmsJobs = filterJobsByStatus(toJobRows(tmsJobsQuery.data ?? []), statusFilter);

  const nativeError =
    nativeJobsQuery.error ?? assignedNativeJobsQuery.error ?? createdNativeJobsQuery.error;
  const isNativeLoading =
    scope === "personal"
      ? assignedNativeJobsQuery.isLoading || (!isVendor && createdNativeJobsQuery.isLoading)
      : nativeJobsQuery.isLoading;

  const canCreateJob = Boolean(projectId);
  const router = useRouter();
  const sourceLocale = projectQuery.data?.sourceLocale?.trim() || "en";
  const targetLocales = projectQuery.data?.targetLocales ?? [];

  return (
    <>
      <JobsPageView
        assignedNativeJobs={assignedNativeJobs}
        availableNativeJobs={availableNativeJobs}
        canManageJobs={canManageJobs}
        createdNativeJobs={createdNativeJobs}
        hasActiveTmsConnection={
          hasActiveTmsConnection || tmsJobsQuery.isLoading || tmsJobsQuery.isFetching
        }
        headerActions={
          !canCreateJob ? null : isProviderProjectScope ? (
            <Button type="button" size="sm" onClick={() => pageStore.setCreateJobOpen(true)}>
              <PlusIcon />
              <FormattedMessage {...jobsPageContentMessages.createJob} />
            </Button>
          ) : (
            // Native projects can also make a task from chosen strings, which are picked in the
            // content editor's queue rather than in this dialog.
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" size="sm" />}>
                <PlusIcon />
                <FormattedMessage {...jobsPageContentMessages.createJob} />
                <CaretDownIcon className="size-3" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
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
          )
        }
        isNativeLoading={isNativeLoading}
        isProviderProjectScope={isProviderProjectScope}
        isTmsLoading={tmsJobsQuery.isLoading && !tmsJobsQuery.data}
        nativeError={nativeError}
        nativeJobs={nativeJobs}
        pageStore={pageStore}
        organizationSlug={organizationSlug}
        projectId={projectId}
        renderError={renderProductionJobsError}
        renderJobLink={renderProductionJobLink}
        scope={scope}
        showCreatedByMe={!isVendor}
        tmsError={tmsJobsQuery.error}
        tmsJobs={tmsJobs}
      />
      {projectId ? (
        <CreateJobDialog
          open={pageStore.createJobOpen}
          onOpenChange={(open) => pageStore.setCreateJobOpen(open)}
          organizationSlug={organizationSlug}
          projectId={projectId}
          sourceLocale={sourceLocale}
          targetLocales={targetLocales}
          defaultJobTemplateId={projectQuery.data?.defaultJobTemplateId ?? null}
          onCreated={async () => {
            await Promise.all([
              nativeJobsQuery.refetch(),
              externalTmsEnabled && tmsJobsQuery.refetch(),
            ]);
          }}
        />
      ) : null}
    </>
  );
});
