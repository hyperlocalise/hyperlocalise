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
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import type { IntercomHelpCenterSummary } from "@/lib/intercom/articles-api";
import { isIntercomRestEndpoint, type IntercomRestEndpoint } from "@/lib/intercom/constants";
import type { IntercomExistingTranslationPolicy } from "@/lib/intercom/intercom-existing-translation-policy";
import { resolveIntercomLocaleKey } from "@/lib/intercom/intercom-locale";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

const INTERCOM_REGION_MESSAGES: Record<IntercomRestEndpoint, MessageDescriptor> = {
  us: connectorSettingsMessages.regionUs,
  eu: connectorSettingsMessages.regionEurope,
  au: connectorSettingsMessages.regionAustralia,
};

const INTERCOM_EXISTING_TRANSLATION_POLICY_LABELS: Record<
  IntercomExistingTranslationPolicy,
  MessageDescriptor
> = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
};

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

function resolveIntercomFormLocales(input: {
  helpCenterLocales: readonly string[];
  collectionLocales: readonly string[];
  sourceLocale: string;
}): string[] {
  if (input.helpCenterLocales.length > 0) {
    return [...input.helpCenterLocales];
  }
  if (input.collectionLocales.length > 0) {
    return [...input.collectionLocales];
  }
  const sourceLocale = input.sourceLocale.trim();
  return sourceLocale ? [sourceLocale] : [];
}

function applyIntercomHelpCenter(
  form: WorkspaceAutomationFormState,
  center: IntercomHelpCenterSummary,
): WorkspaceAutomationFormState {
  const nextSourceLocale = center.defaultLocale?.trim() || form.intercomSourceLocale.trim() || "en";
  return {
    ...form,
    intercomHelpCenterId: center.id,
    intercomHelpCenterLocales: resolveIntercomFormLocales({
      helpCenterLocales: center.locales ?? [],
      collectionLocales: [],
      sourceLocale: nextSourceLocale,
    }),
    intercomSourceLocale: nextSourceLocale,
    intercomCollectionIds: [],
  };
}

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
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const [collectionPickerOpen, setCollectionPickerOpen] = useState(false);
  const canLoad = form.intercomEnabled && intercomConnected;
  const helpCentersQuery = useQuery({
    queryKey: ["intercom-help-centers", organizationSlug],
    enabled: canLoad && !goSvcLoading,
    queryFn: async ({ signal }) => {
      try {
        const body = await goSvcClient.cms.listIntercomHelpCenters(organizationSlug, { signal });
        return {
          restEndpoint: isIntercomRestEndpoint(body.restEndpoint) ? body.restEndpoint : null,
          helpCenters: body.helpCenters,
        };
      } catch {
        throw new Error("Couldn't load Intercom help centers");
      }
    },
  });

  const canLoadCollections = canLoad && Boolean(form.intercomHelpCenterId);
  const collectionsQuery = useQuery({
    queryKey: ["intercom-collections", organizationSlug, form.intercomHelpCenterId],
    enabled: canLoadCollections && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const body = await goSvcClient.cms.listIntercomCollections(
        organizationSlug,
        form.intercomHelpCenterId,
        { signal },
      );
      return body.collections;
    },
  });

  const helpCenters = useMemo(
    () => helpCentersQuery.data?.helpCenters ?? [],
    [helpCentersQuery.data?.helpCenters],
  );
  const selectedHelpCenter = helpCenters.find(
    (center) => String(center.id) === String(form.intercomHelpCenterId),
  );
  const connectedRestEndpoint = helpCentersQuery.data?.restEndpoint;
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

  useEffect(() => {
    if (!connectedRestEndpoint || connectedRestEndpoint === form.intercomRestEndpoint) {
      return;
    }
    onChange({
      ...form,
      intercomRestEndpoint: connectedRestEndpoint,
    });
  }, [connectedRestEndpoint, form, form.intercomRestEndpoint, onChange]);

  useEffect(() => {
    if (!form.intercomEnabled || !intercomConnected || form.intercomHelpCenterId.trim()) {
      return;
    }
    const firstHelpCenter = helpCenters[0];
    if (!firstHelpCenter) {
      return;
    }
    onChange(applyIntercomHelpCenter(form, firstHelpCenter));
  }, [form, helpCenters, intercomConnected, onChange]);

  useEffect(() => {
    if (!form.intercomHelpCenterId) {
      return;
    }

    const nextLocales = resolveIntercomFormLocales({
      helpCenterLocales: selectedHelpCenter?.locales ?? [],
      collectionLocales: uniqueLocales(
        (collectionsQuery.data ?? []).flatMap((collection) => collection.locales),
      ),
      sourceLocale: selectedHelpCenter?.defaultLocale || form.intercomSourceLocale,
    });
    if (nextLocales.length === 0) {
      return;
    }

    const localesUnchanged =
      nextLocales.length === form.intercomHelpCenterLocales.length &&
      nextLocales.every((locale) => form.intercomHelpCenterLocales.includes(locale));
    const currentSourceLocale = form.intercomSourceLocale.trim();
    const nextSourceLocale = nextLocales.includes(currentSourceLocale)
      ? currentSourceLocale
      : selectedHelpCenter?.defaultLocale?.trim() || nextLocales[0] || currentSourceLocale;
    if (localesUnchanged && nextSourceLocale === form.intercomSourceLocale) {
      return;
    }

    onChange({
      ...form,
      intercomHelpCenterLocales: [...nextLocales],
      intercomSourceLocale: nextSourceLocale,
    });
  }, [collectionsQuery.data, form, selectedHelpCenter, onChange]);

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
                  ? selectedCollectionNames.join(", ")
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

      <Rows spacing="1u">
        <Label htmlFor="intercom-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingIntercomTranslations} />
        </Label>
        <Select
          value={form.intercomExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (
              policy !== "seed_empty" &&
              policy !== "refresh_imported" &&
              policy !== "overwrite_all"
            ) {
              return;
            }
            onChange({ ...form, intercomExistingTranslationPolicy: policy });
          }}
        >
          <SelectTrigger id="intercom-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                INTERCOM_EXISTING_TRANSLATION_POLICY_LABELS[form.intercomExistingTranslationPolicy],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(INTERCOM_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [IntercomExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingIntercomTranslationsHint} />
        </Text>
      </Rows>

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
