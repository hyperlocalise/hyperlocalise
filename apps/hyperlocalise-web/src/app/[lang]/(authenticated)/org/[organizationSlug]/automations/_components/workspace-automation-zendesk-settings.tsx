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
import { FolderIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import type { ZendeskConnectionSummary } from "@/lib/zendesk/types";
import { mapProjectLocalesToZendesk, type ZendeskLocaleTarget } from "@/lib/zendesk/zendesk-locale";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { ConnectionField } from "@/packages/automations/choosing-content/connection-field";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { LanguageMatches } from "@/packages/automations/choosing-content/language-matches";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { useZendeskContent } from "./use-zendesk-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";
import { toolValuesMessages } from "./workspace-automation-tool-values.messages";

const SKIPPED_LABELS: Record<
  NonNullable<ZendeskLocaleTarget["skippedReason"]>,
  MessageDescriptor
> = {
  target_locale_unmapped: connectorSettingsMessages.noMatchingZendeskLanguage,
  target_locale_shared: connectorSettingsMessages.sharedZendeskLanguage,
  target_locale_is_source: connectorSettingsMessages.sharedZendeskLanguage,
};

const SEND_BACK_OPTIONS = [
  {
    field: "zendeskPublishTranslations",
    label: connectorSettingsMessages.zendeskPublish,
    hint: connectorSettingsMessages.zendeskPublishHint,
  },
  {
    field: "zendeskOverwriteRemoteChanges",
    label: connectorSettingsMessages.zendeskOverwrite,
    hint: connectorSettingsMessages.zendeskOverwriteHint,
  },
] as const;

export function WorkspaceAutomationZendeskSettings({
  organizationSlug,
  form,
  errors,
  zendeskConnected,
  connections,
  projectSourceLocale,
  projectTargetLocales = [],
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  zendeskConnected: boolean;
  connections: ZendeskConnectionSummary[];
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { helpCenter, helpCenterQuery, selectedConnection } = useZendeskContent({
    organizationSlug,
    form,
    connections,
  });

  const mapping = useMemo(
    () =>
      helpCenter
        ? mapProjectLocalesToZendesk({
            projectSourceLocale: projectSourceLocale?.trim() || "en",
            projectTargetLocales,
            zendeskLocales: helpCenter.locales,
          })
        : null,
    [helpCenter, projectSourceLocale, projectTargetLocales],
  );

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <ConnectionField
          value={form.zendeskConnectionId}
          connections={connections}
          placeholder={intl.formatMessage(connectorSettingsMessages.selectZendeskConnection)}
          emptyHint={<FormattedMessage {...connectorSettingsMessages.connectZendeskFirst} />}
          error={
            helpCenterQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.zendeskLoadError} />
            ) : (
              errors.zendeskConnectionId
            )
          }
          disabled={!zendeskConnected}
          onChange={(zendeskConnectionId) =>
            onChange({ ...form, zendeskConnectionId, zendeskSectionIds: [] })
          }
        />
        <ContentPicker
          label={intl.formatMessage(connectorSettingsMessages.zendeskSections)}
          icon={<FolderIcon />}
          hint={<FormattedMessage {...connectorSettingsMessages.zendeskSectionsHint} />}
          unavailable={
            !selectedConnection ? (
              <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
            ) : helpCenter?.sections.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.noZendeskSections} />
            ) : null
          }
          loading={helpCenterQuery.isPending}
          items={(helpCenter?.sections ?? []).map(({ id, name, categoryName }) => ({
            id,
            name,
            detail: categoryName ?? undefined,
          }))}
          selectedIds={form.zendeskSectionIds}
          emptyLabel={intl.formatMessage(toolValuesMessages.allSections)}
          disabled={!zendeskConnected}
          onChange={(zendeskSectionIds) => onChange({ ...form, zendeskSectionIds })}
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.drafts} />}>
          <OptionCheckbox
            checked={form.zendeskIncludeDrafts}
            onCheckedChange={(zendeskIncludeDrafts) => onChange({ ...form, zendeskIncludeDrafts })}
          >
            <FormattedMessage {...connectorSettingsMessages.zendeskIncludeDrafts} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.languagesTitle} />}>
        <LanguageMatches
          matches={(mapping?.targets ?? []).map((target) =>
            target.zendeskLocale === null
              ? {
                  locale: target.projectLocale,
                  problem: intl.formatMessage(SKIPPED_LABELS[target.skippedReason]),
                }
              : { locale: target.projectLocale, match: target.zendeskLocale },
          )}
          hint={<FormattedMessage {...connectorSettingsMessages.zendeskLanguagesHint} />}
          error={
            mapping && !mapping.sourceLocale ? (
              <FormattedMessage {...connectorSettingsMessages.zendeskSourceMissing} />
            ) : null
          }
          loading={
            selectedConnection && helpCenterQuery.isPending ? (
              <FormattedMessage {...connectorSettingsMessages.loadingLanguages} />
            ) : null
          }
          unavailable={
            !selectedConnection ? (
              <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
            ) : mapping?.sourceLocale && mapping.targets.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.pickProjectWithTargets} />
            ) : null
          }
        />
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          hint={<FormattedMessage {...connectorSettingsMessages.existingZendeskTranslationsHint} />}
          value={form.zendeskExistingTranslationPolicy}
          onChange={(zendeskExistingTranslationPolicy) =>
            onChange({ ...form, zendeskExistingTranslationPolicy })
          }
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
          <Rows spacing="1u">
            {SEND_BACK_OPTIONS.map(({ field, label, hint }) => (
              <Rows key={field} spacing="0">
                <OptionCheckbox
                  checked={form[field]}
                  onCheckedChange={(checked) => onChange({ ...form, [field]: checked })}
                >
                  <FormattedMessage {...label} />
                </OptionCheckbox>
                <Box paddingX="1u">
                  <Text size="xsmall" tone="subtle" wrapStyle="pretty">
                    <FormattedMessage {...hint} />
                  </Text>
                </Box>
              </Rows>
            ))}
          </Rows>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
