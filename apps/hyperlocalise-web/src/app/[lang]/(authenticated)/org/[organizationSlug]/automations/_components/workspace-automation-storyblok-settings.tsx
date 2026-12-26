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
import { resolveStoryblokLanguage } from "@/lib/storyblok/storyblok-locale";
import type { StoryblokConnectionSummary } from "@/lib/storyblok/types";
import { OptionRow, OptionSection } from "@/components/ui/option-row";
import { ConnectionField } from "@/packages/automations/choosing-content/connection-field";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import { OptionNote } from "@/packages/automations/choosing-content/option-note";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { LanguageMatches } from "@/packages/automations/choosing-content/language-matches";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { useStoryblokContent } from "./use-storyblok-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";
import { toolValuesMessages } from "./workspace-automation-tool-values.messages";

export function WorkspaceAutomationStoryblokSettings({
  organizationSlug,
  form,
  errors,
  storyblokConnected,
  connections,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  storyblokConnected: boolean;
  connections: StoryblokConnectionSummary[];
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { discoverQuery, folders, isDiscovering, languages, selectedConnection } =
    useStoryblokContent({ organizationSlug, form, storyblokConnected, connections });

  const localeMappingRows = useMemo(
    () =>
      (projectTargetLocales ?? [])
        .filter((locale) => locale.trim().length > 0)
        .map((projectLocale) => ({
          projectLocale,
          language: resolveStoryblokLanguage(projectLocale, languages),
        })),
    [languages, projectTargetLocales],
  );

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <ConnectionField
          value={form.storyblokConnectionId}
          connections={connections}
          placeholder={intl.formatMessage(connectorSettingsMessages.selectStoryblokConnection)}
          emptyHint={<FormattedMessage {...connectorSettingsMessages.connectStoryblokFirst} />}
          error={errors.storyblokConnectionId}
          disabled={!storyblokConnected}
          onChange={(storyblokConnectionId) =>
            onChange({ ...form, storyblokConnectionId, storyblokFolderSlugs: [] })
          }
        />
        <ContentPicker
          label={intl.formatMessage(connectorSettingsMessages.folders)}
          icon={<FolderIcon />}
          hint={<FormattedMessage {...connectorSettingsMessages.foldersHint} />}
          unavailable={
            !selectedConnection ? (
              <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
            ) : discoverQuery.isSuccess && folders.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.noFolders} />
            ) : null
          }
          loading={isDiscovering}
          loadError={
            discoverQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.storyblokSpaceLoadError} />
            ) : null
          }
          items={folders.map(({ fullSlug, name }) => ({ id: fullSlug, name, detail: fullSlug }))}
          selectedIds={form.storyblokFolderSlugs}
          emptyLabel={intl.formatMessage(toolValuesMessages.allFolders)}
          disabled={!storyblokConnected}
          onChange={(storyblokFolderSlugs) => onChange({ ...form, storyblokFolderSlugs })}
        />
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.languagesTitle} />}>
        <LanguageMatches
          matches={localeMappingRows.map(({ projectLocale, language }) =>
            language
              ? {
                  locale: projectLocale,
                  match: `${language.name || language.code} (${language.code})`,
                }
              : {
                  locale: projectLocale,
                  problem: intl.formatMessage(
                    connectorSettingsMessages.noMatchingStoryblokLanguage,
                  ),
                },
          )}
          hint={<FormattedMessage {...connectorSettingsMessages.storyblokSourceHint} />}
          error={
            selectedConnection && !isDiscovering && languages.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.noStoryblokLanguages} />
            ) : null
          }
          loading={
            isDiscovering ? (
              <FormattedMessage {...connectorSettingsMessages.loadingLanguages} />
            ) : null
          }
          unavailable={
            !selectedConnection ? (
              <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
            ) : localeMappingRows.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.pickProjectWithTargets} />
            ) : null
          }
        />
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          hint={
            <FormattedMessage {...connectorSettingsMessages.existingStoryblokTranslationsHint} />
          }
          value={form.storyblokExistingTranslationPolicy}
          onChange={(storyblokExistingTranslationPolicy) =>
            onChange({ ...form, storyblokExistingTranslationPolicy })
          }
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
          <OptionNote>
            <FormattedMessage {...connectorSettingsMessages.storyblokPushHint} />
          </OptionNote>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
