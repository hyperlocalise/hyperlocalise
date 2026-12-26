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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { createApiClient } from "@/lib/api-client";
import { readApiError } from "@/lib/api-error";
import {
  isMcpServerToolsFailure,
  McpServerAllowedTools,
} from "@/packages/integrations/connecting-mcp-servers/mcp-server-allowed-tools";
import { McpServerConnectionPanel } from "@/packages/integrations/connecting-mcp-servers/mcp-server-connection-panel";
import { mcpServerConnectionPanelMessages as messages } from "@/packages/integrations/connecting-mcp-servers/mcp-server-connection-panel.messages";

const connectionsApi = createApiClient().api.orgs[":organizationSlug"]["mcp-server-connections"];

const connectionsQueryKey = (organizationSlug: string) => [
  "mcp-server-connections",
  organizationSlug,
];

/** Asks a server for its tools when people open the list. */
function WorkspaceMcpServerAllowedTools({
  organizationSlug,
  connectionId,
  allowedTools,
  disabled,
  defaultOpen,
}: {
  organizationSlug: string;
  connectionId: string;
  allowedTools: string[];
  disabled: boolean;
  defaultOpen: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(defaultOpen);
  const param = { organizationSlug, connectionId };
  const toolsQuery = useQuery({
    queryKey: ["mcp-server-tools", organizationSlug, connectionId],
    enabled: open && !disabled,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await connectionsApi[":connectionId"].tools.$get(
        { param },
        { init: { signal } },
      );
      const body = await response.json();
      if (!("mcpServerTools" in body)) {
        throw new Error(body.error);
      }
      return body.mcpServerTools;
    },
  });
  const code = toolsQuery.isFetching ? undefined : toolsQuery.error?.message;

  return (
    <McpServerAllowedTools
      allowedTools={allowedTools}
      tools={toolsQuery.data}
      failure={code === undefined ? null : isMcpServerToolsFailure(code) ? code : "other"}
      open={open}
      disabled={disabled}
      onOpenChange={setOpen}
      onRetry={() => void toolsQuery.refetch()}
      onSave={async (names) => {
        const response = await connectionsApi[":connectionId"].$patch({
          param,
          json: { allowedTools: names },
        });
        if (!response.ok) {
          throw new Error("save_failed");
        }
        await queryClient.invalidateQueries({ queryKey: connectionsQueryKey(organizationSlug) });
      }}
    />
  );
}

export function WorkspaceMcpServerConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = connectionsQueryKey(organizationSlug);
  // Set before the list loads again, because the tools of a new server open when they appear.
  const [addedConnectionId, setAddedConnectionId] = useState<string | null>(null);
  const connectionsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await connectionsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.fetchFailed));
      }
      return (await response.json()).mcpServerConnections;
    },
  });
  const connections = connectionsQuery.data ?? [];

  return (
    <McpServerConnectionPanel
      connections={connections}
      isLoading={connectionsQuery.isLoading}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      renderTools={({ id }) => (
        <WorkspaceMcpServerAllowedTools
          organizationSlug={organizationSlug}
          connectionId={id}
          allowedTools={connections.find((connection) => connection.id === id)?.allowedTools ?? []}
          disabled={disabled}
          defaultOpen={id === addedConnectionId}
        />
      )}
      onAdd={async (server) => {
        const response = await connectionsApi.$post({
          param: { organizationSlug },
          json: { ...server, enabled: true },
        });
        if (!response.ok) {
          throw new Error(await readApiError(response, intl.formatMessage(messages.saveFailed)));
        }
        const { mcpServerConnection } = await response.json();
        setAddedConnectionId(mcpServerConnection.id);
        await queryClient.invalidateQueries({ queryKey });
        return mcpServerConnection.id;
      }}
      onDisconnect={async (connectionId) => {
        const response = await connectionsApi[":connectionId"].$delete({
          param: { organizationSlug, connectionId },
        });
        if (!response.ok) {
          throw new Error("");
        }
        await queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
