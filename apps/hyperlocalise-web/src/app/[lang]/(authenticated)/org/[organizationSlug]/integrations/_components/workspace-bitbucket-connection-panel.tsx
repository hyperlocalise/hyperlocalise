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

import { BITBUCKET_PIPES_SLUG } from "@/lib/bitbucket/constants";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { BitbucketConnection } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { BitbucketConnectionPanel } from "@/packages/integrations/connecting-repositories/bitbucket-connection-panel";
import { bitbucketConnectionPanelMessages as messages } from "@/packages/integrations/connecting-repositories/bitbucket-connection-panel.messages";

import { useAccountSyncs } from "./use-account-syncs";
import { useSignInWindow } from "./use-sign-in-window";

export function WorkspaceBitbucketConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const syncs = useAccountSyncs(organizationSlug, "bitbucket");
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [expanded, setExpanded] = useState(false);
  const queryKey = ["bitbucket", organizationSlug, "connection"];
  const connectionQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: async () => {
      try {
        return (await client.devTools.getBitbucketConnection(organizationSlug)).bitbucketConnection;
      } catch (error) {
        // This person's role can't see it.
        if (error instanceof GoSvcClientError && error.status === 403) return null;
        throw error;
      }
    },
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey });
    // The project Sync panels list repositories through this connection.
    await queryClient.invalidateQueries({ queryKey: ["project-content-sync", organizationSlug] });
  }

  const signIn = useSignInWindow(BITBUCKET_PIPES_SLUG, async () => {
    await refresh();
    // People can also close the window without signing in.
    const connection = queryClient.getQueryData<BitbucketConnection | null>(queryKey);
    if (connection?.connected) setExpanded(true);
  });

  return (
    <BitbucketConnectionPanel
      syncs={syncs}
      connection={connectionQuery.data ?? null}
      isLoading={connectionQuery.isPending}
      isError={connectionQuery.isError}
      canManage={!disabled}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={() =>
        signIn(async () => {
          const { url } = await client.devTools
            .bitbucketAuthorizeUrl(organizationSlug)
            .catch(() => ({ url: "" }));
          if (!url) throw new Error(intl.formatMessage(messages.connectFailed));
          return url;
        })
      }
      onDisconnect={async () => {
        try {
          await client.devTools.disconnectBitbucket(organizationSlug);
        } catch (error) {
          throw new Error(intl.formatMessage(messages.disconnectFailed), { cause: error });
        }
        await refresh();
      }}
    />
  );
}
