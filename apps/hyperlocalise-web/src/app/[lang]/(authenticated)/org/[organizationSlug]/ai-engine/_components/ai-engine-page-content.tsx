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
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useIntl } from "react-intl";

import { engineNote } from "@/components/model-picker/engine-note";
import { modelMessages as m } from "@/components/model-picker/model-picker.messages";
import { ModelName } from "@/components/model-picker/model-name";
import { useModelSettings } from "@/components/model-picker/use-model-settings";
import { WorkspaceModelPicker } from "@/components/model-picker/workspace-model-picker";
import {
  engineProviders,
  visibleProviders,
  WorkspaceProviderDialog,
  type KeyProvider,
} from "@/components/model-picker/workspace-provider-dialog";
import { SettingsItem } from "@/components/settings/settings-item";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { LockedNote } from "@/components/ui/locked";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { apiClient } from "@/lib/api-client-instance";
import {
  hyperlocaliseImageModelId,
  hyperlocaliseTranscribeModelId,
  hyperlocaliseTtsModelId,
  hyperlocaliseVideoModelId,
} from "@/lib/providers/managed-model-ids";
import {
  capabilities,
  choiceProviderLabel,
  isMachineTranslationChoice,
  translationModelFor,
  type ModelCapability,
  type ModelChoice,
  type ModelPreferenceUpdate,
} from "@/lib/providers/shared/model-preferences";
import { DefaultModels } from "@/packages/ai/setting-default-models/default-models";
import {
  IncludedModels,
  type IncludedModel,
} from "@/packages/ai/setting-default-models/included-models";
import { LanguageModels } from "@/packages/ai/setting-default-models/language-models";
import { ModelProviders } from "@/packages/ai/setting-default-models/model-providers";

import { aiEnginePageMessages as messages } from "./ai-engine-page-content.messages";

const INCLUDED_MODELS: IncludedModel[] = [
  { task: "tts", model: hyperlocaliseTtsModelId },
  { task: "transcribe", model: hyperlocaliseTranscribeModelId },
  { task: "image", model: hyperlocaliseImageModelId },
  { task: "video", model: hyperlocaliseVideoModelId },
];

/** The picker that is open: one of a task, or of a language with its own model. */
type PickerId = ModelCapability | `language:${string}`;

/** Only translation can use a machine translation engine. */
function toUpdate(capability: ModelCapability, choice: ModelChoice): ModelPreferenceUpdate | null {
  if (capability === "translation") return { capability, choice };
  return isMachineTranslationChoice(choice) ? null : { capability, choice };
}

