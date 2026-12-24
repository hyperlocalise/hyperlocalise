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
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";

export function useModelSettings(organizationSlug: string, enabled = true) {
  return useQuery({
    queryKey: ["provider-credential", organizationSlug, "models"],
    enabled,
    queryFn: async () => {
      const res = await apiClient.api.orgs[":organizationSlug"]["provider-credential"].models.$get({
        param: { organizationSlug },
      });
      if (!res.ok) throw new Error("model_settings_unavailable");
      return (await res.json()).models;
    },
  });
}

export type ModelSettings = NonNullable<ReturnType<typeof useModelSettings>["data"]>;
