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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { FigmaConnectionPanel } from "@/packages/integrations/connecting-design-tools/figma-connection-panel";
import { figmaConnectionPanelMessages as messages } from "@/packages/integrations/connecting-design-tools/figma-connection-panel.messages";

import { useIsLocalHost, usePluginApiKeys } from "./use-plugin-api-keys";

export function WorkspaceFigmaConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [expanded, setExpanded] = useState(false);
  const apiKeys = usePluginApiKeys(organizationSlug, expanded);
  const showsTokens = useIsLocalHost();
  const queryKey = ["figma-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: async () => {
      const { figmaConnections } = await client.devTools.listFigmaConnections(organizationSlug);
      return figmaConnections;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const failWith = (error: unknown, fallback: string) =>
    new Error(goSvcErrorMessage(error, fallback), { cause: error });

  return (
    <FigmaConnectionPanel
      logo={<IntegrationLogo src="/images/figma-logo.svg" />}
      connections={connectionsQuery.data ?? []}
      isLoading={connectionsQuery.isPending}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      apiKeys={apiKeys}
      showsTokens={showsTokens}
      onExpandedChange={setExpanded}
      onAdd={async (connection) => {
        try {
          const { figmaConnection, connectionToken } = await client.devTools.createFigmaConnection(
            organizationSlug,
            { ...connection, enabled: true },
          );
          await refresh();
          return { connectionId: figmaConnection.id, token: connectionToken };
        } catch (error) {
          throw failWith(error, intl.formatMessage(messages.saveFailed));
        }
      }}
      onRegenerateToken={async (connectionId) => {
        try {
          const { connectionToken } = await client.devTools.regenerateFigmaConnectionToken(
            organizationSlug,
            connectionId,
          );
          await refresh();
          return connectionToken;
        } catch (error) {
          throw failWith(error, intl.formatMessage(messages.regenerateFailed));
        }
      }}
      onDisconnect={async (connectionId) => {
        try {
          await client.devTools.deleteFigmaConnection(organizationSlug, connectionId);
        } catch (error) {
          throw failWith(error, "");
        }
        await refresh();
      }}
    />
  );
}
