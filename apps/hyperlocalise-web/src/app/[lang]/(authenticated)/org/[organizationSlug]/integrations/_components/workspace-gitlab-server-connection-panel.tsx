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

import { useState } from "react";
import { useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { createApiClient } from "@/lib/api-client";
import { readApiError } from "@/lib/api-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  GitLabConnectionStatus,
  type GitLabConnectionCheck,
  type WorkingGitLabConnection,
} from "@/packages/integrations/connecting-repositories/gitlab-connection-status";
import { GitLabEgressAddresses } from "@/packages/integrations/connecting-repositories/gitlab-egress-addresses";
import { GitLabServerConnectionPanel } from "@/packages/integrations/connecting-repositories/gitlab-server-connection-panel";
import { gitlabServerConnectionPanelMessages as messages } from "@/packages/integrations/connecting-repositories/gitlab-server-connection-panel.messages";

import { useAccountSyncs } from "./use-account-syncs";
import { gitlabConnectionsQueryKey, useGitLabConnections } from "./use-gitlab-server-connection";

const connectionsApi = createApiClient().api.orgs[":organizationSlug"].gitlab.connections;

type SavedConnection = NonNullable<ReturnType<typeof useGitLabConnections>["data"]>[number];

const checksQueryKey = (organizationSlug: string) =>
  ["gitlab", organizationSlug, "connection-check"] as const;

function checkQueryKey(
  organizationSlug: string,
  connection: Pick<SavedConnection, "id" | "updatedAt">,
) {
  return [...checksQueryKey(organizationSlug), connection.id, connection.updatedAt];
}

/**
 * The live check of each connection. Asked when the row opens, because a token can stop working at
 * any time after it was saved. The answers stay after the row closes, and opening it asks again.
 */
function useConnectionChecks(
  organizationSlug: string,
  connections: readonly SavedConnection[],
  expanded: boolean,
) {
  const queryClient = useQueryClient();
  const checks = useQueries({
    queries: connections.map((connection) => ({
      queryKey: checkQueryKey(organizationSlug, connection),
      enabled: expanded,
      staleTime: Number.POSITIVE_INFINITY,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const response = await connectionsApi[":connectionId"].check.$get(
          { param: { organizationSlug, connectionId: connection.id } },
          { init: { signal } },
        );
        if (response.status === 404) {
          // Removed elsewhere since this page loaded.
          await queryClient.invalidateQueries({
            queryKey: gitlabConnectionsQueryKey(organizationSlug),
          });
          return null;
        }
        if (!response.ok) {
          throw new Error("gitlab_connection_check_failed");
        }
        return response.json();
      },
    })),
  });
  return checks.map((check): GitLabConnectionCheck | null =>
    check.isFetching ? "checking" : check.isError ? "unavailable" : (check.data ?? null),
  );
}

/** Loads the addresses that our GitLab traffic comes from, once a form shows them. */
function WorkspaceGitLabEgressAddresses({ organizationSlug }: { organizationSlug: string }) {
  const { client } = useGoSvcClient();
  const addresses = useQuery({
    queryKey: ["gitlab", organizationSlug, "egress"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) =>
      (await client.gitlab.egressOrg(organizationSlug, { signal })).allowlist,
  });
  return <GitLabEgressAddresses addresses={addresses.data ?? []} isLoading={addresses.isPending} />;
}

/** Fetches again whatever shows the connections or reads repositories through the default one. */
function refreshGitLab(queryClient: QueryClient, organizationSlug: string) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: gitlabConnectionsQueryKey(organizationSlug),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: ["gitlab", organizationSlug, "connection"],
      exact: true,
    }),
    queryClient.invalidateQueries({ queryKey: ["gitlab-projects", organizationSlug] }),
    queryClient.invalidateQueries({ queryKey: ["chat-repositories", organizationSlug] }),
  ]);
}

export function WorkspaceGitLabServerConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const syncs = useAccountSyncs(organizationSlug, "gitlab");
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const connectionsQuery = useGitLabConnections(organizationSlug);
  const connections = connectionsQuery.data ?? [];
  const checks = useConnectionChecks(organizationSlug, connections, expanded);
  const isRefused = checks.some(
    (check) => check !== null && typeof check === "object" && !check.working,
  );

  return (
    <GitLabServerConnectionPanel
      syncs={syncs}
      connections={connections}
      isLoading={connectionsQuery.isLoading}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      expanded={expanded}
      onExpandedChange={(open) => {
        setExpanded(open);
        if (!open) {
          // Stops checks still waiting on the servers, and asks again when the row next opens.
          const queryKey = checksQueryKey(organizationSlug);
          void queryClient.cancelQueries({ queryKey });
          void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
        }
      }}
      outgoingAddresses={<WorkspaceGitLabEgressAddresses organizationSlug={organizationSlug} />}
      state={checks.includes("checking") ? "checking" : isRefused ? "key-refused" : null}
      renderStatus={({ id }) => {
        const index = connections.findIndex((item) => item.id === id);
        const connection = connections[index];
        return connection ? (
          <GitLabConnectionStatus
            check={checks[index] ?? null}
            maskedTokenSuffix={connection.maskedTokenSuffix}
          />
        ) : null;
      }}
      onSave={async (connectionId, json) => {
        const response = connectionId
          ? await connectionsApi[":connectionId"].$put({
              param: { organizationSlug, connectionId },
              json,
            })
          : await connectionsApi.$post({ param: { organizationSlug }, json });
        if (!response.ok) {
          throw new Error(await readApiError(response, intl.formatMessage(messages.saveFailed)));
        }
        const body = await response.json();
        const saved = "gitlabConnection" in body ? body : null;
        // Saving has just checked the connection, so the open row needn't check it again.
        if (saved) {
          const result: WorkingGitLabConnection = { working: true, ...saved.check };
          queryClient.setQueryData(checkQueryKey(organizationSlug, saved.gitlabConnection), result);
        }
        await refreshGitLab(queryClient, organizationSlug);
        return saved?.gitlabConnection.id;
      }}
      onMakeDefault={async (connectionId) => {
        const response = await connectionsApi[":connectionId"].default.$post({
          param: { organizationSlug, connectionId },
        });
        if (!response.ok) {
          throw new Error(await readApiError(response, intl.formatMessage(messages.defaultFailed)));
        }
        await refreshGitLab(queryClient, organizationSlug);
      }}
      onDisconnect={async (connectionId) => {
        const response = await connectionsApi[":connectionId"].$delete({
          param: { organizationSlug, connectionId },
        });
        // Already removed elsewhere since this page loaded: the outcome is the same.
        if (!response.ok && response.status !== 404) {
          throw new Error(await readApiError(response, ""));
        }
        await refreshGitLab(queryClient, organizationSlug);
      }}
    />
  );
}
