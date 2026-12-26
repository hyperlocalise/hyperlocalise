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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { organizationImages } from "@/lib/files/organization-images";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { PROVIDER_JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/projects/jobs/job-description-limits";
import { JobDescriptionField } from "@/packages/jobs/editing-jobs/job-description-field";
import { jobDescriptionFieldMessages as messages } from "@/packages/jobs/editing-jobs/job-description-field.messages";

/** `JobDescriptionField` for a job in a connected TMS, which saves it there. */
export function ProviderJobDescriptionField({
  organizationSlug,
  encodedJobId,
  description,
  editable,
  queryKey,
  onSaved,
}: {
  organizationSlug: string;
  encodedJobId: string;
  description: string;
  editable: boolean;
  queryKey: readonly unknown[];
  onSaved?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();

  const saveMutation = useMutation({
    mutationFn: async (nextDraft: string) => {
      const body = await goSvcClient.tms
        .updateJob<{ externalProviderPayload?: Record<string, unknown> }>(
          organizationSlug,
          encodedJobId,
          { description: nextDraft },
        )
        .catch((error: unknown) => {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.saveFailedFallback)),
            { cause: error },
          );
        });
      const nextDescription =
        typeof body.job.externalProviderPayload?.description === "string"
          ? body.job.externalProviderPayload.description
          : nextDraft;

      queryClient.setQueryData(queryKey, (current: unknown) => {
        if (!current || typeof current !== "object" || Array.isArray(current)) {
          return body.job;
        }

        const currentJob = current as { externalProviderPayload?: Record<string, unknown> };
        return {
          ...currentJob,
          externalProviderPayload: {
            ...currentJob.externalProviderPayload,
            ...body.job.externalProviderPayload,
          },
        };
      });

      return nextDescription;
    },
    onSuccess: onSaved,
  });

  return (
    <JobDescriptionField
      description={description}
      editable={editable}
      isSaving={saveMutation.isPending}
      maxLength={PROVIDER_JOB_DESCRIPTION_MAX_LENGTH}
      images={organizationImages({ organizationSlug })}
      onSaveDescription={(nextDescription) => saveMutation.mutateAsync(nextDescription)}
    />
  );
}
