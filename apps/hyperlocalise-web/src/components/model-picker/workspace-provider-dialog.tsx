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
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { formatModelName } from "@/lib/models/format-model-name";
import { defaultModelByProvider } from "@/lib/providers/shared/catalog";
import {
  capabilities,
  choiceProviderLabel,
  isMachineTranslationProvider,
  ownKeyMachineTranslationEngines,
  type ModelChoice,
  type OwnKeyMachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";
import { ProviderDialog } from "@/packages/ai/choosing-models/provider-dialog";

import { modelMessages as m } from "./model-picker.messages";
import type { ModelSettings } from "./use-model-settings";

export const visibleProviders = ["openai", "anthropic", "gemini"] as const;

/** Machine translation engines a workspace can connect a key for. */
export const engineProviders = ownKeyMachineTranslationEngines.map((engine) => engine.provider);

/** A provider whose key a workspace can connect. */
export type KeyProvider = LlmProvider | OwnKeyMachineTranslationProvider;

const runsOnKey = (choice: ModelChoice, provider: KeyProvider) =>
  choice.source === "byok" && choice.provider === provider;

const engineKeyHelp = {
  deepl: m.deeplKeyHelp,
  google_translate: m.googleTranslateKeyHelp,
} as const satisfies Record<OwnKeyMachineTranslationProvider, unknown>;

/** Saves the workspace's provider keys from the dialog. */
export function WorkspaceProviderDialog({
  organizationSlug,
  settings,
  machineTranslation = false,
  initialProvider,
  onClose,
}: {
  organizationSlug: string;
  settings: ModelSettings;
  /** Offers machine translation engines too, which only translation can use. */
  machineTranslation?: boolean;
  initialProvider?: KeyProvider;
  onClose: (chooseModel?: boolean) => void;
}) {
  const intl = useIntl();
  const { formatMessage: t } = intl;
  const client = useQueryClient();
  const route = apiClient.api.orgs[":organizationSlug"]["provider-credential"];
  const param = { organizationSlug };
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] });
  // A provider that isn't offered to new workspaces can still be managed once it is connected.
  const ids: readonly KeyProvider[] = initialProvider
    ? [initialProvider]
    : [...visibleProviders, ...(machineTranslation ? engineProviders : [])];
  return (
    <ProviderDialog
      providers={ids.map((id) => {
        const connection = [...settings.connections, ...settings.engineConnections].find(
          (item) => item.provider === id,
        );
        return {
          id,
          name: choiceProviderLabel(id),
          ...(isMachineTranslationProvider(id)
            ? { keyHelp: t(engineKeyHelp[id]) }
            : { checkedWith: formatModelName(defaultModelByProvider[id]) }),
          connection: connection ? { keyHint: connection.maskedApiKeySuffix } : undefined,
          usedBy: [
            ...capabilities
              .filter((capability) => runsOnKey(settings.preferences[capability], id))
              .map((capability) => t(m[capability])),
            ...Object.entries(settings.preferences.translationByLocale)
              .filter(([, choice]) => runsOnKey(choice, id))
              .map(([locale]) => formatLocaleDisplayName(intl, locale)),
          ],
        };
      })}
      initialProvider={initialProvider}
      onSave={async (provider, apiKey) => {
        const response = isMachineTranslationProvider(provider)
          ? await route.engines.$put({ param, json: { provider, apiKey } })
          : await route.$put({
              param,
              json: { provider, apiKey, defaultModel: defaultModelByProvider[provider] },
            });
        if (!response.ok) throw new Error("provider_update_failed");
        await refresh();
      }}
      onRemove={async (provider) => {
        const response = isMachineTranslationProvider(provider)
          ? await route.engines.$delete({ param, query: { provider } })
          : await route.$delete({ param, query: { provider } });
        if (!response.ok) throw new Error("provider_update_failed");
        await refresh();
      }}
      onClose={onClose}
    />
  );
}
