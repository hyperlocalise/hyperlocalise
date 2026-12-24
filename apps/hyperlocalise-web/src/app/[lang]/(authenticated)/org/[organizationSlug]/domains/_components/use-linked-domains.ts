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

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

export function linkedDomainsQueryKey(organizationSlug: string) {
  return ["linked-domains", organizationSlug] as const;
}

export function useLinkedDomains(organizationSlug: string) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: linkedDomainsQueryKey(organizationSlug),
    queryFn: async () => {
      const { linkedDomains } = await client.domains.listLinkedDomains(organizationSlug);
      return linkedDomains;
    },
  });
}
