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
import { useEffect, useMemo, useState } from "react";
import { useAccessToken } from "@workos-inc/authkit-nextjs/components";
import { Pipes, WorkOsWidgets } from "@workos-inc/widgets";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import { closeReturnedSignInWindow } from "@/lib/pipes/sign-in-window";
import type { PipesConnectionStatus } from "@/lib/pipes/types";

import { IntegrationLogo } from "./integration-logo";
import { CollapsibleIntegrationRow } from "./integration-row";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { SimpleBrandIcon } from "./simple-brand-icon";

import "@radix-ui/themes/styles.css";
import "@workos-inc/widgets/styles.css";

export function usePipesProviderAvailability(
  organizationSlug: string,
  provider: PipesProviderSlug,
) {
  const { client: goSvcClient } = useGoSvcClient();
  return useQuery({
    queryKey: ["pipes", "availability", organizationSlug, provider],
    queryFn: async () => {
      try {
        const { availability } = await goSvcClient.pipes.availability(organizationSlug, provider);
        return availability;
      } catch {
        throw new Error("Failed to load Pipes availability");
      }
    },
    staleTime: 60_000,
  });
}

export function usePipesStatus(
  organizationSlug: string,
  provider: PipesProviderSlug,
  refetchWhileOpen = false,
  enabled = true,
) {
  const intl = useIntl();
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, provider),
    [intl, provider],
  );
  const providerName = summary?.name ?? provider;
  const { client: goSvcClient } = useGoSvcClient();

  return useQuery({
    queryKey: ["pipes", organizationSlug, provider],
    enabled,
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, provider);
        return pipe as PipesConnectionStatus;
      } catch {
        throw new Error(
          intl.formatMessage(pipesConnectionPanelMessages.fetchFailed, { providerName }),
        );
      }
    },
    refetchInterval: refetchWhileOpen ? 5_000 : false,
  });
}

export function PipesConnectionPanel({
  organizationSlug,
  provider,
  disabled,
  isLast = false,
  name,
  description,
}: {
  organizationSlug: string;
  provider: PipesProviderSlug;
  disabled?: boolean;
  isLast?: boolean;
  /** Replaces the provider's usual name, for example to tell a per-member sign-in apart. */
  name?: string;
  /** Replaces the provider's usual description, for example to say it isn't in use. */
  description?: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { getAccessToken, loading: accessTokenLoading } = useAccessToken();
  const [expanded, setExpanded] = useState(false);
  const statusQuery = usePipesStatus(organizationSlug, provider, expanded);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, provider),
    [intl, provider],
  );
  const providerName = summary?.name ?? provider;

  useEffect(() => closeReturnedSignInWindow(provider), [provider]);

  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);

  async function resolvePipesAuthToken() {
    const token = await getAccessToken();
    if (!token) {
      throw new Error(
        intl.formatMessage(pipesConnectionPanelMessages.tokenRequired, { providerName }),
      );
    }
    return token;
  }

  return (
    <CollapsibleIntegrationRow
      name={name ?? providerName}
      description={description ?? summary?.detail ?? ""}
      icon={
        summary?.logoSrc ? (
          <IntegrationLogo src={summary.logoSrc} />
        ) : summary?.icon ? (
          <SimpleBrandIcon icon={summary.icon} colored={isConnected} />
        ) : null
      }
      isConnected={isConnected}
      userIsAdmin={!disabled}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={statusQuery.isLoading || accessTokenLoading}
      isLast={isLast}
    >
      <div className="flex flex-col gap-3">
        {needsReauthorization ? (
          <p className="text-xs text-muted-foreground">
            <FormattedMessage
              {...pipesConnectionPanelMessages.reconnectHint}
              values={{ providerName }}
            />
          </p>
        ) : null}
        <WorkOsWidgets queryClient={queryClient}>
          <Pipes authToken={resolvePipesAuthToken} filter={{ slugs: [provider] }} />
        </WorkOsWidgets>
      </div>
    </CollapsibleIntegrationRow>
  );
}
