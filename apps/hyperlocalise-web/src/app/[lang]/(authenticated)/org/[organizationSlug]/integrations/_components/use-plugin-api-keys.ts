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

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

const REQUIRED_PERMISSIONS = ["files:read", "files:write", "jobs:read", "jobs:write"];

/** The API keys that a design plugin can use, loaded once its row is open. */
export function usePluginApiKeys(organizationSlug: string, enabled: boolean) {
  const { client } = useGoSvcClient();
  const { data = [] } = useQuery({
    queryKey: ["api-keys", organizationSlug, "for-plugins"],
    queryFn: async () => {
      const { apiKeys } = await client.apiKey.list(organizationSlug);
      return (apiKeys ?? []).filter(
        ({ revokedAt, permissions }) =>
          !revokedAt && REQUIRED_PERMISSIONS.every((needed) => permissions.includes(needed)),
      );
    },
    enabled,
  });
  return data;
}

/** Whether people develop the plugins on this computer. Only then do they need a token. */
export function useIsLocalHost() {
  const [isLocalHost, setIsLocalHost] = useState(false);
  useEffect(() => {
    setIsLocalHost(["localhost", "127.0.0.1"].includes(window.location.hostname));
  }, []);
  return isLocalHost;
}
