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
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import type { LlmProvider } from "@/lib/database/types";
import { formatModelName } from "@/lib/models/format-model-name";
import {
  defaultModelByProvider,
  llmProviderContentEditoralog as catalog,
} from "@/lib/providers/shared/catalog";
import { capabilities } from "@/lib/providers/shared/model-preferences";
import { ProviderDialog } from "@/packages/choosing-models/provider-dialog";

import { modelMessages as m } from "./model-picker.messages";
import type { ModelSettings } from "./use-model-settings";

export const visibleProviders = ["openai", "anthropic", "gemini"] as const;

/** Saves the workspace's provider keys from the dialog. */
export function WorkspaceProviderDialog({
  organizationSlug,
  settings,
  initialProvider,
  onClose,
}: {
  organizationSlug: string;
  settings: ModelSettings;
  initialProvider?: LlmProvider;
  onClose: (chooseModel?: boolean) => void;
}) {
  const { formatMessage: t } = useIntl();
  const client = useQueryClient();
  const route = apiClient.api.orgs[":organizationSlug"]["provider-credential"];
  const param = { organizationSlug };
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] });
  // A provider that isn't offered to new workspaces can still be managed once it is connected.
  const ids: readonly LlmProvider[] = initialProvider ? [initialProvider] : visibleProviders;
  return (
    <ProviderDialog
      providers={ids.map((id) => {
        const connection = settings.connections.find((item) => item.provider === id);
        return {
          id,
          name: catalog[id].label,
          checkedWith: formatModelName(defaultModelByProvider[id]),
          connection: connection ? { keyHint: connection.maskedApiKeySuffix } : undefined,
          usedBy: capabilities
            .filter(
              (capability) =>
                settings.preferences[capability].source === "byok" &&
                settings.preferences[capability].provider === id,
            )
            .map((capability) => t(m[capability])),
        };
      })}
      initialProvider={initialProvider}
      onSave={async (provider, apiKey) => {
        const response = await route.$put({
          param,
          json: { provider, apiKey, defaultModel: defaultModelByProvider[provider] },
        });
        if (!response.ok) throw new Error("provider_update_failed");
        await refresh();
      }}
      onRemove={async (provider) => {
        const response = await route.$delete({ param, query: { provider } });
        if (!response.ok) throw new Error("provider_update_failed");
        await refresh();
      }}
      onClose={onClose}
    />
  );
}
