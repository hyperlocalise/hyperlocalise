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
import { FormattedMessage, useIntl } from "react-intl";
import { FolderIcon } from "@phosphor-icons/react";

import { Rows } from "@/components/ui/layout/rows";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import type { WebflowConnectionSummary, WebflowLocale } from "@/lib/webflow/types";
import { resolveWebflowLocaleKey } from "@/lib/webflow/webflow-locale";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { ConnectionField } from "@/packages/automations/choosing-content/connection-field";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import { OptionNote } from "@/packages/automations/choosing-content/option-note";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { LanguageMatches } from "@/packages/automations/choosing-content/language-matches";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { applyWebflowConnection, useWebflowContent } from "./use-webflow-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";
import { toolValuesMessages } from "./workspace-automation-tool-values.messages";

export function WorkspaceAutomationWebflowSettings({
  organizationSlug,
  form,
  errors,
  webflowConnected,
  connections,
  projectSourceLocale,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  webflowConnected: boolean;
  connections: WebflowConnectionSummary[];
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { collections, discoverQuery, discovery, isDiscovering, primaryTag } = useWebflowContent({
    organizationSlug,
    form,
    webflowConnected,
  });

  const localeMappingRows = useMemo(() => {
    const secondary: WebflowLocale[] = discovery?.locales?.secondary ?? [];
    const projectSource = projectSourceLocale?.trim() || "";
    const targets = (projectTargetLocales ?? []).filter((locale) => locale.trim().length > 0);
    return [
      ...(projectSource
        ? [
            {
              projectLocale: projectSource,
              webflowLocale: primaryTag
                ? resolveWebflowLocaleKey(projectSource, [
                    ...(discovery?.locales ? [discovery.locales.primary] : []),
                    ...secondary,
                  ])
                : null,
              role: "source" as const,
            },
          ]
        : []),
      ...targets.map((projectLocale) => ({
        projectLocale,
        webflowLocale: resolveWebflowLocaleKey(projectLocale, secondary),
        role: "target" as const,
      })),
    ];
  }, [discovery, primaryTag, projectSourceLocale, projectTargetLocales]);

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <ConnectionField
          value={form.webflowConnectionId}
          connections={connections}
          placeholder={intl.formatMessage(connectorSettingsMessages.selectWebflowConnection)}
          emptyHint={<FormattedMessage {...connectorSettingsMessages.connectWebflowFirst} />}
          error={errors.webflowConnectionId}
          disabled={!webflowConnected}
          onChange={(connectionId) => {
            const connection = connections.find((entry) => entry.id === connectionId);
            if (connection) onChange(applyWebflowConnection(form, connection, primaryTag));
          }}
        />
        <ContentPicker
          required
          label={intl.formatMessage(connectorSettingsMessages.webflowCollections)}
          icon={<FolderIcon />}
          hint={<FormattedMessage {...connectorSettingsMessages.webflowCollectionsHint} />}
          error={errors.webflowCollectionIds}
          unavailable={
            !form.webflowConnectionId ? (
              <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
            ) : discoverQuery.isSuccess && collections.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.noWebflowCollections} />
            ) : null
          }
          loading={isDiscovering}
          loadError={
            discoverQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.webflowCollectionsLoadError} />
            ) : null
          }
          items={collections.map(({ id, displayName, slug }) => ({
            id,
            name: displayName || slug,
          }))}
          selectedIds={form.webflowCollectionIds}
          emptyLabel={intl.formatMessage(toolValuesMessages.chooseCollections)}
          disabled={!webflowConnected}
          onChange={(webflowCollectionIds) => onChange({ ...form, webflowCollectionIds })}
        />
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.languagesTitle} />}>
        <OptionRow
          label={<FormattedMessage {...choosingContentMessages.sourceLocale} />}
          help={<FormattedMessage {...connectorSettingsMessages.webflowSourceLocaleHint} />}
          error={errors.webflowSourceLocale}
        >
          {!form.webflowConnectionId ? (
            <OptionNote>
              <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
            </OptionNote>
          ) : isDiscovering ? (
            <OptionNote state="loading">
              <FormattedMessage {...connectorSettingsMessages.loadingSiteLocales} />
            </OptionNote>
          ) : discoverQuery.isError || !primaryTag ? (
            <OptionNote state="failed">
              <FormattedMessage {...connectorSettingsMessages.siteLocaleLoadError} />
            </OptionNote>
          ) : (
            <Box paddingX="1u">
              <Language locale={primaryTag} />
            </Box>
          )}
        </OptionRow>
        {localeMappingRows.length > 0 ? (
          <LanguageMatches
            matches={localeMappingRows.map(({ projectLocale, webflowLocale }) =>
              webflowLocale
                ? {
                    locale: projectLocale,
                    match: formatLocaleOptionLabel(intl, webflowLocale.tag),
                  }
                : {
                    locale: projectLocale,
                    problem: intl.formatMessage(connectorSettingsMessages.unmappedSkipped),
                  },
            )}
          />
        ) : null}
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          hint={<FormattedMessage {...connectorSettingsMessages.existingWebflowTranslationsHint} />}
          value={form.webflowExistingTranslationPolicy}
          onChange={(webflowExistingTranslationPolicy) =>
            onChange({ ...form, webflowExistingTranslationPolicy })
          }
        />
        <OptionRow
          label={<FormattedMessage {...choosingContentMessages.sendingBack} />}
          help={<FormattedMessage {...connectorSettingsMessages.publishPushedLocalesHint} />}
        >
          <OptionCheckbox
            checked={form.webflowPublishOnPush}
            disabled={!webflowConnected}
            onCheckedChange={(webflowPublishOnPush) => onChange({ ...form, webflowPublishOnPush })}
          >
            <FormattedMessage {...connectorSettingsMessages.publishPushedLocales} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
