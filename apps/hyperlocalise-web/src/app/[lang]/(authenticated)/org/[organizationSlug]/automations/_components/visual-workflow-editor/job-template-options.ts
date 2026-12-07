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

import { apiClient } from "@/lib/api-client-instance";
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
  return useQuery({
    queryKey: jobTemplatesQueryKey(organizationSlug),
    enabled: Boolean(organizationSlug),
    staleTime: JOB_TEMPLATES_STALE_MS,
    retry: false,
    queryFn: async ({ signal }): Promise<JobTemplateRecord[]> => {
      const response = await apiClient.api.orgs[":organizationSlug"]["job-templates"].$get(
        { param: { organizationSlug: organizationSlug! }, query: { includeArchived: "true" } },
        { init: { signal } },
      );
      if (response.status !== 200) return [];
      const body = await response.json();
      return body.jobTemplates as JobTemplateRecord[];
    },
  });
}

export type CreateJobTemplateResult =
  | { ok: true; jobTemplate: JobTemplateRecord }
  | { ok: false; error: string; message?: string };

/** Saves a new job template, then refreshes the picker's list. */
export function useCreateJobTemplate(organizationSlug?: string) {
  const queryClient = useQueryClient();
  return async (body: JobTemplateBody): Promise<CreateJobTemplateResult> => {
    if (!organizationSlug) return { ok: false, error: "organization_missing" };
    const response = await apiClient.api.orgs[":organizationSlug"]["job-templates"].$post({
      param: { organizationSlug },
      json: body,
    });
    if (response.status === 201) {
      const created = await response.json();
      await queryClient.invalidateQueries({ queryKey: jobTemplatesQueryKey(organizationSlug) });
      return { ok: true, jobTemplate: created.jobTemplate as JobTemplateRecord };
    }
    const failure = (await response.json().catch(() => null)) as {
      error?: string;
      message?: string;
    } | null;
    return {
      ok: false,
      error: failure?.error ?? "job_template_save_failed",
      message: failure?.message,
    };
  };
}
