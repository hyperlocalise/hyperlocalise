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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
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
import { List, ListItem } from "@/components/ui/list";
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
import type { WorkspaceAutomationFieldErrors } from "@/lib/agents/workspace-automation-view-model";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import type { IntercomRestEndpoint } from "@/lib/intercom/constants";
import { resolveIntercomLocaleKey } from "@/lib/intercom/intercom-locale";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import { uniqueLocales } from "@/packages/automations/choosing-content/source-language-field";

import { applyIntercomHelpCenter, useIntercomContent } from "./use-intercom-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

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
  const [collectionPickerOpen, setCollectionPickerOpen] = useState(false);
  const {
    canLoad,
    canLoadCollections,
    collectionsQuery,
    connectedRestEndpoint,
    helpCenters,
    helpCentersQuery,
    selectedHelpCenter,
  } = useIntercomContent({ organizationSlug, form, intercomConnected });
  const collections = useMemo(() => {
    const loaded = collectionsQuery.data ?? [];
    const byId = new Map(loaded.map((collection) => [collection.id, collection]));
    const extras = form.intercomCollectionIds
      .filter((id) => !byId.has(id))
      .map((id) => ({
        id,
        name: `Collection ${id}`,
        helpCenterId: form.intercomHelpCenterId,
        locales: [],
      }));
    return [...loaded, ...extras];
  }, [collectionsQuery.data, form.intercomCollectionIds, form.intercomHelpCenterId]);
  const selectedCollectionNames = collections
    .filter((collection) => form.intercomCollectionIds.includes(collection.id))
    .map((collection) => collection.name);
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
  const localeMappingRows = useMemo(() => {
    const intercomLocales = sourceLocaleOptions;
    const projectSource = projectSourceLocale?.trim() || "";
    const targets = (projectTargetLocales ?? []).filter((locale) => locale.trim().length > 0);
    const rows = [
      ...(projectSource
        ? [
            {
              projectLocale: projectSource,
              intercomLocale:
                resolveIntercomLocaleKey(
                  form.intercomSourceLocale || projectSource,
                  intercomLocales,
                ) ?? resolveIntercomLocaleKey(projectSource, intercomLocales),
              role: "source" as const,
            },
          ]
        : []),
      ...targets.map((projectLocale) => ({
        projectLocale,
        intercomLocale: resolveIntercomLocaleKey(projectLocale, intercomLocales),
        role: "target" as const,
      })),
    ];
    return rows;
  }, [form.intercomSourceLocale, projectSourceLocale, projectTargetLocales, sourceLocaleOptions]);

  function toggleCollection(collectionId: string) {
    const selected = form.intercomCollectionIds.includes(collectionId);
    onChange({
      ...form,
      intercomCollectionIds: selected
        ? form.intercomCollectionIds.filter((id) => id !== collectionId)
        : [...form.intercomCollectionIds, collectionId],
    });
  }

  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      padding="2u"
    >
      {connectedRestEndpoint ? (
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...connectorSettingsMessages.connectedRegion}
            values={{ region: intl.formatMessage(INTERCOM_REGION_MESSAGES[connectedRestEndpoint]) }}
          />
        </Text>
      ) : null}

      <Rows spacing="1u">
        <Label htmlFor="intercom-help-center">
          <FormattedMessage {...connectorSettingsMessages.helpCenter} />
        </Label>
        {canLoad && helpCentersQuery.isPending ? (
          <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner />
            <FormattedMessage {...connectorSettingsMessages.loadingHelpCenters} />
          </Row>
        ) : helpCentersQuery.isError ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.helpCentersLoadError} />
          </Text>
        ) : (
          <Select
            value={form.intercomHelpCenterId || undefined}
            onValueChange={(helpCenterId) => {
              if (!helpCenterId) {
                return;
              }
              const center = helpCenters.find((item) => String(item.id) === String(helpCenterId));
              if (!center) {
                return;
              }
              onChange(applyIntercomHelpCenter(form, center));
            }}
            disabled={!intercomConnected || helpCenters.length === 0}
          >
            <SelectTrigger
              id="intercom-help-center"
              width="full"
              aria-invalid={Boolean(errors.intercomHelpCenterId)}
            >
              <SelectValue
                placeholder={intl.formatMessage(connectorSettingsMessages.selectHelpCenter)}
              >
                {selectedHelpCenter?.displayName ?? form.intercomHelpCenterId}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {helpCenters.map((center) => (
                <SelectItem
                  key={center.id}
                  value={center.id}
                  label={center.displayName || center.id}
                >
                  {center.displayName || center.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {errors.intercomHelpCenterId ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.intercomHelpCenterId}
          </Text>
        ) : null}
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="intercom-source-locale">
          <FormattedMessage {...connectorSettingsMessages.intercomSourceLocale} />
        </Label>
        <Select
          value={form.intercomSourceLocale || undefined}
          onValueChange={(locale) => {
            if (!locale) {
              return;
            }
            onChange({ ...form, intercomSourceLocale: locale });
          }}
          disabled={!intercomConnected || sourceLocaleOptions.length === 0}
        >
          <SelectTrigger
            id="intercom-source-locale"
            width="full"
            aria-invalid={Boolean(errors.intercomSourceLocale)}
          >
            <SelectValue
              placeholder={intl.formatMessage(connectorSettingsMessages.selectSourceLocale)}
            >
              {form.intercomSourceLocale
                ? formatLocaleOptionLabel(intl, form.intercomSourceLocale)
                : intl.formatMessage(connectorSettingsMessages.selectSourceLocale)}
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
        {errors.intercomSourceLocale ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.intercomSourceLocale}
          </Text>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.intercomSourceLocaleHint} />
          </Text>
        )}
        {localeMappingRows.length > 0 ? (
          <List size="small" tone="subtle" spacing="0.5u">
            {localeMappingRows.map((row) => (
              <ListItem key={`${row.role}-${row.projectLocale}`}>
                {row.role === "source"
                  ? intl.formatMessage(connectorSettingsMessages.sourceLanguage, {
                      language: formatLocaleOptionLabel(intl, row.projectLocale),
                    })
                  : formatLocaleOptionLabel(intl, row.projectLocale)}
                {" → "}
                {row.intercomLocale
                  ? formatLocaleOptionLabel(intl, row.intercomLocale)
                  : intl.formatMessage(connectorSettingsMessages.unmappedSkipped)}
              </ListItem>
            ))}
          </List>
        ) : null}
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="intercom-collections">
          <FormattedMessage {...connectorSettingsMessages.intercomCollections} />
        </Label>
        {!form.intercomHelpCenterId ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.selectHelpCenterFirst} />
          </Text>
        ) : canLoadCollections && collectionsQuery.isPending ? (
          <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner />
            <FormattedMessage {...connectorSettingsMessages.loadingCollections} />
          </Row>
        ) : collectionsQuery.isError ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.intercomCollectionsLoadError} />
          </Text>
        ) : (
          <Popover open={collectionPickerOpen} onOpenChange={setCollectionPickerOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  disabled={!intercomConnected || collections.length === 0}
                  width="full"
                  align="between"
                  weight="regular"
                  id="intercom-collections"
                />
              }
            >
              <Text tagName="span" lineClamp={1} alignment="start" size="inherit">
                {selectedCollectionNames.length > 0
                  ? intl.formatList(selectedCollectionNames, { type: "unit" })
                  : intl.formatMessage(connectorSettingsMessages.allCollections)}
              </Text>
            </PopoverTrigger>
            <PopoverContent align="start" width="anchor" padding="0">
              <Command>
                <CommandInput
                  placeholder={intl.formatMessage(connectorSettingsMessages.searchCollections)}
                />
                <CommandList
                  aria-label={intl.formatMessage(connectorSettingsMessages.webflowCollections)}
                  aria-multiselectable={true}
                >
                  <CommandGroup>
                    <CommandItems
                      items={collections}
                      search={(collection) => ({
                        label: collection.name,
                        keywords: [collection.id],
                      })}
                    >
                      {(collection) => {
                        const checked = form.intercomCollectionIds.includes(collection.id);
                        return (
                          <CommandItem
                            key={collection.id}
                            value={collection.id}
                            checked={checked}
                            onSelect={() => toggleCollection(collection.id)}
                          >
                            <Text tagName="span" lineClamp={1} size="inherit">
                              {collection.name}
                            </Text>
                          </CommandItem>
                        );
                      }}
                    </CommandItems>
                  </CommandGroup>
                </CommandList>
                <CommandEmpty>
                  <FormattedMessage {...connectorSettingsMessages.noCollectionsFound} />
                </CommandEmpty>
              </Command>
            </PopoverContent>
          </Popover>
        )}
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.intercomCollectionsHint} />
        </Text>
      </Rows>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.intercomIncludeDrafts}
          onCheckedChange={(checked) =>
            onChange({ ...form, intercomIncludeDrafts: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.includeDraftArticles} />
      </label>

      <ExistingTranslationsField
        id="intercom-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingIntercomTranslations} />}
        hint={<FormattedMessage {...connectorSettingsMessages.existingIntercomTranslationsHint} />}
        value={form.intercomExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, intercomExistingTranslationPolicy: policy })}
      />

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.intercomOverwriteIntercomDrafts}
          onCheckedChange={(checked) =>
            onChange({ ...form, intercomOverwriteIntercomDrafts: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.overwriteIntercomDrafts} />
      </label>
    </Box>
  );
}
