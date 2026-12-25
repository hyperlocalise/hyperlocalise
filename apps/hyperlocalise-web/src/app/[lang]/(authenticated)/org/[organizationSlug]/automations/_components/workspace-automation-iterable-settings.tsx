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
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Language } from "@/components/ui/language";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import type { IterableExistingTranslationPolicy } from "@/lib/iterable/existing-translation-policy";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

const ITERABLE_EXISTING_TRANSLATION_POLICY_LABELS: Record<
  IterableExistingTranslationPolicy,
  MessageDescriptor
> = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
};

type LibraryItem = { id: string; name: string };

function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

function uniqueLocales(values: Array<string | null | undefined>): string[] {
  const locales: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const locale = value?.trim();
    if (!locale || seen.has(locale)) {
      continue;
    }
    seen.add(locale);
    locales.push(locale);
  }
  return locales;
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
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [blockPickerOpen, setBlockPickerOpen] = useState(false);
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

  const templates = useMemo(() => {
    const loaded = libraryQuery.data?.templates ?? [];
    const byId = new Map(loaded.map((item) => [item.id, item]));
    const extras = form.iterableTemplateIds
      .filter((id) => !byId.has(id))
      .map((id) => ({ id, name: id }));
    return [...loaded, ...extras];
  }, [form.iterableTemplateIds, libraryQuery.data?.templates]);
  const snippets = useMemo(() => {
    const loaded = libraryQuery.data?.snippets ?? [];
    const byId = new Map(loaded.map((item) => [item.id, item]));
    const extras = form.iterableSnippetIds
      .filter((id) => !byId.has(id))
      .map((id) => ({ id, name: id }));
    return [...loaded, ...extras];
  }, [form.iterableSnippetIds, libraryQuery.data?.snippets]);
  const selectedTemplateNames = templates
    .filter((item) => form.iterableTemplateIds.includes(item.id))
    .map((item) => item.name);
  const selectedBlockNames = snippets
    .filter((item) => form.iterableSnippetIds.includes(item.id))
    .map((item) => item.name);
  const hasProject = form.projectId.trim().length > 0;
  const sourceLocaleOptions = uniqueLocales([
    projectSourceLocale,
    form.iterableSourceLocale,
    ...(projectTargetLocales ?? []),
  ]);

  return (
    <Rows spacing="2u">
      <Rows spacing="1u">
        <Label htmlFor="iterable-source-locale">
          <FormattedMessage {...connectorSettingsMessages.sourceLocale} />
        </Label>
        {hasProject ? (
          <Select
            value={form.iterableSourceLocale}
            onValueChange={(locale) => {
              if (typeof locale === "string") {
                onChange({ ...form, iterableSourceLocale: locale });
              }
            }}
          >
            <SelectTrigger id="iterable-source-locale" width="full">
              <SelectValue>
                {form.iterableSourceLocale
                  ? formatLocaleOptionLabel(intl, form.iterableSourceLocale)
                  : intl.formatMessage(connectorSettingsMessages.chooseSourceLocale)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sourceLocaleOptions.map((locale) => (
                <SelectItem
                  key={locale}
                  value={locale}
                  label={formatLocaleOptionLabel(intl, locale)}
                >
                  <Language locale={locale} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...workspaceAutomationFormMessages.chooseProjectForIterableSourceLocale}
            />
          </Text>
        )}
        {hasProject && errors.iterableSourceLocale ? (
          <Text size="small" tone="critical">
            {errors.iterableSourceLocale}
          </Text>
        ) : null}
      </Rows>

      <LibraryPicker
        id="iterable-templates"
        label={intl.formatMessage(connectorSettingsMessages.iterableTemplates)}
        hint="Leave empty to import every template that is not a locale copy."
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        connected={iterableConnected}
        loading={libraryLoading}
        error={libraryQuery.isError}
        items={templates}
        selectedIds={form.iterableTemplateIds}
        selectedNames={selectedTemplateNames}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allTemplates)}
        onToggle={(id) =>
          onChange({ ...form, iterableTemplateIds: toggleId(form.iterableTemplateIds, id) })
        }
      />

      <LibraryPicker
        id="iterable-content-blocks"
        label={intl.formatMessage(connectorSettingsMessages.iterableSnippets)}
        hint="Leave empty to import every snippet that is not a locale suffix copy."
        open={blockPickerOpen}
        onOpenChange={setBlockPickerOpen}
        connected={iterableConnected}
        loading={libraryLoading}
        error={libraryQuery.isError}
        items={snippets}
        selectedIds={form.iterableSnippetIds}
        selectedNames={selectedBlockNames}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allSnippets)}
        onToggle={(id) =>
          onChange({ ...form, iterableSnippetIds: toggleId(form.iterableSnippetIds, id) })
        }
      />

      <Rows spacing="1u">
        <Label htmlFor="iterable-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingIterableTranslations} />
        </Label>
        <Select
          value={form.iterableExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (
              policy !== "seed_empty" &&
              policy !== "refresh_imported" &&
              policy !== "overwrite_all"
            ) {
              return;
            }
            onChange({ ...form, iterableExistingTranslationPolicy: policy });
          }}
        >
          <SelectTrigger id="iterable-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                ITERABLE_EXISTING_TRANSLATION_POLICY_LABELS[form.iterableExistingTranslationPolicy],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(ITERABLE_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [IterableExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingIterableTranslationsHint} />
        </Text>
      </Rows>
    </Rows>
  );
}

