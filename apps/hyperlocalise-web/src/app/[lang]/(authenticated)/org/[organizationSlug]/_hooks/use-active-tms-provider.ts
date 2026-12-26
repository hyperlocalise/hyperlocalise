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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useQuery } from "@tanstack/react-query";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { apiClient } from "@/lib/api-client-instance";
import type { ExternalTmsProviderKind } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

export type ActiveTmsProviderConnection = {
  providerKind: ExternalTmsProviderKind;
  displayName: string;
  validationStatus: string;
  validationMessage: string | null;
};

export const TMS_PROVIDER_CONNECTION_STALE_TIME_MS = 60_000;

export function activeTmsProviderQueryKey(organizationSlug: string) {
  return ["tms-provider-connection", organizationSlug] as const;
}

export async function fetchActiveTmsProviderConnection(
  organizationSlug: string,
): Promise<ActiveTmsProviderConnection | null> {
  const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].connection.$get({
    param: { organizationSlug },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Couldn't load TMS connection (${response.status})`);
  }

  const body = (await response.json()) as { connection: ActiveTmsProviderConnection };
  return body.connection;
}

export function useActiveTmsProvider(
  organizationSlug: string,
  options?: { initialData?: ActiveTmsProviderConnection | null; enabled?: boolean },
) {
  // Provider connections are closed to a vendor, so nothing is asked for.
  const isVendor = useOptionalAppShellSession()?.isVendor ?? false;
  const externalTmsEnabled = useExternalTmsEnabled();
  const enabled = externalTmsEnabled && !isVendor && (options?.enabled ?? true);
  return useQuery({
    queryKey: activeTmsProviderQueryKey(organizationSlug),
    queryFn: () => fetchActiveTmsProviderConnection(organizationSlug),
    initialData: options?.initialData,
    staleTime: TMS_PROVIDER_CONNECTION_STALE_TIME_MS,
    enabled,
    // Without external TMS access the answer is known: nothing is connected.
    placeholderData: externalTmsEnabled ? undefined : null,
    select: (connection) => (enabled ? connection : null),
  });
}
