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

import { createElement, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import type { ConnectionPanelProps } from "@/packages/integrations/browsing-integrations/service-connection";

import { usePipesStatus } from "./pipes-connection-panel";
import { useAccountSyncs } from "./use-account-syncs";

export type ServiceConnectionPanelProps = { organizationSlug: string; disabled?: boolean };

/** Loads a product's connection while its row is on screen, and ends it. */
export function useServiceConnection({
  organizationSlug,
  provider,
  disconnectFailed,
  settingsKey,
  disabled = false,
}: ServiceConnectionPanelProps & {
  provider: PipesProviderSlug;
  /** What to say when a disconnect fails. */
  disconnectFailed: string;
  /** The query with the product's own settings, which a change makes out of date. */
  settingsKey?: readonly string[];
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [expanded, setExpanded] = useState(false);
  const status = usePipesStatus(organizationSlug, provider, expanded);
  const syncs = useAccountSyncs(organizationSlug, provider);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, provider),
    [intl, provider],
  );

  async function refresh() {
    await Promise.all(
      [["pipes", organizationSlug, provider], ...(settingsKey ? [settingsKey] : [])].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );
  }

  const panel: ConnectionPanelProps & { onDisconnect: () => Promise<void> } = {
    service: {
      name: summary?.name ?? provider,
      detail: summary?.detail ?? "",
      logo: summary?.logoSrc ? createElement(IntegrationLogo, { src: summary.logoSrc }) : null,
    },
    connection: {
      isLoading: status.isLoading,
      isError: status.isError,
      isConnected: Boolean(status.data?.connected),
      needsReauthorization: Boolean(status.data?.needsReauthorization),
      apiKeyLast4: status.data?.apiKeyLast4 ?? null,
    },
    syncs,
    canManage: !disabled,
    expanded,
    onExpandedChange: setExpanded,
    onDisconnect: async () => {
      try {
        await client.pipes.disconnect(organizationSlug, provider);
      } catch {
        throw new Error(disconnectFailed);
      }
      await refresh();
    },
  };
  return { panel, client, isReady: !loading, refresh };
}

/** Asks for the address of a product's sign-in page. */
export async function signInUrl(
  client: ReturnType<typeof useGoSvcClient>["client"],
  organizationSlug: string,
  provider: PipesProviderSlug,
  failed: string,
) {
  const { url } = await client.pipes.authorizeUrl(organizationSlug, provider).catch(() => ({
    url: "",
  }));
  if (!url) {
    throw new Error(failed);
  }
  return url;
}

/** A product that connects with a key, and with what else it needs, such as its region. */
export function useKeyedServiceConnection<Setting extends string = never>({
  setting,
  saveFailed,
  ...options
}: ServiceConnectionPanelProps & {
  provider: "braze" | "customer-io" | "iterable" | "loops";
  disconnectFailed: string;
  saveFailed: string;
  setting?: {
    name: "region" | "restEndpoint";
    is: (value: string) => value is Setting;
    loadFailed: string;
  };
}) {
  const { organizationSlug, provider } = options;
  const settingsKey = [provider, organizationSlug];
  const { panel, client, isReady, refresh } = useServiceConnection({ ...options, settingsKey });
  const saved = useQuery({
    queryKey: settingsKey,
    enabled: setting !== undefined && panel.expanded && panel.connection.isConnected && isReady,
    queryFn: async ({ signal }) => {
      if (!setting) return { value: null };
      const { settings } = await client.marketing
        .settings(organizationSlug, provider, { signal })
        .catch(() => {
          throw new Error(setting.loadFailed);
        });
      const value = Object.entries(settings ?? {}).find(([name]) => name === setting.name)?.[1];
      return { value: typeof value === "string" && setting.is(value) ? value : null };
    },
  });

  async function save(settings: Parameters<typeof client.marketing.saveSettings>[2]) {
    try {
      await client.marketing.saveSettings(organizationSlug, provider, settings);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, saveFailed));
    }
    await refresh();
  }

  return { panel: { ...panel, isReady }, savedSetting: saved.data?.value ?? null, save };
}
