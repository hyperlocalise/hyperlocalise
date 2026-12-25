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

import { Rows } from "@/components/ui/layout/rows";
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

import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

export function WorkspaceAutomationIterableSettings({
  organizationSlug,
  form,
  errors,
  iterableConnected,
  projectSourceLocale,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  iterableConnected: boolean;
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryEnabled = form.iterableEnabled && iterableConnected;
  const libraryQuery = useQuery({
    queryKey: ["iterable-library", organizationSlug, form.projectId],
    enabled: libraryEnabled && !goSvcLoading,
    queryFn: ({ signal }) =>
      goSvcClient.marketing.iterableLibrary(
        organizationSlug,
        form.projectId ? { projectId: form.projectId } : {},
        { signal },
      ),
  });
  const libraryLoading = libraryQuery.isLoading || (libraryEnabled && goSvcLoading);

  const hasProject = form.projectId.trim().length > 0;
  const sourceLocaleOptions = uniqueLocales([
    projectSourceLocale,
    form.iterableSourceLocale,
    ...(projectTargetLocales ?? []),
  ]);

  return (
    <Rows spacing="2u">
      <SourceLanguageField
        id="iterable-source-locale"
        value={form.iterableSourceLocale}
        locales={sourceLocaleOptions}
        error={errors.iterableSourceLocale}
        unavailable={
          hasProject ? null : (
            <FormattedMessage
              {...workspaceAutomationFormMessages.chooseProjectForIterableSourceLocale}
            />
          )
        }
        onChange={(locale) => onChange({ ...form, iterableSourceLocale: locale })}
      />

      <ContentPicker
        id="iterable-templates"
        label={intl.formatMessage(connectorSettingsMessages.iterableTemplates)}
        hint="Leave empty to import every template that is not a locale copy."
        disabled={!iterableConnected}
        loading={libraryLoading}
        loadError={
          libraryQuery.isError ? (
            <FormattedMessage {...connectorSettingsMessages.iterableLibraryLoadError} />
          ) : null
        }
        items={libraryQuery.data?.templates ?? []}
        selectedIds={form.iterableTemplateIds}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allTemplates)}
        onToggle={(id) =>
          onChange({ ...form, iterableTemplateIds: toggleId(form.iterableTemplateIds, id) })
        }
      />

      <ContentPicker
        id="iterable-content-blocks"
        label={intl.formatMessage(connectorSettingsMessages.iterableSnippets)}
        hint="Leave empty to import every snippet that is not a locale suffix copy."
        disabled={!iterableConnected}
        loading={libraryLoading}
        loadError={
          libraryQuery.isError ? (
            <FormattedMessage {...connectorSettingsMessages.iterableLibraryLoadError} />
          ) : null
        }
        items={libraryQuery.data?.snippets ?? []}
        selectedIds={form.iterableSnippetIds}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allSnippets)}
        onToggle={(id) =>
          onChange({ ...form, iterableSnippetIds: toggleId(form.iterableSnippetIds, id) })
        }
      />

      <ExistingTranslationsField
        id="iterable-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingIterableTranslations} />}
        hint={<FormattedMessage {...connectorSettingsMessages.existingIterableTranslationsHint} />}
        value={form.iterableExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, iterableExistingTranslationPolicy: policy })}
      />
    </Rows>
  );
}
