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

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ConnectedAgents } from "@/packages/workspace/connecting-agents/connected-agents";

/** Loads the signed-in person's own MCP agents in this workspace, and disconnects them. */
export function ConnectedAgentsSection({ organizationSlug }: { organizationSlug: string }) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const queryKey = ["connected-agents", organizationSlug];
  const query = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: ({ signal }) => client.connectedAgent.list(organizationSlug, { signal }),
  });

  return (
    <ConnectedAgents
      agents={query.data}
      loadFailed={query.isLoadingError}
      onRetry={() => void query.refetch()}
      onDisconnect={async (agentId) => {
        await withGoSvcErrorReason(client.connectedAgent.disconnect(organizationSlug, agentId));
        void queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