export function AiEnginePageContent({
  organizationSlug,
  canManageAiEngine,
  canRunEvals = false,
}: {
  organizationSlug: string;
  canManageAiEngine: boolean;
  /** Admins and localization managers, once the workspace has evals. */
  canRunEvals?: boolean;
}) {
  const { formatMessage: t } = useIntl();
  const client = useQueryClient();
  const [provider, setProvider] = useState<KeyProvider>();
  const [openPicker, setOpenPicker] = useState<PickerId>();
  const query = useModelSettings(organizationSlug, canManageAiEngine);
  const settings = query.data;

  async function savePreference(update: ModelPreferenceUpdate) {
    try {
      const res = await apiClient.api.orgs[":organizationSlug"]["provider-credential"].models.$put({
        param: { organizationSlug },
        json: update,
      });
      if (!res.ok) throw new Error("model_save_failed");
      const { preferences } = await res.json();
      client.setQueryData(["provider-credential", organizationSlug, "models"], {
        ...settings,
        preferences,
      });
    } finally {
      void client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] });
    }
  }

  function describe(capability: ModelCapability) {
    const translation = settings?.preferences.translation;
    return capability === "translation" && translation && isMachineTranslationChoice(translation)
      ? `${t(m.translationHint)} ${engineNote(t, [translation])} ${t(m.laraEditorSuggestions)}`
      : t(m[`${capability}Hint`]);
  }

  const providers = Array.from(
    new Set<KeyProvider>([
      ...visibleProviders,
      ...(settings?.connections.map((k) => k.provider) ?? []),
      ...engineProviders,
    ]),
  );
  const connections = [...(settings?.connections ?? []), ...(settings?.engineConnections ?? [])];

  return (
    <main
      className="mx-auto flex w-full max-w-[860px] flex-col gap-8"
      data-testid={settings || !canManageAiEngine ? "page-ai-engine" : undefined}
    >
      <PageHeader titleVisibility="visible" title={t(m.title)} description={t(m.intro)} />
      {!canManageAiEngine ? (
        <Text size="inherit">{t(m.noAccess)}</Text>
      ) : query.isLoading ? (
        <Skeleton height={72} width="full" />
      ) : !settings ? (
        <LoadError title={t(m.loadFailed)} onRetry={() => void query.refetch()} />
      ) : (
        <ViewOnlyFields when={!settings.canManage}>
          {settings.canManage ? null : (
            <LockedNote kind="viewOnly">{t(messages.viewOnly)}</LockedNote>
          )}
          <DefaultModels
            tasks={capabilities.map((id) => ({
              id,
              label: t(m[id]),
              description: describe(id),
            }))}
            onChange={(_capability, update: ModelPreferenceUpdate) => savePreference(update)}
            renderPicker={({ id, label }, { isSaving, onChange }) => (
              <WorkspaceModelPicker
                organizationSlug={organizationSlug}
                settings={settings}
                machineTranslation={id === "translation"}
                label={label}
                value={settings.preferences[id]}
                disabled={isSaving}
                open={openPicker === id}
                onOpenChange={(open) => setOpenPicker(open ? id : undefined)}
                onChange={(choice) => {
                  const update = choice && toUpdate(id, choice);
                  if (update) onChange(update);
                }}
              />
            )}
          />
          <LanguageModels
            locales={Object.keys(settings.preferences.translationByLocale)}
            defaultModel={<ModelName model={settings.preferences.translation} />}
            canManage={settings.canManage}
            onAdd={async (locale) => {
              const choice = translationModelFor(settings.preferences, locale);
              await savePreference({ capability: "translationByLocale", locale, choice });
              setOpenPicker(`language:${locale}`);
            }}
            onChange={(locale, choice: ModelChoice) =>
              savePreference({ capability: "translationByLocale", locale, choice })
            }
            onRemove={(locale) =>
              savePreference({ capability: "translationByLocale", locale, choice: null })
            }
            renderPicker={({ locale, label }, { isSaving, onChange }) => (
              <WorkspaceModelPicker
                organizationSlug={organizationSlug}
                settings={settings}
                machineTranslation
                variant="pill"
                showCaret
                label={label}
                value={translationModelFor(settings.preferences, locale)}
                disabled={isSaving}
                open={openPicker === `language:${locale}`}
                onOpenChange={(open) => setOpenPicker(open ? `language:${locale}` : undefined)}
                onChange={(choice) => choice && onChange(choice)}
              />
            )}
          />
          <ModelProviders
            providers={providers.map((id) => {
              const connection = connections.find((item) => item.provider === id);
              return {
                id,
                name: choiceProviderLabel(id),
                connection: connection && {
                  keyHint: connection.maskedApiKeySuffix,
                  checkedAt: connection.lastValidatedAt,
                },
              };
            })}
            onOpen={settings.canManage ? setProvider : undefined}
          />
          {canRunEvals ? (
            <SettingsItem label={t(messages.evals)} description={t(messages.evalsHint)}>
              <Button variant="outline" render={<Link href={`/org/${organizationSlug}/evals`} />}>
                {t(messages.openEvals)}
              </Button>
            </SettingsItem>
          ) : null}
          <IncludedModels models={INCLUDED_MODELS} />
          {provider && (
            <WorkspaceProviderDialog
              initialProvider={provider}
              organizationSlug={organizationSlug}
              settings={settings}
              onClose={(choose) => {
                setProvider(undefined);
                if (choose)
                  setOpenPicker(
                    capabilities.find(
                      (c) =>
                        settings.preferences[c].source === "byok" &&
                        settings.preferences[c].provider === provider,
                    ) ?? "translation",
                  );
              }}
            />
          )}
        </ViewOnlyFields>
      )}
    </main>
  );
}
