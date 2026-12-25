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

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { apiClient } from "@/lib/api-client-instance";
import { CanvaConnectionPanel } from "@/packages/integrations/connecting-design-tools/canva-connection-panel";
import { canvaConnectionPanelMessages as messages } from "@/packages/integrations/connecting-design-tools/canva-connection-panel.messages";

import { readApiFailure } from "./read-api-failure";
import { useIsLocalHost, usePluginApiKeys } from "./use-plugin-api-keys";

const connectionsApi = apiClient.api.orgs[":organizationSlug"]["canva-connections"];

export function WorkspaceCanvaConnectionPanel({
  organizationSlug,
  disabled = false,
  claimId,
}: {
  organizationSlug: string;
  disabled?: boolean;
  /** The request of a Canva app that waits for a connection. */
  claimId?: string | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(Boolean(claimId));
  const apiKeys = usePluginApiKeys(organizationSlug, expanded);
  const showsTokens = useIsLocalHost();
  const queryKey = ["canva-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await connectionsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.fetchFailed));
      }
      return (await response.json()).canvaConnections;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  return (
    <CanvaConnectionPanel
      logo={<IntegrationLogo src="/images/canva-logo.svg" />}
      connections={connectionsQuery.data ?? []}
      isLoading={connectionsQuery.isLoading}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      apiKeys={apiKeys}
      showsTokens={showsTokens}
      onExpandedChange={setExpanded}
      onAdd={async (connection) => {
        const response = await connectionsApi.$post({
          param: { organizationSlug },
          json: { ...connection, enabled: true },
        });
        if (!response.ok) {
          const { message } = await readApiFailure(response);
          throw new Error(message || intl.formatMessage(messages.saveFailed));
        }
        const { canvaConnection, connectionToken } = await response.json();
        await refresh();
        return { connectionId: canvaConnection.id, token: connectionToken };
      }}
      onRegenerateToken={async (connectionId) => {
        const response = await connectionsApi[":connectionId"]["regenerate-token"].$post({
          param: { organizationSlug, connectionId },
        });
        if (!response.ok) {
          const { message } = await readApiFailure(response);
          throw new Error(message || intl.formatMessage(messages.regenerateFailed));
        }
        const { connectionToken } = await response.json();
        await refresh();
        return connectionToken;
      }}
      onDisconnect={async (connectionId) => {
        const response = await connectionsApi[":connectionId"].$delete({
          param: { organizationSlug, connectionId },
        });
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).message ?? "");
        }
        await refresh();
      }}
      onAuthorize={
        claimId
          ? async (connectionId) => {
              const response = await connectionsApi[":connectionId"]["complete-claim"].$post({
                param: { organizationSlug, connectionId },
                json: { claimId },
              });
              if (!response.ok) {
                const { message } = await readApiFailure(response);
                throw new Error(message || intl.formatMessage(messages.authorizeFailed));
              }
              await refresh();
            }
          : undefined
      }
    />
  );
}
