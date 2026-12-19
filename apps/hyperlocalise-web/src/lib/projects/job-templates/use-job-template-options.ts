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

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

/** A job template a project or project template can preselect. */
export type JobTemplateOption = { id: string; name: string };

export const jobTemplateOptionsQueryKey = (organizationSlug: string) =>
  ["job-template-options", organizationSlug] as const;

/** Lists the workspace's active job templates for a "Default job template" picker. */
export function useJobTemplateOptions(
  organizationSlug: string,
  options: { enabled?: boolean; errorMessage: string },
) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: jobTemplateOptionsQueryKey(organizationSlug),
    enabled: options.enabled ?? true,
    queryFn: async ({ signal }): Promise<JobTemplateOption[]> => {
      try {
        const body = await client.jobTemplate.list(organizationSlug, { signal });
        return body.jobTemplates.map((template) => ({ id: template.id, name: template.name }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, options.errorMessage), { cause: error });
      }
    },
  });
}
