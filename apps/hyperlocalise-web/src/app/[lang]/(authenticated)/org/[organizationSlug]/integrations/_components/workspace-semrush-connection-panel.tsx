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

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { siSemrush } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { apiClient } from "@/lib/api-client-instance";
import { SemrushConnectionPanel } from "@/packages/integrations/connecting-seo-and-ads/semrush-connection-panel";
import { semrushConnectionPanelMessages as messages } from "@/packages/integrations/connecting-seo-and-ads/semrush-connection-panel.messages";

import { readApiFailure } from "./read-api-failure";

const connectionsApi = apiClient.api.orgs[":organizationSlug"]["semrush-connections"];

export function WorkspaceSemrushConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = ["semrush-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await connectionsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.fetchFailed));
      }
      return (await response.json()).semrushConnections;
    },
  });
  const connections = connectionsQuery.data ?? [];

  return (
    <SemrushConnectionPanel
      logo={<SimpleBrandIcon icon={siSemrush} colored={connections.length > 0} />}
      connections={connections}
      isLoading={connectionsQuery.isLoading}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      onAdd={async (connection) => {
        const response = await connectionsApi.$post({
          param: { organizationSlug },
          json: { ...connection, enabled: true, validate: true },
        });
        if (!response.ok) {
          const { message } = await readApiFailure(response);
          throw new Error(message || intl.formatMessage(messages.saveFailed));
        }
        const { semrushConnection } = await response.json();
        await queryClient.invalidateQueries({ queryKey });
        return semrushConnection.id;
      }}
      onDisconnect={async (connectionId) => {
        const response = await connectionsApi[":connectionId"].$delete({
          param: { organizationSlug, connectionId },
        });
        if (!response.ok) {
          const { error, message } = await readApiFailure(response);
          throw new Error(
            error === "semrush_connection_in_use"
              ? intl.formatMessage(messages.deleteInUse)
              : (message ?? ""),
          );
        }
        await queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
