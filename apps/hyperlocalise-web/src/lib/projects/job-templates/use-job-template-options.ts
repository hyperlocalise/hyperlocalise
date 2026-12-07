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
"use client";

import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";
import { readApiError } from "@/lib/api-error";

/** A job template a project or project template can preselect. */
export type JobTemplateOption = { id: string; name: string };

export const jobTemplateOptionsQueryKey = (organizationSlug: string) =>
  ["job-template-options", organizationSlug] as const;

/** Lists the workspace's active job templates for a "Default job template" picker. */
export function useJobTemplateOptions(
  organizationSlug: string,
  options: { enabled?: boolean; errorMessage: string },
) {
  return useQuery({
    queryKey: jobTemplateOptionsQueryKey(organizationSlug),
    enabled: options.enabled ?? true,
    queryFn: async (): Promise<JobTemplateOption[]> => {
      const response = await apiClient.api.orgs[":organizationSlug"]["job-templates"].$get({
        param: { organizationSlug },
        query: {},
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, options.errorMessage));
      }
      const body = await response.json();
      return body.jobTemplates.map((template) => ({ id: template.id, name: template.name }));
    },
  });
}
