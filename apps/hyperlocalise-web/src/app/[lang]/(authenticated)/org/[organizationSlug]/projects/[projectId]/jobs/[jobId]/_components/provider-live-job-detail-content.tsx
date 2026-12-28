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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";
import {
  encodeProviderProjectId,
  parseProviderJobId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import { resolveDefaultJobContentEditorQueueFilter } from "@/lib/projects/job-content-editor-routing";

import { ProviderJobDescriptionField } from "../../../../../jobs/_components/provider-job-description-field";
import { useProviderJobLocaleReadiness } from "../../../../../_hooks/use-provider-job-locale-readiness";
import { ProviderLiveJobDetailView } from "./provider-live-job-detail-view";
import { providerLiveJobDetailContentMessages as messages } from "./provider-live-job-detail-content.messages";
import { TmsLiveJobFilesSection } from "./tms/tms-live-job-files-section";
import { buildJobsListHref } from "./job-detail-types";

function errorStatus(error: unknown) {
  return error instanceof GoSvcClientError ? (error.status ?? 0) : 0;
}

export function ProviderLiveJobDetailContent({
  jobId,
  organizationSlug,
  projectId,
  canEditJobFields,
}: {
  jobId: string;
  organizationSlug: string;
  projectId: string;
  canEditJobFields: boolean;
}) {
  const router = useRouter();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const jobQueryKey = ["tms-provider-job", organizationSlug, jobId] as const;
  const parsedJobId = parseProviderJobId(jobId);
  const showComments =
    parsedJobId?.providerKind === "crowdin" || parsedJobId?.providerKind === "lokalise";
  const canDeleteJob = parsedJobId?.providerKind === "crowdin";

  const jobQuery = useQuery({
    queryKey: jobQueryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.getJob<TmsProviderLiveJobDetail>(
          organizationSlug,
          jobId,
        );
        return body.job;
      } catch (error) {
        throw new Error(
          intl.formatMessage(messages.failedToLoadProviderJob, { status: errorStatus(error) }),
          { cause: error },
        );
      }
    },
  });

  const deleteJob = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.tms.deleteJob(organizationSlug, jobId);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.failedToDeleteJobFallback)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      setDeleteDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
      toast.success(intl.formatMessage(messages.crowdinTaskDeleted));
      router.push(buildJobsListHref(organizationSlug, projectId));
    },
  });

  const localeReadinessQuery = useProviderJobLocaleReadiness({
    organizationSlug,
    projectId: parsedJobId ? encodeProviderProjectId(parsedJobId) : null,
    providerKind: jobQuery.data?.externalProviderKind,
    providerPayload: jobQuery.data?.externalProviderPayload,
    enabled: Boolean(jobQuery.data),
  });
  useAppShellBreadcrumbAppend({
    id: "job-detail",
    label: jobQuery.data?.externalTitle,
    isLoading: jobQuery.isLoading,
  });

  return (
    <>
      <ProviderLiveJobDetailView
        jobId={jobId}
        organizationSlug={organizationSlug}
        projectId={projectId}
        canEditJobFields={canEditJobFields}
        job={jobQuery.data}
        isLoading={jobQuery.isLoading}
        error={jobQuery.isError ? jobQuery.error : undefined}
        localeReadinessLoading={localeReadinessQuery.isLoading}
        localeReadinessOverride={localeReadinessQuery.data ?? null}
        isRefreshing={jobQuery.isFetching}
        onRefresh={() => {
          void queryClient.invalidateQueries({ queryKey: jobQueryKey });
        }}
        onDelete={canDeleteJob ? () => setDeleteDialogOpen(true) : undefined}
        isDeleting={deleteJob.isPending}
        showComments={showComments}
        renderDescriptionField={({ description, editable, onSaved }) => (
          <ProviderJobDescriptionField
            organizationSlug={organizationSlug}
            encodedJobId={jobId}
            description={description}
            editable={editable}
            queryKey={jobQueryKey}
            onSaved={onSaved}
          />
        )}
        renderFilesSection={({
          job,
          jobId: encodedJobId,
          organizationSlug: orgSlug,
          projectId: projId,
        }) => (
          <TmsLiveJobFilesSection
            organizationSlug={orgSlug}
            projectId={projId}
            encodedJobId={encodedJobId}
            highlightLocale={
              typeof job.externalProviderPayload.languageId === "string"
                ? job.externalProviderPayload.languageId
                : (job.externalTargetLocales?.[0] ?? null)
            }
            queueFilter={resolveDefaultJobContentEditorQueueFilter(job)}
          />
        )}
      />

      <DeleteDialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) deleteJob.reset();
        }}
        title={
          jobQuery.data?.externalTitle ? (
            <FormattedMessage
              {...messages.deleteNamedCrowdinTaskTitle}
              values={{ name: jobQuery.data.externalTitle }}
            />
          ) : (
            <FormattedMessage {...messages.deleteCrowdinTaskTitle} />
          )
        }
        description={<FormattedMessage {...messages.deleteCrowdinTaskDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteTask} />}
        pending={deleteJob.isPending}
        failure={
          deleteJob.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.failedToDeleteJobFallback)}
              reason={deleteJob.error.message}
            />
          ) : null
        }
        onConfirm={() => deleteJob.mutate()}
      />
    </>
  );
}
