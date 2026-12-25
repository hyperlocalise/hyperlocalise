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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconTile } from "@/components/ui/icon-tile";
import { engineNote } from "@/components/model-picker/engine-note";
import { PageHeader } from "@/components/ui/page-header";
import { Fragment, useState } from "react";
import { useIntl } from "react-intl";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { useModelSettings } from "@/components/model-picker/use-model-settings";
import { WorkspaceModelPicker } from "@/components/model-picker/workspace-model-picker";
import {
  engineProviders,
  visibleProviders,
  WorkspaceProviderDialog,
  type KeyProvider,
} from "@/components/model-picker/workspace-provider-dialog";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";
import { ProviderLogo } from "@/packages/ai/choosing-models/provider-logo";
import { modelMessages as m } from "@/components/model-picker/model-picker.messages";
import { apiClient } from "@/lib/api-client-instance";
import {
  capabilities,
  choiceProviderLabel,
  isMachineTranslationChoice,
  type ModelCapability,
  type ModelPreferenceUpdate,
} from "@/lib/providers/shared/model-preferences";
import {
  includedAgentCapabilityIds,
  getIncludedAgentCapabilityModel,
} from "./ai-engine-agent-capabilities";
import { aiEnginePageContentMessages as legacy } from "./ai-engine-page-content.messages";

const includedNames = {
  tts: legacy.capabilityTtsName,
  transcribe: legacy.capabilityTranscribeName,
  image: legacy.capabilityImageName,
  video: legacy.capabilityVideoName,
};

export function AiEnginePageContent({
  organizationSlug,
  canManageAiEngine,
}: {
  organizationSlug: string;
  canManageAiEngine: boolean;
}) {
  const { formatMessage: t, formatDate } = useIntl();
  const client = useQueryClient();
  const [provider, setProvider] = useState<KeyProvider>();
  const [included, setIncluded] = useState(false);
  const [openPicker, setOpenPicker] = useState<ModelCapability>();
  const query = useModelSettings(organizationSlug, canManageAiEngine);
  const settings = query.data;
  const failure = useFailureNotice();
  const done = useDoneMark();
  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (json: ModelPreferenceUpdate) => {
      const res = await apiClient.api.orgs[":organizationSlug"]["provider-credential"].models.$put({
        param: { organizationSlug },
        json,
      });
      if (!res.ok) throw new Error("model_save_failed");
      return (await res.json()).preferences;
    },
    onSuccess: (preferences, { capability }) => {
      client.setQueryData(["provider-credential", organizationSlug, "models"], {
        ...settings,
        preferences,
      });
      done.show(t(doneMarkMessages.saved), capability);
    },
    onError: () => failure.show(t(m.saveFailed), t(m.saveFailedFix)),
    onSettled: () =>
      client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] }),
  });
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
        <>
          <SettingsSection title={t(providerDialogMessages.preferences)}>
            {capabilities.map((capability) => (
              <Fragment key={capability}>
                <SettingsItem
                  label={t(m[capability])}
                  done={done.markAt(capability)}
                  description={
                    capability === "translation" &&
                    isMachineTranslationChoice(settings.preferences.translation)
                      ? `${t(m.translationHint)} ${engineNote(t, [settings.preferences.translation])} ${t(m.laraEditorSuggestions)}`
                      : t(m[`${capability}Hint`])
                  }
                  className="max-sm:flex-col max-sm:items-stretch max-sm:gap-3"
                >
                  <WorkspaceModelPicker
                    organizationSlug={organizationSlug}
                    settings={settings}
                    machineTranslation={capability === "translation"}
                    label={t(m[capability])}
                    value={settings.preferences[capability]}
                    disabled={!settings.canManage || save.isPending}
                    open={openPicker === capability}
                    onOpenChange={(open) => setOpenPicker(open ? capability : undefined)}
                    onChange={(choice) => {
                      if (!choice) return;
                      if (capability === "translation") save.mutate({ capability, choice });
                      else if (!isMachineTranslationChoice(choice))
                        save.mutate({ capability, choice });
                    }}
                  />
                </SettingsItem>
                {save.variables?.capability === capability && failure.notice ? (
                  <Box paddingBottom="2u">{failure.notice}</Box>
                ) : null}
              </Fragment>
            ))}
          </SettingsSection>
          <SettingsSection
            title={t(m.providers)}
            description={t(providerDialogMessages.providersHint)}
          >
            <Box overflow="hidden" borderRadius="panel" border="standard" background="surface">
              <Rows spacing="0" dividers>
                {providers.map((p) => {
                  const connection = connections.find((k) => k.provider === p);
                  const name = choiceProviderLabel(p);
                  return (
                    <Box
                      key={p}
                      display="flex"
                      alignY="center"
                      spacing="1.5u"
                      paddingX="2u"
                      paddingY="1.5u"
                      data-testid={`ai-provider-${p}`}
                    >
                      <IconTile tone="content" size="lg">
                        <ProviderLogo provider={p} large />
                      </IconTile>
                      <Text tagName="div" minWidth="0" flexSize="grow" size="small">
                        <Text tagName="div" weight="medium" size="inherit">
                          {name}
                        </Text>
                        <Text tone="subtle" size="inherit">
                          {connection
                            ? [
                                connection.maskedApiKeySuffix,
                                connection.lastValidatedAt
                                  ? t(m.verified, {
                                      date: formatDate(connection.lastValidatedAt, {
                                        dateStyle: "medium",
                                      }),
                                    })
                                  : t(m.connected),
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : t(m.keyHint, { provider: name })}
                        </Text>
                      </Text>
                      <Box hideBelow="small">
                        <StatusBadge status={connection ? "done" : "queued"}>
                          {t(connection ? m.connected : m.notConnected)}
                        </StatusBadge>
                      </Box>
                      {settings.canManage && (
                        <Button
                          variant="outline"

                          aria-label={t(
                            connection
                              ? providerDialogMessages.manageTitle
                              : providerDialogMessages.connectTitle,
                            {
                              provider: name,
                            },
                          )}
                          onClick={() => setProvider(p)}
                        >
                          {t(connection ? m.manage : m.connect)}
                        </Button>
                      )}
                    </Box>
                  );
                })}
              </Rows>
            </Box>
          </SettingsSection>
          <Box tagName="section">
            <SettingsItem
              label={t(m.included)}
              description={t(m.includedHint)}
              className="max-sm:flex-col max-sm:items-start max-sm:gap-1"
            >
              <Button
                variant="ghost"
                aria-expanded={included}
                onClick={() => setIncluded(!included)}
              >
                {t(included ? m.hide : m.view)}
                <CaretDownIcon className={included ? "rotate-180" : ""} />
              </Button>
            </SettingsItem>
            {included &&
              includedAgentCapabilityIds.map((id) => (
                <SettingsItem
                  key={id}
                  label={t(includedNames[id])}
                  className="max-sm:flex-col max-sm:items-start max-sm:gap-2"
                >
                  <Text tagName="span" size="small" tone="subtle">
                    {getIncludedAgentCapabilityModel(id)}
                  </Text>
                </SettingsItem>
              ))}
          </Box>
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
        </>
      )}
    </main>
  );
}
