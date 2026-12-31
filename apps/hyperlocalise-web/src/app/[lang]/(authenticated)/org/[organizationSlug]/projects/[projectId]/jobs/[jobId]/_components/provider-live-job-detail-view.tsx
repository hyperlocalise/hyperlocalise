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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  buildJobContentEditorHref,
  canOpenJobContentEditor,
} from "@/lib/projects/job-content-editor-routing";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";
import {
  encodeProviderProjectId,
  parseProviderJobId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import { isClosedJobStatus } from "@/packages/jobs/tracking-jobs/job-status";

import { getProviderPayloadString } from "../../../../../jobs/_components/provider-crowdin-job-display";

import { CrowdinJobDueDateField } from "./crowdin-job-due-date-field";
import { CrowdinJobAssigneesField } from "./crowdin-job-assignees-field";
import { JobDetailEditableTitle } from "@/packages/jobs/editing-jobs/job-detail-editable-title";
import { jobDetailEditableTitleMessages as titleMessages } from "@/packages/jobs/editing-jobs/job-detail-editable-title.messages";
import {
  defaultRenderError,
  type JobDetailBackLinkRenderer,
  type JobDetailErrorRenderer,
} from "@/packages/jobs/viewing-jobs/job-detail-shared";
import {
  JobDetailTaskView,
  type JobDetailTaskDescriptionRenderer,
} from "@/packages/jobs/viewing-jobs/job-detail-task-view";
import { JobTmsActions } from "@/packages/jobs/viewing-jobs/job-tms-actions";
import { jobDetailTaskLayoutFromLiveJob } from "./job-detail-layout-helpers";
import { TmsLiveJobCommentsSection } from "./tms/tms-live-job-comments-section";

function readAssigneeExternalUserIds(payload: Record<string, unknown> | null | undefined) {
  const value = payload?.assigneeExternalUserIds;
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export type ProviderLiveDescriptionFieldRenderer = JobDetailTaskDescriptionRenderer;

export type ProviderLiveFilesSectionRenderer = (props: {
  job: TmsProviderLiveJobDetail;
  jobId: string;
  organizationSlug: string;
  projectId: string;
}) => ReactNode;

export function ProviderLiveJobDetailView({
  canEditJobFields = false,
  error,
  isLoading,
  isRefreshing = false,
  job,
  jobId,
  localeReadinessLoading = false,
  localeReadinessOverride,
  onDelete,
  isDeleting = false,
  onRefresh,
  organizationSlug,
  projectId,
  renderBackLink,
  renderDescriptionField,
  renderError = defaultRenderError,
  renderFilesSection,
  showComments = false,
}: {
  canEditJobFields?: boolean;
  error?: unknown;
  isLoading: boolean;
  isRefreshing?: boolean;
  isDeleting?: boolean;
  job?: TmsProviderLiveJobDetail;
  jobId: string;
  localeReadinessLoading?: boolean;
  localeReadinessOverride?: Record<string, unknown> | null;
  onDelete?: () => void;
  onRefresh?: () => void;
  organizationSlug: string;
  projectId: string;
  renderBackLink?: JobDetailBackLinkRenderer;
  renderDescriptionField?: ProviderLiveDescriptionFieldRenderer;
  renderError?: JobDetailErrorRenderer;
  renderFilesSection?: ProviderLiveFilesSectionRenderer;
  showComments?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const jobQueryKey = ["tms-provider-job", organizationSlug, jobId] as const;
  const parsedJobId = parseProviderJobId(jobId);
  const providerDescription = job
    ? (getProviderPayloadString(job.externalProviderPayload, "description") ?? "")
    : "";
  const canEditProviderFields = Boolean(
    job &&
    canEditJobFields &&
    job.id.startsWith("ext:") &&
    (job.externalProviderKind === "crowdin" || job.externalProviderKind === "smartling"),
  );
  const canEditCrowdinFields = Boolean(
    canEditProviderFields && job?.externalProviderKind === "crowdin" && parsedJobId,
  );
  const contentEditorHref = job
    ? buildJobContentEditorHref(organizationSlug, projectId, job)
    : null;
  const showViewStrings = job ? canOpenJobContentEditor(job) && Boolean(contentEditorHref) : false;
  const layout = job
    ? jobDetailTaskLayoutFromLiveJob(job, intl, {
        localeReadinessLoading,
        localeReadinessOverride,
      })
    : null;

  const saveTitle = useMutation({
    mutationFn: async (nextTitle: string) => {
      try {
        const body = await goSvcClient.tms.updateJob<TmsProviderLiveJobDetail>(
          organizationSlug,
          jobId,
          { title: nextTitle },
        );
        return body.job;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(titleMessages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (updatedJob) => {
      queryClient.setQueryData(jobQueryKey, updatedJob);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
    },
  });

  const properties = (layout?.properties ?? []).map((property) => {
    if (!canEditCrowdinFields || !job || !parsedJobId) {
      return property;
    }
    if (property.id === "due-date") {
      return {
        ...property,
        value: (
          <CrowdinJobDueDateField
            organizationSlug={organizationSlug}
            encodedJobId={jobId}
            dueDate={job.externalDueDate}
            closed={isClosedJobStatus(job.status)}
            queryKey={jobQueryKey}
            disabled={isRefreshing || isDeleting}
          />
        ),
      };
    }
    if (property.id !== "assignees") {
      return property;
    }
    return {
      ...property,
      value: (
        <CrowdinJobAssigneesField
          organizationSlug={organizationSlug}
          encodedJobId={jobId}
          projectId={encodeProviderProjectId(parsedJobId)}
          selectedExternalUserIds={readAssigneeExternalUserIds(job.externalProviderPayload)}
          fallbackLabels={job.externalAssignedUsers ?? []}
          queryKey={jobQueryKey}
          disabled={isRefreshing || isDeleting}
        />
      ),
    };
  });

  const headerActions = job ? (
    <JobTmsActions
      external={
        job.externalUrl
          ? {
              url: job.externalUrl,
              providerName: getTmsProviderBranding(job.externalProviderKind).name,
            }
          : undefined
      }
      isRefreshing={isRefreshing}
      isDeleting={isDeleting}
      editorLink={
        showViewStrings && contentEditorHref ? <OrgNavLink href={contentEditorHref} /> : undefined
      }
      onRefresh={onRefresh}
      onDelete={onDelete}
    />
  ) : null;

  return (
    <JobDetailTaskView
      jobId={jobId}
      title={
        <JobDetailEditableTitle
          title={layout?.title ?? jobId}
          editable={canEditProviderFields}
          disabled={isRefreshing || isDeleting || saveTitle.isPending}
          onSave={async (nextTitle) => {
            await saveTitle.mutateAsync(nextTitle);
          }}
        />
      }
      metrics={layout?.metrics ?? []}
      properties={properties}
      secondaryProperties={layout?.secondaryProperties ?? []}
      headerActions={headerActions}
      isLoading={isLoading}
      error={error}
      renderBackLink={renderBackLink}
      renderError={renderError}
      description={providerDescription}
      canEditDescription={canEditProviderFields}
      renderDescriptionField={renderDescriptionField}
      renderFilesSection={
        renderFilesSection
          ? () => renderFilesSection({ job: job!, jobId, organizationSlug, projectId })
          : undefined
      }
      renderCommentsSection={
        showComments
          ? () => (
              <TmsLiveJobCommentsSection organizationSlug={organizationSlug} encodedJobId={jobId} />
            )
          : undefined
      }
    />
  );
}
