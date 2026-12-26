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
import { FormattedMessage, useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import {
  SourceLanguageField,
  uniqueLocales,
} from "@/packages/automations/choosing-content/source-language-field";

import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

export function WorkspaceAutomationBrazeCampaignsSettings({
  organizationSlug,
  form,
  errors,
  brazeConnected,
  projectSourceLocale,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  brazeConnected: boolean;
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryEnabled = form.brazeCampaignsEnabled && brazeConnected;
  const libraryQuery = useQuery({
    queryKey: ["braze-campaigns", organizationSlug],
    enabled: libraryEnabled && !goSvcLoading,
    queryFn: ({ signal }) => goSvcClient.marketing.brazeCampaigns(organizationSlug, { signal }),
  });
  const libraryLoading = libraryQuery.isLoading || (libraryEnabled && goSvcLoading);

  const sourceLocaleOptions = uniqueLocales([
    projectSourceLocale,
    form.brazeSourceLocale,
    ...(projectTargetLocales ?? []),
  ]);

  return (
    <Rows spacing="2u">
      <Text size="small" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.brazeCampaignPermissions} />
      </Text>
      <SourceLanguageField
        id="braze-campaigns-source-locale"
        value={form.brazeSourceLocale}
        locales={sourceLocaleOptions}
        error={errors.brazeSourceLocale}
        onChange={(locale) => onChange({ ...form, brazeSourceLocale: locale })}
      />

      <ContentPicker
        id="braze-campaigns"
        label={intl.formatMessage(connectorSettingsMessages.brazeCampaigns)}
        hint="Leave empty to import every eligible draft campaign."
        disabled={!brazeConnected}
        loading={libraryLoading}
        loadError={
          libraryQuery.isError ? (
            <FormattedMessage {...connectorSettingsMessages.brazeCampaignsLoadError} />
          ) : null
        }
        items={libraryQuery.data?.campaigns ?? []}
        selectedIds={form.brazeCampaignIds}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allDraftCampaigns)}
        onToggle={(id) =>
          onChange({ ...form, brazeCampaignIds: toggleId(form.brazeCampaignIds, id) })
        }
      />

      <ContentPicker
        id="braze-canvases"
        label={intl.formatMessage(connectorSettingsMessages.brazeCanvases)}
        hint="Leave empty to import every eligible draft Canvas."
        disabled={!brazeConnected}
        loading={libraryLoading}
        loadError={
          libraryQuery.isError ? (
            <FormattedMessage {...connectorSettingsMessages.brazeCampaignsLoadError} />
          ) : null
        }
        items={libraryQuery.data?.canvases ?? []}
        selectedIds={form.brazeCanvasIds}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allDraftCanvases)}
        onToggle={(id) => onChange({ ...form, brazeCanvasIds: toggleId(form.brazeCanvasIds, id) })}
      />

      <ExistingTranslationsField
        id="braze-campaigns-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingBrazeTranslations} />}
        hint={<FormattedMessage {...connectorSettingsMessages.existingBrazeTranslationsHint} />}
        value={form.brazeExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, brazeExistingTranslationPolicy: policy })}
      />

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.brazeOverwriteWhenRemoteNewer}
          onCheckedChange={(checked) =>
            onChange({ ...form, brazeOverwriteWhenRemoteNewer: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.overwriteBrazeTranslations} />
      </label>
    </Rows>
  );
}
