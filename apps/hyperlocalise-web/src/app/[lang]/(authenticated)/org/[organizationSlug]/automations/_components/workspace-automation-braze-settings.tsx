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
import { EnvelopeIcon, CubeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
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

export function WorkspaceAutomationBrazeSettings({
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
  const libraryEnabled = form.brazeEnabled && brazeConnected;
  const libraryQuery = useQuery({
    queryKey: ["braze-library", organizationSlug, form.projectId],
    enabled: libraryEnabled && !goSvcLoading,
    queryFn: ({ signal }) =>
      goSvcClient.marketing.brazeLibrary(
        organizationSlug,
        form.projectId ? { projectId: form.projectId } : {},
        { signal },
      ),
  });
  const libraryLoading = libraryQuery.isLoading || (libraryEnabled && goSvcLoading);

  const sourceLocaleOptions = uniqueLocales([
    projectSourceLocale,
    form.brazeSourceLocale,
    ...(projectTargetLocales ?? []),
  ]);

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <ContentPicker
          label={intl.formatMessage(connectorSettingsMessages.brazeEmailTemplates)}
          icon={<EnvelopeIcon />}
          hint="Leave empty to import every template that is not a locale copy."
          disabled={!brazeConnected}
          loading={libraryLoading}
          loadError={
            libraryQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.brazeLibraryLoadError} />
            ) : null
          }
          items={libraryQuery.data?.templates ?? []}
          selectedIds={form.brazeTemplateIds}
          emptyLabel={intl.formatMessage(connectorSettingsMessages.allEmailTemplates)}
          onChange={(brazeTemplateIds) => onChange({ ...form, brazeTemplateIds })}
        />
        <ContentPicker
          label={intl.formatMessage(connectorSettingsMessages.brazeContentBlocks)}
          icon={<CubeIcon />}
          hint="Leave empty to import every Content Block that is not a locale copy."
          disabled={!brazeConnected}
          loading={libraryLoading}
          loadError={
            libraryQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.brazeLibraryLoadError} />
            ) : null
          }
          items={libraryQuery.data?.contentBlocks ?? []}
          selectedIds={form.brazeContentBlockIds}
          emptyLabel={intl.formatMessage(connectorSettingsMessages.allContentBlocks)}
          onChange={(brazeContentBlockIds) => onChange({ ...form, brazeContentBlockIds })}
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
          hint={<FormattedMessage {...connectorSettingsMessages.existingBrazeCopiesHint} />}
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
            <FormattedMessage {...connectorSettingsMessages.overwriteBrazeCopies} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
