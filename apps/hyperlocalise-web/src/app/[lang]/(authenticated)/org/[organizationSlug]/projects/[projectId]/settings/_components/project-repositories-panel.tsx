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

import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LinkedRepositoriesPanel } from "@/packages/projects/linking-repositories/linked-repositories-panel";
import { projectRepositoriesPanelMessages as messages } from "@/packages/projects/linking-repositories/linked-repositories-panel.messages";

import { listConnectedRepositories } from "../../../../_components/connected-repositories";

export function projectRepositoriesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-repositories", organizationSlug, projectId] as const;
}

/** Loads and saves the code repositories of a project of the workspace. */
export function ProjectRepositoriesPanel({
  organizationSlug,
  projectId,
  canManage,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();

  const projectRepositoriesQuery = useQuery({
    queryKey: projectRepositoriesQueryKey(organizationSlug, projectId),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].repositories.$get({ param: { organizationSlug, projectId } });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.loadFailed));
      }
      return (await response.json()).projectRepositories;
    },
  });

  const connectedRepositoriesQuery = useQuery({
    queryKey: ["chat-repositories", organizationSlug],
    // Without the token Bitbucket would be left out, and the shorter list cached.
    enabled: !accessTokenLoading,
    queryFn: () => listConnectedRepositories(apiClient, goSvcClient.devTools, organizationSlug),
  });

  return (
    <LinkedRepositoriesPanel
      linked={projectRepositoriesQuery.data}
      isLoading={projectRepositoriesQuery.isLoading}
      isError={projectRepositoriesQuery.isError}
      connected={{
        repositories: connectedRepositoriesQuery.data,
        isLoading: connectedRepositoriesQuery.isLoading,
        isError: connectedRepositoriesQuery.isError,
      }}
      canManage={canManage}
      onRetry={() => void projectRepositoriesQuery.refetch()}
      onSave={async (repositories) => {
        const response = await apiClient.api.orgs[":organizationSlug"].projects[
          ":projectId"
        ].repositories.$put({ param: { organizationSlug, projectId }, json: { repositories } });
        if (response.status !== 200) {
          throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
        }
        queryClient.setQueryData(
          projectRepositoriesQueryKey(organizationSlug, projectId),
          (await response.json()).projectRepositories,
        );
      }}
      onDirtyChange={onDirtyChange}
    />
  );
}
