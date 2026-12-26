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
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationKnowledgeFileSummary } from "@/lib/agents/workspace-automation-knowledge-constants";
import { createApiClient } from "@/lib/api-client";
import { readApiResponseError } from "@/lib/api-error";

const api = createApiClient();

export function knowledgeFilesQueryKey(organizationSlug: string, automationId: string) {
  return ["workspace-automation-knowledge-files", organizationSlug, automationId] as const;
}

/** The reference files of a saved automation. One that isn't saved yet has none. */
export function useKnowledgeFiles(organizationSlug: string, automationId?: string) {
  return useQuery({
    queryKey: knowledgeFilesQueryKey(organizationSlug, automationId ?? ""),
    enabled: Boolean(automationId),
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"].automations[":automationId"][
        "knowledge-files"
      ].$get({
        param: { organizationSlug, automationId: automationId ?? "" },
      });
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't load knowledge files");
      }
      const body = (await response.json()) as {
        knowledgeFiles: WorkspaceAutomationKnowledgeFileSummary[];
      };
      return body.knowledgeFiles;
    },
  });
}
