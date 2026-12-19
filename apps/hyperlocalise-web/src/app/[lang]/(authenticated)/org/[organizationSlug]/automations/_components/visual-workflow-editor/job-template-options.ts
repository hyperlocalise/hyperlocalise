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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  JobTemplateBody,
  JobTemplateRecord,
} from "@/lib/projects/job-templates/job-template-types";

const JOB_TEMPLATES_STALE_MS = 60_000;

export function jobTemplatesQueryKey(organizationSlug: string | undefined) {
  return ["visual-workflow-job-templates", organizationSlug] as const;
}

/**
 * The workspace's job templates, archived ones included so a step that names one still shows its
 * name and steps. The picker offers only those that are not archived.
 */
export function useJobTemplateOptions(organizationSlug?: string) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: jobTemplatesQueryKey(organizationSlug),
    // A call before the access token is ready fails, and the failure reads as no templates.
    enabled: Boolean(organizationSlug) && !loading,
    staleTime: JOB_TEMPLATES_STALE_MS,
    retry: false,
    queryFn: async ({ signal }): Promise<JobTemplateRecord[]> => {
      try {
        const body = await client.jobTemplate.list(organizationSlug!, {
          includeArchived: true,
          signal,
        });
        return body.jobTemplates;
      } catch (error) {
        if (signal.aborted) throw error;
        return [];
      }
    },
  });
}

export type CreateJobTemplateResult =
  | { ok: true; jobTemplate: JobTemplateRecord }
  | { ok: false; error: string; message?: string };

/** Saves a new job template, then refreshes the picker's list. */
export function useCreateJobTemplate(organizationSlug?: string) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  return async (body: JobTemplateBody): Promise<CreateJobTemplateResult> => {
    if (!organizationSlug) return { ok: false, error: "organization_missing" };
    try {
      const created = await client.jobTemplate.create(organizationSlug, body);
      await queryClient.invalidateQueries({ queryKey: jobTemplatesQueryKey(organizationSlug) });
      return { ok: true, jobTemplate: created.jobTemplate };
    } catch (error) {
      if (error instanceof GoSvcClientError && error.status !== null) {
        return { ok: false, error: error.code, message: error.message };
      }
      return { ok: false, error: "job_template_save_failed" };
    }
  };
}
