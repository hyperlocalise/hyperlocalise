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
import { useQuery } from "@tanstack/react-query";

import { contentSyncProviderSchema } from "@/lib/agents/content-sync/content-sync-types";
import { apiClient } from "@/lib/api-client-instance";
import type { AccountSyncs } from "@/lib/projects/content-sync/account-syncs";

/** How the syncs that use one service are doing. The rows share one request. */
export function useAccountSyncs(
  organizationSlug: string,
  /** The service as Pipes or a sync names it: `customer-io` and `customer_io` are the same one. */
  service: string,
): AccountSyncs | null {
  const provider = contentSyncProviderSchema.safeParse(service.replaceAll("-", "_")).data;
  const { data } = useQuery({
    queryKey: ["account-syncs", organizationSlug],
    enabled: provider !== undefined,
    // The row is as useful without it, so a failure shows nothing.
    retry: 1,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["account-syncs"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load how the syncs are doing");
      }
      return (await response.json()).accountSyncs;
    },
  });
  return data?.find((syncs) => syncs.provider === provider) ?? null;
}
