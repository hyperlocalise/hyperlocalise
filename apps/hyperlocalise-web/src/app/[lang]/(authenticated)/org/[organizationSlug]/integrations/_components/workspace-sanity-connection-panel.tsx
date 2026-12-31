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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { cmsErrorMessage } from "@/lib/go-svc/go-svc-cms-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  isPipesProviderConnectable,
  supportsPipesApiKey,
  supportsPipesOAuth,
} from "@/lib/pipes/availability";
import { SANITY_PIPES_SLUG } from "@/lib/sanity/constants";
import { SanityConnectionPanel } from "@/packages/integrations/connecting-content-systems/sanity-connection-panel";
import { sanityConnectionPanelMessages as messages } from "@/packages/integrations/connecting-content-systems/sanity-connection-panel.messages";

import { usePipesProviderAvailability, usePipesStatus } from "./pipes-connection-panel";
import { useAccountSyncs } from "./use-account-syncs";
import { useConnectedService } from "./use-connected-service";

export function WorkspaceSanityConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const syncs = useAccountSyncs(organizationSlug, SANITY_PIPES_SLUG);
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [expanded, setExpanded] = useState(false);
  const { data: availability, ...availabilityQuery } = usePipesProviderAvailability(
    organizationSlug,
    SANITY_PIPES_SLUG,
  );
  const statusQuery = usePipesStatus(
    organizationSlug,
    SANITY_PIPES_SLUG,
    expanded,
    availabilityQuery.isSuccess,
  );
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const service = useConnectedService(SANITY_PIPES_SLUG);
  const projectsQuery = useQuery({
    queryKey: ["sanity-projects", organizationSlug],
    enabled: expanded && isConnected && !needsReauthorization && !loading,
    queryFn: async ({ signal }) => {
      const { projects } = await client.cms.listSanityProjects(organizationSlug, { signal });
      return projects;
    },
  });
  const refreshStatus = () =>
    queryClient.invalidateQueries({ queryKey: ["pipes", organizationSlug, SANITY_PIPES_SLUG] });

  return (
    <SanityConnectionPanel
      service={service}
      syncs={syncs}
      connection={{
        isLoading:
          availabilityQuery.isLoading || (availabilityQuery.isSuccess && statusQuery.isLoading),
        isError: statusQuery.isError,
        isConnected,
        needsReauthorization,
        apiKeyLast4: statusQuery.data?.apiKeyLast4 ?? null,
      }}
      methods={{
        // While this is unknown, the row stays usable, so that people can still paste a token.
        canConnect: availability ? isPipesProviderConnectable(availability) : true,
        canSignIn: availability ? supportsPipesOAuth(availability) : false,
        canUseToken: availability ? supportsPipesApiKey(availability) : true,
      }}
      projects={projectsQuery}
      canManage={!disabled}
      isReady={!loading}
      expanded={expanded}
      automationsLink={<OrgNavLink href={buildAutomationsPath(organizationSlug)} />}
      onExpandedChange={setExpanded}
      onConnect={async () => {
        const failed = intl.formatMessage(messages.authorizeUrlFailedToast);
        const { url } = await client.pipes
          .authorizeUrl(organizationSlug, SANITY_PIPES_SLUG)
          .catch((error: unknown) => {
            throw new Error(goSvcErrorMessage(error, failed));
          });
        if (!url.trim()) {
          throw new Error(failed);
        }
        window.location.href = url;
      }}
      onSaveToken={async (token) => {
        try {
          await client.cms.saveSanityToken(organizationSlug, token);
        } catch (error) {
          throw new Error(cmsErrorMessage(error, intl.formatMessage(messages.saveApiTokenFailed)));
        }
        await Promise.all([
          refreshStatus(),
          queryClient.invalidateQueries({
            queryKey: ["pipes", "availability", organizationSlug, SANITY_PIPES_SLUG],
          }),
        ]);
      }}
      onDisconnect={async () => {
        try {
          await client.pipes.disconnect(organizationSlug, SANITY_PIPES_SLUG);
        } catch {
          throw new Error(intl.formatMessage(messages.disconnectFailed));
        }
        await refreshStatus();
      }}
    />
  );
}
