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
import { MegaphoneIcon, FlowArrowIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import {
  SourceLanguageField,
  uniqueLocales,
} from "@/packages/automations/choosing-content/source-language-field";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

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
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <ContentPicker
          label={intl.formatMessage(connectorSettingsMessages.brazeCampaigns)}
          icon={<MegaphoneIcon />}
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
          onChange={(brazeCampaignIds) => onChange({ ...form, brazeCampaignIds })}
        />
        <ContentPicker
          label={intl.formatMessage(connectorSettingsMessages.brazeCanvases)}
          icon={<FlowArrowIcon />}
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
          onChange={(brazeCanvasIds) => onChange({ ...form, brazeCanvasIds })}
        />
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.languagesTitle} />}>
        <SourceLanguageField
          value={form.brazeSourceLocale}
          locales={sourceLocaleOptions}
          error={errors.brazeSourceLocale}
          onChange={(locale) => onChange({ ...form, brazeSourceLocale: locale })}
        />
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          hint={<FormattedMessage {...connectorSettingsMessages.existingBrazeTranslationsHint} />}
          value={form.brazeExistingTranslationPolicy}
          onChange={(policy) => onChange({ ...form, brazeExistingTranslationPolicy: policy })}
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
          <OptionCheckbox
            checked={form.brazeOverwriteWhenRemoteNewer}
            onCheckedChange={(brazeOverwriteWhenRemoteNewer) =>
              onChange({ ...form, brazeOverwriteWhenRemoteNewer })
            }
          >
            <FormattedMessage {...connectorSettingsMessages.overwriteBrazeTranslations} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
