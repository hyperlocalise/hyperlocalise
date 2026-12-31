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

import { useCallback, useEffect, useRef, useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { createApiClient } from "@/lib/api-client";
import { RepositoryAutomationSettingsAction } from "@/packages/integrations/automating-repositories/repository-automation-settings-action";
import {
  GitHubIntegrationRow,
  type GitHubConnectResult,
} from "@/packages/integrations/connecting-repositories/github-integration-row";

import { useAccountSyncs } from "./use-account-syncs";
import { readApiFailure } from "./read-api-failure";
import { WorkspaceRepositoryAutomationSettingsPanel } from "./workspace-repository-automation-settings-panel";

const installationApi = createApiClient().api.orgs[":organizationSlug"]["github-installation"];

/** Takes a parameter out of the address, so that a reload doesn't show its message again. */
function removeSearchParam(name: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete(name);
  window.history.replaceState(null, "", url.toString());
}

export function WorkspaceGitHubIntegrationRow({
  organizationSlug,
  userCanManage,
}: {
  organizationSlug: string;
  userCanManage: boolean;
}) {
  const syncs = useAccountSyncs(organizationSlug, "github");
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const param = { organizationSlug };
  const [expanded, setExpanded] = useState(false);
  const [connectResult, setConnectResult] = useState<GitHubConnectResult | null>(null);

  const installationQuery = useQuery({
    queryKey: ["github-installation", organizationSlug],
    queryFn: async () => {
      const response = await installationApi.$get({ param });
      if (!response.ok) {
        throw new Error("Couldn't fetch GitHub installation");
      }
      return (await response.json()).installation;
    },
  });
  const repositoriesQuery = useQuery({
    queryKey: ["github-installation-repositories", organizationSlug],
    enabled: Boolean(installationQuery.data),
    queryFn: async () => {
      const response = await installationApi.repositories.$get({ param, query: {} });
      if (!response.ok) {
        throw new Error("Couldn't fetch GitHub repositories");
      }
      return (await response.json()).repositories;
    },
  });

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["github-installation", organizationSlug] }),
      queryClient.invalidateQueries({
        queryKey: ["github-installation-repositories", organizationSlug],
      }),
    ]);
  }, [organizationSlug, queryClient]);

  // GitHub sends people back with one of these in the address.
  const errorCode = searchParams?.get("error");
  const isConnectedNow = searchParams?.get("github_connected") === "1";
  const handledRef = useRef({ error: false, connected: false });
  useEffect(() => {
    if (!errorCode || handledRef.current.error) return;
    handledRef.current.error = true;
    removeSearchParam("error");
    setConnectResult({ connected: false, errorCode });
  }, [errorCode]);
  useEffect(() => {
    if (!isConnectedNow || handledRef.current.connected) return;
    handledRef.current.connected = true;
    removeSearchParam("github_connected");
    void refresh().then(() => {
      setExpanded(true);
      setConnectResult({ connected: true });
    });
  }, [isConnectedNow, refresh]);

  return (
    <GitHubIntegrationRow
      syncs={syncs}
      installation={installationQuery.data ?? null}
      repositories={repositoriesQuery.data ?? []}
      isLoading={installationQuery.isLoading}
      loadError={installationQuery.error}
      isLoadingRepositories={repositoriesQuery.isLoading}
      canManage={userCanManage}
      connectResult={connectResult}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onRetry={() => void installationQuery.refetch()}
      onConnect={async () => {
        const response = await installationApi["install-url"].$get({ param });
        if (!response.ok) {
          throw new Error("Couldn't get install URL");
        }
        window.location.href = (await response.json()).url;
      }}
      onRefresh={async () => {
        const response = await installationApi.repositories.sync.$post({ param });
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).error ?? "sync_failed");
        }
        await refresh();
      }}
      onEnableRepositories={async (enabledRepositoryIds) => {
        const response = await installationApi.repositories.$patch({
          param,
          json: { enabledRepositoryIds },
        });
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).error ?? "update_failed");
        }
        await refresh();
      }}
      onDisconnect={async () => {
        const response = await installationApi.$delete({ param });
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).error ?? "unknown_error");
        }
        await refresh();
      }}
      renderProjectLink={({ projectId, ...link }) => (
        <OrgNavLink
          href={`/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/settings?section=repositories`}
          {...link}
        />
      )}
      renderAutomation={(repository, enabled) =>
        userCanManage && enabled && !repository.archived ? (
          <RepositoryAutomationSettingsAction
            renderSettings={(onSaved) => (
              <WorkspaceRepositoryAutomationSettingsPanel
                organizationSlug={organizationSlug}
                githubRepositoryId={repository.githubRepositoryId}
                repositoryFullName={repository.fullName}
                repositoryEnabled={enabled}
                repositoryArchived={repository.archived}
                showFullPageLink
                onSaved={onSaved}
              />
            )}
          />
        ) : null
      }
    />
  );
}
