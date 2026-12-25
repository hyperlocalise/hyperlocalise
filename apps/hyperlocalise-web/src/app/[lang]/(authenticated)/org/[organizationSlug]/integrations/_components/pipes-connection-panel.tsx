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

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccessToken } from "@workos-inc/authkit-nextjs/components";
import { FormattedMessage, useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { PipesWidget } from "@/components/pipes-widget/pipes-widget";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import { closeReturnedSignInWindow } from "@/lib/pipes/sign-in-window";
import type { PipesConnectionStatus } from "@/lib/pipes/types";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { reconnectHintMessages } from "@/packages/integrations/browsing-integrations/reconnect-hint.messages";

import { useAccountSyncs } from "./use-account-syncs";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";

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
        throw new Error("Couldn't load Pipes availability");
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
  name,
  description,
}: {
  organizationSlug: string;
  provider: PipesProviderSlug;
  disabled?: boolean;
  /** Replaces the provider's usual name, for example to tell a per-member sign-in apart. */
  name?: string;
  /** Replaces the provider's usual description, for example to say it isn't in use. */
  description?: string;
}) {
  const intl = useIntl();
  const { getAccessToken, loading: accessTokenLoading } = useAccessToken();
  const syncs = useAccountSyncs(organizationSlug, provider);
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
      state={needsReauthorization ? "sign-in-expired" : isConnected ? "connected" : null}
      syncs={syncs}
      userIsAdmin={!disabled}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={statusQuery.isLoading || accessTokenLoading}
    >
      <Rows spacing="1.5u">
        {needsReauthorization ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...reconnectHintMessages.reconnectHint} values={{ providerName }} />
          </Text>
        ) : null}
        <EditOnly>
          <PipesWidget provider={provider} authToken={resolvePipesAuthToken} />
        </EditOnly>
      </Rows>
    </CollapsibleIntegrationRow>
  );
}