function LibraryPicker({
  id,
  label,
  hint,
  open,
  onOpenChange,
  connected,
  loading,
  error,
  items,
  selectedIds,
  selectedNames,
  emptyLabel,
  onToggle,
}: {
  id: string;
  label: string;
  hint: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connected: boolean;
  loading: boolean;
  error: boolean;
  items: LibraryItem[];
  selectedIds: string[];
  selectedNames: string[];
  emptyLabel: string;
  onToggle: (id: string) => void;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      {loading ? (
        <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
          <Spinner />
          <FormattedMessage {...connectorSettingsMessages.loadingLibrary} />
        </Row>
      ) : error ? (
        <Text size="small" tone="critical">
          <FormattedMessage {...connectorSettingsMessages.iterableLibraryLoadError} />
        </Text>
      ) : (
        <Popover open={open} onOpenChange={onOpenChange}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                disabled={!connected || items.length === 0}
                width="full"
                align="between"
                weight="regular"
                id={id}
              />
            }
          >
            <Text tagName="span" lineClamp={1} alignment="start" size="inherit">
              {selectedNames.length > 0 ? selectedNames.join(", ") : emptyLabel}
            </Text>
          </PopoverTrigger>
          <PopoverContent align="start" width="anchor" padding="0">
            <Command>
              <CommandInput placeholder={intl.formatMessage(connectorSettingsMessages.search)} />
              <CommandList aria-label={label} aria-multiselectable={true}>
                <CommandGroup>
                  <CommandItems
                    items={items}
                    search={(item) => ({ label: item.name, keywords: [item.id] })}
                  >
                    {(item) => {
                      const checked = selectedIds.includes(item.id);
                      return (
                        <CommandItem
                          key={item.id}
                          value={item.id}
                          checked={checked}
                          onSelect={() => onToggle(item.id)}
                        >
                          <Text tagName="span" lineClamp={1} size="inherit">
                            {item.name}
                          </Text>
                        </CommandItem>
                      );
                    }}
                  </CommandItems>
                </CommandGroup>
              </CommandList>
              <CommandEmpty>
                <FormattedMessage {...connectorSettingsMessages.noItemsFound} />
              </CommandEmpty>
            </Command>
          </PopoverContent>
        </Popover>
      )}
      <Text size="small" tone="subtle">
        {hint}
      </Text>
    </Rows>
  );
}
