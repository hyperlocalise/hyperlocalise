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

import { cmsErrorMessage } from "@/lib/go-svc/go-svc-cms-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { STORYBLOK_PIPES_SLUG } from "@/lib/storyblok/constants";
import { StoryblokConnectionPanel } from "@/packages/integrations/connecting-content-systems/storyblok-connection-panel";
import { storyblokConnectionPanelMessages as messages } from "@/packages/integrations/connecting-content-systems/storyblok-connection-panel.messages";

import { useAccountSyncs } from "./use-account-syncs";
import { useConnectedService } from "./use-connected-service";

export function WorkspaceStoryblokConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const syncs = useAccountSyncs(organizationSlug, STORYBLOK_PIPES_SLUG);
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const queryKey = ["storyblok-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.listStoryblokConnections(organizationSlug, { signal });
      return body.storyblokConnections;
    },
  });
  const connection = connectionsQuery.data?.[0] ?? null;
  const service = useConnectedService(
    STORYBLOK_PIPES_SLUG,
    connection?.validationStatus === "valid",
  );

  return (
    <StoryblokConnectionPanel
      service={service}
      syncs={syncs}
      connection={connection}
      isLoading={connectionsQuery.isPending}
      isError={connectionsQuery.isError}
      canManage={!disabled}
      isReady={!loading}
      onDiscover={async (input) => {
        try {
          const body = await client.cms.discoverStoryblok(organizationSlug, {
            ...input,
            connectionId: input.accessToken ? undefined : connection?.id,
          });
          return body.storyblokDiscovery;
        } catch (error) {
          throw new Error(cmsErrorMessage(error, intl.formatMessage(messages.discoverFailed)));
        }
      }}
      onSave={async ({ accessToken, ...fields }) => {
        try {
          if (connection) {
            await client.cms.updateStoryblokConnection(organizationSlug, connection.id, {
              ...fields,
              ...(accessToken ? { accessToken } : {}),
            });
          } else {
            await client.cms.createStoryblokConnection(organizationSlug, {
              ...fields,
              accessToken: accessToken ?? "",
              enabled: true,
            });
          }
        } catch (error) {
          const limitReached =
            error instanceof GoSvcClientError && error.code === "workspace_resource_limit_reached";
          throw new Error(
            cmsErrorMessage(
              error,
              intl.formatMessage(limitReached ? messages.saveLimitReached : messages.saveFailed),
            ),
          );
        }
        await queryClient.invalidateQueries({ queryKey });
      }}
      onDisconnect={async () => {
        if (!connection) return;
        try {
          await client.cms.deleteStoryblokConnection(organizationSlug, connection.id);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, ""), { cause: error });
        }
        await queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
