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
import { Checkbox } from "@/components/ui/checkbox";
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
import type { BrazeExistingTranslationPolicy } from "@/lib/braze/existing-translation-policy";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

const BRAZE_EXISTING_TRANSLATION_POLICY_LABELS: Record<
  BrazeExistingTranslationPolicy,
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
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [blockPickerOpen, setBlockPickerOpen] = useState(false);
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

  const templates = useMemo(() => {
    const loaded = libraryQuery.data?.templates ?? [];
    const byId = new Map(loaded.map((item) => [item.id, item]));
    const extras = form.brazeTemplateIds
      .filter((id) => !byId.has(id))
      .map((id) => ({ id, name: id }));
    return [...loaded, ...extras];
  }, [form.brazeTemplateIds, libraryQuery.data?.templates]);
  const contentBlocks = useMemo(() => {
    const loaded = libraryQuery.data?.contentBlocks ?? [];
    const byId = new Map(loaded.map((item) => [item.id, item]));
    const extras = form.brazeContentBlockIds
      .filter((id) => !byId.has(id))
      .map((id) => ({ id, name: id }));
    return [...loaded, ...extras];
  }, [form.brazeContentBlockIds, libraryQuery.data?.contentBlocks]);
  const selectedTemplateNames = templates
    .filter((item) => form.brazeTemplateIds.includes(item.id))
    .map((item) => item.name);
  const selectedBlockNames = contentBlocks
    .filter((item) => form.brazeContentBlockIds.includes(item.id))
    .map((item) => item.name);
  const sourceLocaleOptions = uniqueLocales([
    projectSourceLocale,
    form.brazeSourceLocale,
    ...(projectTargetLocales ?? []),
  ]);

  return (
    <Rows spacing="2u">
      <Rows spacing="1u">
        <Label htmlFor="braze-source-locale">
          <FormattedMessage {...connectorSettingsMessages.sourceLocale} />
        </Label>
        <Select
          value={form.brazeSourceLocale}
          onValueChange={(locale) => {
            if (typeof locale === "string") {
              onChange({ ...form, brazeSourceLocale: locale });
            }
          }}
        >
          <SelectTrigger id="braze-source-locale" width="full">
            <SelectValue>
              {form.brazeSourceLocale
                ? formatLocaleOptionLabel(intl, form.brazeSourceLocale)
                : intl.formatMessage(connectorSettingsMessages.chooseSourceLocale)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {sourceLocaleOptions.map((locale) => (
              <SelectItem key={locale} value={locale} label={formatLocaleOptionLabel(intl, locale)}>
                <Language locale={locale} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.brazeSourceLocale ? (
          <Text size="small" tone="critical">
            {errors.brazeSourceLocale}
          </Text>
        ) : null}
      </Rows>

      <LibraryPicker
        id="braze-templates"
        label={intl.formatMessage(connectorSettingsMessages.brazeEmailTemplates)}
        hint="Leave empty to import every template that is not a locale copy."
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        connected={brazeConnected}
        loading={libraryLoading}
        error={libraryQuery.isError}
        items={templates}
        selectedIds={form.brazeTemplateIds}
        selectedNames={selectedTemplateNames}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allEmailTemplates)}
        onToggle={(id) =>
          onChange({ ...form, brazeTemplateIds: toggleId(form.brazeTemplateIds, id) })
        }
      />

      <LibraryPicker
        id="braze-content-blocks"
        label={intl.formatMessage(connectorSettingsMessages.brazeContentBlocks)}
        hint="Leave empty to import every Content Block that is not a locale copy."
        open={blockPickerOpen}
        onOpenChange={setBlockPickerOpen}
        connected={brazeConnected}
        loading={libraryLoading}
        error={libraryQuery.isError}
        items={contentBlocks}
        selectedIds={form.brazeContentBlockIds}
        selectedNames={selectedBlockNames}
        emptyLabel={intl.formatMessage(connectorSettingsMessages.allContentBlocks)}
        onToggle={(id) =>
          onChange({ ...form, brazeContentBlockIds: toggleId(form.brazeContentBlockIds, id) })
        }
      />

      <Rows spacing="1u">
        <Label htmlFor="braze-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingBrazeTranslations} />
        </Label>
        <Select
          value={form.brazeExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (
              policy !== "seed_empty" &&
              policy !== "refresh_imported" &&
              policy !== "overwrite_all"
            ) {
              return;
            }
            onChange({ ...form, brazeExistingTranslationPolicy: policy });
          }}
        >
          <SelectTrigger id="braze-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                BRAZE_EXISTING_TRANSLATION_POLICY_LABELS[form.brazeExistingTranslationPolicy],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(BRAZE_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [BrazeExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingBrazeCopiesHint} />
        </Text>
      </Rows>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.brazeOverwriteWhenRemoteNewer}
          onCheckedChange={(checked) =>
            onChange({ ...form, brazeOverwriteWhenRemoteNewer: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.overwriteBrazeCopies} />
      </label>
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
          <FormattedMessage {...connectorSettingsMessages.brazeLibraryLoadError} />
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
