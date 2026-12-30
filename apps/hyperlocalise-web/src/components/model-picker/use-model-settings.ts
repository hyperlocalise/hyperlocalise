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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";
import type { ModelPreferenceUpdate } from "@/lib/providers/shared/model-preferences";

const modelSettingsKey = (organizationSlug: string) =>
  ["provider-credential", organizationSlug, "models"] as const;

export function useModelSettings(organizationSlug: string, enabled = true) {
  return useQuery({
    queryKey: modelSettingsKey(organizationSlug),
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

/** Saves the model of a task or a language, and shows it wherever model settings are in use. */
export function useSaveModelPreference(organizationSlug: string) {
  const client = useQueryClient();
  return async (update: ModelPreferenceUpdate) => {
    try {
      const res = await apiClient.api.orgs[":organizationSlug"]["provider-credential"].models.$put({
        param: { organizationSlug },
        json: update,
      });
      if (!res.ok) throw new Error("model_save_failed");
      const { preferences } = await res.json();
      client.setQueryData<ModelSettings>(
        modelSettingsKey(organizationSlug),
        (settings) => settings && { ...settings, preferences },
      );
    } finally {
      void client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] });
    }
  };
}
