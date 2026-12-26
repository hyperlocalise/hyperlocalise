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
import type { ProjectFileProgressRecord } from "@/api/routes/project/project.schema";
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

export function projectFileProgressQueryKey(
  organizationSlug: string,
  projectId: string,
  locale: string,
  branch: string | null = null,
) {
  return [...projectFileProgressQueryKeyRoot(organizationSlug, projectId), locale, branch] as const;
}

/** The progress of every language and branch of a project. */
export function projectFileProgressQueryKeyRoot(organizationSlug: string, projectId: string) {
  return ["project-file-progress", organizationSlug, projectId] as const;
}

/** Stands for all target languages added up, where a locale is expected. */
export const ALL_LANGUAGES = "all";

/**
 * Per-file progress for one locale, or in a native project for `ALL_LANGUAGES`. Native projects read go-svc for one branch (the default branch
 * when `branch` is null); TMS projects read Hono.
 */
export async function fetchProjectFileProgress(
  goSvcClient: GoSvcClient,
  organizationSlug: string,
  projectId: string,
  locale: string,
  branch: string | null = null,
): Promise<ProjectFileProgressRecord[]> {
  if (parseProviderProjectId(projectId)) {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
      "file-progress"
    ].$get({
      param: { organizationSlug, projectId },
      query: { locale },
    });
    if (!response.ok) {
      throw await readApiResponseError(response, "Couldn't load file progress");
    }
    const body = await response.json();
    return "files" in body ? body.files : [];
  }

  const body = await goSvcClient.project.fileProgress(
    organizationSlug,
    projectId,
    locale === ALL_LANGUAGES ? null : locale,
    { branch },
  );
  return body.files;
}
