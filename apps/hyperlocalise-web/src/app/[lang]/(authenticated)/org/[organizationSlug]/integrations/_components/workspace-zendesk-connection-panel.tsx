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
import { useIntl, type MessageDescriptor } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import { ZendeskConnectionPanel } from "@/packages/integrations/connecting-content-systems/zendesk-connection-panel";
import { zendeskConnectionPanelMessages as messages } from "@/packages/integrations/connecting-content-systems/zendesk-connection-panel.messages";

import { useAccountSyncs } from "./use-account-syncs";
import { readApiFailure } from "./read-api-failure";
import { useConnectedService } from "./use-connected-service";

const ERROR_MESSAGES: Record<string, MessageDescriptor> = {
  invalid_zendesk_connection_payload: messages.invalidPayload,
  zendesk_invalid_credentials: messages.invalidCredentials,
  zendesk_account_not_found: messages.accountNotFound,
  zendesk_access_denied: messages.accessDenied,
  zendesk_help_center_already_connected: messages.alreadyConnected,
};

const connectionsApi = apiClient.api.orgs[":organizationSlug"]["zendesk-connections"];

export function WorkspaceZendeskConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const syncs = useAccountSyncs(organizationSlug, "zendesk");
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = ["zendesk-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await connectionsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.fetchFailed));
      }
      return (await response.json()).zendeskConnections;
    },
  });
  const connections = connectionsQuery.data ?? [];
  const service = useConnectedService("zendesk", connections.length > 0);

  return (
    <ZendeskConnectionPanel
      syncs={syncs}
      service={service}
      connections={connections}
      isLoading={connectionsQuery.isPending}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      onRetry={() => void connectionsQuery.refetch()}
      onSave={async ({ clientId, clientSecret, ...form }, connectionId) => {
        const displayName = form.displayName || service.name;
        const response = connectionId
          ? await connectionsApi[":connectionId"].$patch({
              param: { organizationSlug, connectionId },
              json: {
                displayName,
                ...(clientSecret ? { credentials: { clientId, clientSecret } } : {}),
              },
            })
          : await connectionsApi.$post({
              param: { organizationSlug },
              json: {
                clientId,
                clientSecret,
                displayName,
                subdomain: form.subdomain,
                helpCenterSubdomain: form.helpCenterSubdomain || undefined,
              },
            });
        if (!response.ok) {
          const { error = "" } = await readApiFailure(response);
          throw new Error(intl.formatMessage(ERROR_MESSAGES[error] ?? messages.saveFailed));
        }
        const { zendeskConnection } = await response.json();
        await queryClient.invalidateQueries({ queryKey });
        return zendeskConnection.id;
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
