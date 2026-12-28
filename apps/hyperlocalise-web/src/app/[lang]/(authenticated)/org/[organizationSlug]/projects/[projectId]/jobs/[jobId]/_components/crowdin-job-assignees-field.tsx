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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";
import type { ExternalTmsProjectMemberMetadata } from "@/lib/providers/jobs/tms-provider-types";
import { JobAssigneesField } from "@/packages/jobs/editing-jobs/job-assignees-field";
import { jobAssigneesFieldMessages } from "@/packages/jobs/editing-jobs/job-assignees-field.messages";

import { jobDetailAssigneeFieldMessages as messages } from "./job-detail-assignee-field.messages";

/** `JobAssigneesField` for a Crowdin job, which loads the project's members and saves the picks. */
export function CrowdinJobAssigneesField({
  organizationSlug,
  encodedJobId,
  projectId,
  selectedExternalUserIds,
  fallbackLabels,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  encodedJobId: string;
  projectId: string;
  selectedExternalUserIds: string[];
  fallbackLabels: string[];
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const membersQuery = useQuery({
    queryKey: ["tms-project-members", organizationSlug, projectId, "job-detail"],
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.listProjectMembers<ExternalTmsProjectMemberMetadata>(
          organizationSlug,
          projectId,
        );
        return body.members;
      } catch (error) {
        throw new Error(intl.formatMessage(messages.loadMembersFailed), { cause: error });
      }
    },
  });

  const save = async (assigneeExternalUserIds: string[]) => {
    const { job } = await goSvcClient.tms
      .updateJob<TmsProviderLiveJobDetail>(organizationSlug, encodedJobId, {
        assigneeExternalUserIds,
      })
      .catch((error: unknown) => {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(jobAssigneesFieldMessages.saveFailed)),
          { cause: error },
        );
      });
    queryClient.setQueryData(queryKey, (current: unknown) => {
      if (!current || typeof current !== "object" || Array.isArray(current)) {
        return job;
      }
      const currentJob = current as {
        externalAssignedUsers?: string[] | null;
        externalProviderPayload?: Record<string, unknown>;
      };
      return {
        ...currentJob,
        externalAssignedUsers: job.externalAssignedUsers ?? currentJob.externalAssignedUsers,
        externalProviderPayload: {
          ...currentJob.externalProviderPayload,
          ...job.externalProviderPayload,
        },
      };
    });
    await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
  };

  return (
    <JobAssigneesField
      members={membersQuery.data}
      isLoading={membersQuery.isLoading}
      selectedIds={selectedExternalUserIds}
      selectedNames={fallbackLabels}
      disabled={disabled}
      onSave={save}
    />
  );
}
