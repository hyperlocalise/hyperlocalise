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
import { useMemo } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { FolderIcon, LifebuoyIcon } from "@phosphor-icons/react";

import { Rows } from "@/components/ui/layout/rows";
import type { WorkspaceAutomationFieldErrors } from "@/lib/agents/workspace-automation-view-model";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import type { IntercomRestEndpoint } from "@/lib/intercom/constants";
import { resolveIntercomLocaleKey } from "@/lib/intercom/intercom-locale";
import { OptionCheckbox, OptionRow, OptionSection, OptionSelect } from "@/components/ui/option-row";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import {
  uniqueLocales,
  SourceLanguageField,
} from "@/packages/automations/choosing-content/source-language-field";
import { OptionNote } from "@/packages/automations/choosing-content/option-note";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { LanguageMatches } from "@/packages/automations/choosing-content/language-matches";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { applyIntercomHelpCenter, useIntercomContent } from "./use-intercom-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";
import { toolValuesMessages } from "./workspace-automation-tool-values.messages";

const INTERCOM_REGION_MESSAGES: Record<IntercomRestEndpoint, MessageDescriptor> = {
  us: connectorSettingsMessages.regionUs,
  eu: connectorSettingsMessages.regionEurope,
  au: connectorSettingsMessages.regionAustralia,
};

export function WorkspaceAutomationIntercomSettings({
  organizationSlug,
  form,
  errors,
  intercomConnected,
  projectSourceLocale,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  intercomConnected: boolean;
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const {
    canLoad,
    canLoadCollections,
    collectionsQuery,
    connectedRestEndpoint,
    helpCenters,
    helpCentersQuery,
    selectedHelpCenter,
  } = useIntercomContent({ organizationSlug, form, intercomConnected });
  const sourceLocaleOptions = useMemo(
    () =>
      uniqueLocales([
        ...form.intercomHelpCenterLocales,
        ...(selectedHelpCenter?.locales ?? []),
        selectedHelpCenter?.defaultLocale,
        ...(collectionsQuery.data ?? []).flatMap((collection) => collection.locales),
        form.intercomSourceLocale,
      ]),
    [
      collectionsQuery.data,
      form.intercomHelpCenterLocales,
      form.intercomSourceLocale,
      selectedHelpCenter,
    ],
  );
  const project = projectSourceLocale?.trim() ?? "";
  const targets = uniqueLocales(projectTargetLocales ?? []).filter((locale) => locale !== project);
  const matches = [
    ...(project
      ? [
          {
            locale: project,
            intercomLocale:
              resolveIntercomLocaleKey(form.intercomSourceLocale || project, sourceLocaleOptions) ??
              resolveIntercomLocaleKey(project, sourceLocaleOptions),
          },
        ]
      : []),
    ...targets.map((locale) => ({
      locale,
      intercomLocale: resolveIntercomLocaleKey(locale, sourceLocaleOptions),
    })),
  ].map(({ locale, intercomLocale }) =>
    intercomLocale
      ? { locale, match: formatLocaleOptionLabel(intl, intercomLocale) }
      : { locale, problem: intl.formatMessage(connectorSettingsMessages.unmappedSkipped) },
  );

  const helpCenterOptions = helpCenters.map(({ id, displayName }) => ({
    value: String(id),
    label: displayName || String(id),
    icon: <LifebuoyIcon />,
  }));
  if (form.intercomHelpCenterId && !selectedHelpCenter) {
    // Keeps a saved choice readable while the list loads, or when Intercom no longer has it.
    helpCenterOptions.push({
      value: form.intercomHelpCenterId,
      label: form.intercomHelpCenterId,
      icon: <LifebuoyIcon />,
    });
  }

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <OptionRow
          label={<FormattedMessage {...connectorSettingsMessages.helpCenter} />}
          error={
            helpCentersQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.helpCentersLoadError} />
            ) : (
              errors.intercomHelpCenterId
            )
          }
          help={
            connectedRestEndpoint ? (
              <FormattedMessage
                {...connectorSettingsMessages.connectedRegion}
                values={{
                  region: intl.formatMessage(INTERCOM_REGION_MESSAGES[connectedRestEndpoint]),
                }}
              />
            ) : null
          }
        >
          {canLoad && helpCentersQuery.isPending ? (
            <OptionNote state="loading">
              <FormattedMessage {...connectorSettingsMessages.loadingHelpCenters} />
            </OptionNote>
          ) : (
            <OptionSelect
              label={intl.formatMessage(connectorSettingsMessages.helpCenter)}
              value={form.intercomHelpCenterId}
              placeholder={intl.formatMessage(connectorSettingsMessages.selectHelpCenter)}
              options={helpCenterOptions}
              disabled={!intercomConnected || helpCenters.length === 0}
              onValueChange={(id) => {
                const center = helpCenters.find((entry) => String(entry.id) === id);
                if (center) onChange(applyIntercomHelpCenter(form, center));
              }}
            />
          )}
        </OptionRow>
        <ContentPicker
          label={intl.formatMessage(toolValuesMessages.collections)}
          icon={<FolderIcon />}
          hint={<FormattedMessage {...connectorSettingsMessages.intercomCollectionsHint} />}
          unavailable={
            form.intercomHelpCenterId ? null : (
              <FormattedMessage {...connectorSettingsMessages.selectHelpCenterFirst} />
            )
          }
          loading={canLoadCollections && collectionsQuery.isPending}
          loadError={
            collectionsQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.intercomCollectionsLoadError} />
            ) : null
          }
          items={collectionsQuery.data ?? []}
          selectedIds={form.intercomCollectionIds}
          emptyLabel={intl.formatMessage(connectorSettingsMessages.allCollections)}
          disabled={!intercomConnected}
          onChange={(intercomCollectionIds) => onChange({ ...form, intercomCollectionIds })}
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.drafts} />}>
          <OptionCheckbox
            checked={form.intercomIncludeDrafts}
            onCheckedChange={(intercomIncludeDrafts) =>
              onChange({ ...form, intercomIncludeDrafts })
            }
          >
            <FormattedMessage {...connectorSettingsMessages.includeDraftArticles} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.languagesTitle} />}>
        <SourceLanguageField
          value={form.intercomSourceLocale}
          locales={sourceLocaleOptions}
          hint={<FormattedMessage {...connectorSettingsMessages.intercomSourceLocaleHint} />}
          error={errors.intercomSourceLocale}
          disabled={!intercomConnected}
          onChange={(intercomSourceLocale) => onChange({ ...form, intercomSourceLocale })}
        />
        {matches.length > 0 ? <LanguageMatches matches={matches} /> : null}
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          hint={
            <FormattedMessage {...connectorSettingsMessages.existingIntercomTranslationsHint} />
          }
          value={form.intercomExistingTranslationPolicy}
          onChange={(intercomExistingTranslationPolicy) =>
            onChange({ ...form, intercomExistingTranslationPolicy })
          }
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
          <OptionCheckbox
            checked={form.intercomOverwriteIntercomDrafts}
            onCheckedChange={(intercomOverwriteIntercomDrafts) =>
              onChange({ ...form, intercomOverwriteIntercomDrafts })
            }
          >
            <FormattedMessage {...connectorSettingsMessages.overwriteIntercomDrafts} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
