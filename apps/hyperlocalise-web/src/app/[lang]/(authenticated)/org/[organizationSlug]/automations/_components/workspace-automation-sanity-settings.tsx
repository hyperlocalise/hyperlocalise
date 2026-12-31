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
import { FileTextIcon, CubeIcon, DatabaseIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { LoadingValue } from "@/components/ui/loading-shapes";
import { DisclosureIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Box } from "@/components/ui/layout/box";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { LanguageFlag } from "@/components/ui/language";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import {
  isSanityDocumentTypeLocalizable,
  sanityDocumentI18nModeLabel,
  sanityDocumentTypeTitle,
} from "@/lib/sanity/localization-mode";
import {
  isSanityLocaleSupportedForDocumentType,
  isValidSanitySchemaFieldName,
} from "@/lib/sanity/locale-catalog";
import { resolveSanityLocaleKey } from "@/lib/sanity/sanity-locale";
import type { SanityDocumentTypeSummary, SanityLocaleSource } from "@/lib/sanity/types";
import {
  OptionCheckbox,
  OptionInput,
  OptionRow,
  OptionSection,
  OptionSelect,
} from "@/components/ui/option-row";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import { OptionNote } from "@/packages/automations/choosing-content/option-note";
import { ContentPicker } from "@/packages/automations/choosing-content/content-picker";
import { LanguageMatches } from "@/packages/automations/choosing-content/language-matches";
import {
  SourceLanguageField,
  uniqueLocales,
} from "@/packages/automations/choosing-content/source-language-field";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import {
  DEFAULT_SANITY_LOCALE_CATALOG,
  normalizedLocaleCatalogFields,
  useSanityContent,
} from "./use-sanity-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";
import { toolValuesMessages } from "./workspace-automation-tool-values.messages";

const SANITY_LOCALE_TAG_FIELD_SUGGESTIONS = ["tag", "code", "id"] as const;
const SANITY_LOCALE_TITLE_FIELD_SUGGESTIONS = ["name", "title", "label"] as const;

function isDefaultLocaleCatalog(form: WorkspaceAutomationFormState): boolean {
  const fields = normalizedLocaleCatalogFields(form);
  return (
    fields.documentType === DEFAULT_SANITY_LOCALE_CATALOG.documentType &&
    fields.tagField === DEFAULT_SANITY_LOCALE_CATALOG.tagField &&
    fields.titleField === DEFAULT_SANITY_LOCALE_CATALOG.titleField
  );
}

function LocaleCatalogFieldSuggestions({
  options,
  current,
  onPick,
}: {
  options: readonly string[];
  current: string;
  onPick: (value: string) => void;
}) {
  return (
    <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
      {options.map((option) => (
        <Button
          key={option}
          type="button"
          variant={current === option ? "secondary" : "outline"}
          size="xs"
          font="mono"
          onClick={() => onPick(option)}
        >
          {option}
        </Button>
      ))}
    </Row>
  );
}

function formatSanityLocaleLabel(
  intl: IntlShape,
  tag: string,
  titleByTag: ReadonlyMap<string, string>,
): string {
  const studioTitle = titleByTag.get(tag)?.trim();
  const normalizedTag = canonicalizeLocale(tag) ?? tag;
  if (studioTitle && studioTitle !== tag && studioTitle !== normalizedTag) {
    return `${studioTitle} (${normalizedTag})`;
  }
  return formatLocaleOptionLabel(intl, tag);
}

function localeSourceDescription(
  intl: IntlShape,
  source: SanityLocaleSource,
  localeCount: number,
): string {
  if (source === "catalog") {
    return intl.formatMessage(connectorSettingsMessages.localesFromCollection, {
      count: localeCount,
    });
  }
  if (source === "inferred") {
    return intl.formatMessage(connectorSettingsMessages.localesInferred);
  }
  return intl.formatMessage(connectorSettingsMessages.noLocalesFound);
}

export function WorkspaceAutomationSanitySettings({
  organizationSlug,
  form,
  errors,
  sanityConnected,
  projectSourceLocale,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  sanityConnected: boolean;
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const [localeCatalogOpen, setLocaleCatalogOpen] = useState(false);

  const canLoad = form.sanityEnabled && sanityConnected;
  const canLoadDatasets = canLoad && Boolean(form.sanityProjectId);
  const canLoadDataset = canLoadDatasets && Boolean(form.sanityDataset);

  const {
    documentTypesQuery,
    projects,
    projectsQuery,
    sanityLocaleCatalog,
    sanityLocalesQuery,
    selectedSanitySourceLocale,
    translatableDocumentTypes,
    translatableDocumentTypesQuery,
  } = useSanityContent({ organizationSlug, form, sanityConnected, projectSourceLocale });

  const datasetsQuery = useQuery({
    queryKey: ["sanity-datasets", organizationSlug, form.sanityProjectId],
    enabled: canLoadDatasets && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.listSanityDatasets(organizationSlug, form.sanityProjectId, {
        signal,
      });
      return body.datasets;
    },
  });

  const datasetTypeNamesQuery = useQuery({
    queryKey: [
      "sanity-dataset-type-names",
      organizationSlug,
      form.sanityProjectId,
      form.sanityDataset,
    ],
    enabled: canLoadDataset && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.listSanityTypeNames(
        organizationSlug,
        form.sanityProjectId,
        form.sanityDataset,
        { signal },
      );
      return body.typeNames;
    },
  });

  const localeTitleByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of sanityLocalesQuery.data?.locales ?? []) {
      map.set(entry.tag, entry.title);
    }
    return map;
  }, [sanityLocalesQuery.data?.locales]);

  const localeCatalogFields = normalizedLocaleCatalogFields(form);

  const localeCatalogTypeOptions = useMemo(() => {
    const names = new Set(datasetTypeNamesQuery.data ?? []);
    if (localeCatalogFields.documentType) {
      names.add(localeCatalogFields.documentType);
    }
    return [...names].toSorted((left, right) => left.localeCompare(right));
  }, [datasetTypeNamesQuery.data, localeCatalogFields.documentType]);

  const localeCatalogSummary = useMemo(() => {
    if (!form.sanityDataset) {
      return intl.formatMessage(connectorSettingsMessages.summaryChooseDataset);
    }
    if (sanityLocalesQuery.isFetching) {
      return (
        <LoadingValue
          label={<FormattedMessage {...connectorSettingsMessages.summaryChecking} />}
          width="lg"
        />
      );
    }
    const locales = sanityLocalesQuery.data?.locales ?? [];
    if (locales.length > 0) {
      return intl.formatMessage(connectorSettingsMessages.summaryLocales, {
        count: locales.length,
        documentType: localeCatalogFields.documentType,
      });
    }
    if (!isDefaultLocaleCatalog(form)) {
      return intl.formatMessage(connectorSettingsMessages.summaryNoMatches);
    }
    return intl.formatMessage(connectorSettingsMessages.summaryNoLocales);
  }, [
    form,
    intl,
    localeCatalogFields.documentType,
    sanityLocalesQuery.data?.locales,
    sanityLocalesQuery.isFetching,
  ]);

  const localeCatalogPreviewLocales = sanityLocalesQuery.data?.locales ?? [];

  const resolvedLocaleSource = useMemo((): SanityLocaleSource => {
    if (sanityLocalesQuery.data?.source === "catalog") {
      return "catalog";
    }
    if (documentTypesQuery.data?.localeSource === "inferred") {
      return "inferred";
    }
    if (sanityLocaleCatalog.length > 0) {
      return "inferred";
    }
    return "none";
  }, [
    documentTypesQuery.data?.localeSource,
    sanityLocalesQuery.data?.source,
    sanityLocaleCatalog.length,
  ]);

  const languageOptions = sanityLocaleCatalog;

  const localeMappingRows = useMemo(() => {
    const sanityLocales = languageOptions;
    const projectSource = projectSourceLocale?.trim() || "";
    const targets = (projectTargetLocales ?? []).filter((locale) => locale.trim().length > 0);
    return [
      ...(projectSource
        ? [
            {
              projectLocale: projectSource,
              sanityLocale:
                resolveSanityLocaleKey(
                  selectedSanitySourceLocale || projectSource,
                  sanityLocales,
                ) ?? resolveSanityLocaleKey(projectSource, sanityLocales),
              role: "source" as const,
            },
          ]
        : []),
      ...targets.map((projectLocale) => ({
        projectLocale,
        sanityLocale: resolveSanityLocaleKey(projectLocale, sanityLocales),
        role: "target" as const,
      })),
    ];
  }, [languageOptions, projectSourceLocale, projectTargetLocales, selectedSanitySourceLocale]);

  function unsupportedTypesForSanityLocale(sanityLocale: string | null | undefined): string[] {
    if (!sanityLocale) {
      return [];
    }
    return form.sanityDocumentTypes.filter(
      (typeName) =>
        !isSanityLocaleSupportedForDocumentType({
          sanityLocale,
          documentType: typeName,
          languagesByType: form.sanityLanguagesByType,
          fallbackLanguages: languageOptions,
        }),
    );
  }

  function setSelectedDocumentTypes(nextTypes: SanityDocumentTypeSummary[]) {
    const nextNames = nextTypes.map((type) => type.name);
    const nextModes: Record<string, "document" | "field"> = {};
    for (const type of nextTypes) {
      if (isSanityDocumentTypeLocalizable(type.i18nMode)) {
        nextModes[type.name] = type.i18nMode;
      }
    }
    onChange({
      ...form,
      sanityDocumentTypes: nextNames,
      sanityDocumentTypeModes: nextModes,
      sanityTargetLocales: [],
      ...(nextNames.length === 0 ? { sanityLanguages: [], sanityLanguagesByType: {} } : {}),
    });
  }

  // A saved choice stays readable while its list loads, or when Sanity no longer has it.
  const projectOptions = uniqueLocales([...projects.map(({ id }) => id), form.sanityProjectId]).map(
    (id) => ({
      value: id,
      label: projects.find((project) => project.id === id)?.displayName || id,
      icon: <CubeIcon />,
    }),
  );
  const datasetOptions = uniqueLocales([
    ...(datasetsQuery.data ?? []).map(({ name }) => name),
    form.sanityDataset,
  ]).map((name) => ({ value: name, label: name, icon: <DatabaseIcon /> }));

  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <OptionRow
          label={<FormattedMessage {...connectorSettingsMessages.sanityProject} />}
          error={errors.sanityProjectId}
        >
          {canLoad && projectsQuery.isPending ? (
            <OptionNote state="loading">
              <FormattedMessage {...connectorSettingsMessages.loadingProjects} />
            </OptionNote>
          ) : (
            <OptionSelect
              label={intl.formatMessage(connectorSettingsMessages.sanityProject)}
              value={form.sanityProjectId}
              placeholder={intl.formatMessage(connectorSettingsMessages.chooseProject)}
              options={projectOptions}
              disabled={!sanityConnected}
              onValueChange={(sanityProjectId) =>
                onChange({
                  ...form,
                  sanityProjectId,
                  sanityDataset: "",
                  sanityDocumentTypes: [],
                  sanityDocumentTypeModes: {},
                  sanityLanguages: [],
                  sanityTargetLocales: [],
                })
              }
            />
          )}
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...connectorSettingsMessages.dataset} />}
          error={errors.sanityDataset}
        >
          {canLoadDatasets && datasetsQuery.isPending ? (
            <OptionNote state="loading">
              <FormattedMessage {...connectorSettingsMessages.loadingDatasets} />
            </OptionNote>
          ) : (
            <OptionSelect
              label={intl.formatMessage(connectorSettingsMessages.dataset)}
              value={form.sanityDataset}
              placeholder={intl.formatMessage(connectorSettingsMessages.chooseDataset)}
              options={datasetOptions}
              disabled={!form.sanityProjectId}
              onValueChange={(sanityDataset) =>
                onChange({
                  ...form,
                  sanityDataset,
                  sanityDocumentTypes: [],
                  sanityDocumentTypeModes: {},
                  sanityLanguages: [],
                  sanityTargetLocales: [],
                })
              }
            />
          )}
        </OptionRow>
        <ContentPicker
          required
          label={intl.formatMessage(connectorSettingsMessages.documentTypes)}
          icon={<FileTextIcon />}
          hint={
            form.sanityDataset ? (
              <FormattedMessage {...connectorSettingsMessages.documentTypesHint} />
            ) : null
          }
          error={errors.sanityDocumentTypes}
          unavailable={
            !form.sanityDataset ? (
              <FormattedMessage {...connectorSettingsMessages.selectDatasetFirst} />
            ) : translatableDocumentTypesQuery.isSuccess &&
              translatableDocumentTypes.length === 0 ? (
              <FormattedMessage {...connectorSettingsMessages.noDocumentTypes} />
            ) : null
          }
          loading={canLoadDataset && translatableDocumentTypesQuery.isPending}
          loadError={
            translatableDocumentTypesQuery.isError ? (
              <FormattedMessage {...connectorSettingsMessages.documentTypesLoadError} />
            ) : null
          }
          items={translatableDocumentTypes.map((type) => ({
            id: type.name,
            name: type.title,
            detail: sanityDocumentI18nModeLabel(type.i18nMode),
          }))}
          selectedIds={form.sanityDocumentTypes}
          emptyLabel={intl.formatMessage(toolValuesMessages.chooseDocumentTypes)}
          disabled={!sanityConnected}
          onChange={(names) =>
            setSelectedDocumentTypes(
              translatableDocumentTypes.filter((type) => names.includes(type.name)),
            )
          }
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.drafts} />}>
          <OptionCheckbox
            checked={form.sanityIncludeDrafts}
            onCheckedChange={(sanityIncludeDrafts) => onChange({ ...form, sanityIncludeDrafts })}
          >
            <FormattedMessage {...connectorSettingsMessages.includeDraftDocuments} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.languagesTitle} />}>
        <SourceLanguageField
          value={selectedSanitySourceLocale}
          locales={languageOptions}
          nameOf={(locale) => formatSanityLocaleLabel(intl, locale, localeTitleByTag)}
          hint={
            <>
              {/* Not called empty before it is known to be. */}
              {form.sanityDataset && sanityLocalesQuery.isLoading
                ? null
                : localeSourceDescription(intl, resolvedLocaleSource, languageOptions.length)}{" "}
              <FormattedMessage {...connectorSettingsMessages.sanitySourceLocaleHint} />
            </>
          }
          error={errors.sanitySourceLocale}
          disabled={!form.sanityDataset || sanityLocalesQuery.isLoading || !sanityConnected}
          onChange={(sanitySourceLocale) => onChange({ ...form, sanitySourceLocale })}
        />
        {localeMappingRows.length > 0 ? (
          <LanguageMatches
            matches={localeMappingRows.map(({ projectLocale, sanityLocale }) => {
              const unsupported = unsupportedTypesForSanityLocale(sanityLocale);
              return {
                locale: projectLocale,
                match: sanityLocale
                  ? formatSanityLocaleLabel(intl, sanityLocale, localeTitleByTag)
                  : undefined,
                problem: !sanityLocale
                  ? intl.formatMessage(connectorSettingsMessages.unmappedSkipped)
                  : unsupported.length > 0
                    ? intl.formatMessage(connectorSettingsMessages.notOnTypes, {
                        types: intl.formatList(unsupported.map(sanityDocumentTypeTitle), {
                          type: "unit",
                        }),
                      })
                    : undefined,
              };
            })}
          />
        ) : null}
        <Box border="standard" borderRadius="medium" overflow="hidden">
          {" "}
          <Collapsible open={localeCatalogOpen} onOpenChange={setLocaleCatalogOpen}>
            <CollapsibleTrigger variant="panel">
              <Row tagName="span" spacing="1u" alignY="start" minWidth="0">
                <DisclosureIcon
                  open={localeCatalogOpen}
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
                <Rows tagName="span" spacing="0.25u" minWidth="0">
                  <Text tagName="span" display="block" size="small" weight="medium">
                    <FormattedMessage {...connectorSettingsMessages.localesCollection} />
                  </Text>
                  <Text tagName="span" display="block" size="xsmall" weight="regular" tone="subtle">
                    {localeCatalogSummary}
                  </Text>
                </Rows>
              </Row>
              {!isDefaultLocaleCatalog(form) ? (
                <Box
                  tagName="span"
                  flexSize="fixed"
                  borderRadius="standard"
                  background="muted"
                  paddingX="1u"
                  paddingY="0.25u"
                  textSize="xsmall"
                  textTone="subtle"
                >
                  <FormattedMessage {...connectorSettingsMessages.customLocalesCollection} />
                </Box>
              ) : null}
            </CollapsibleTrigger>
            <CollapsibleContent inset paddingTop="0.5u" spacing="2u">
              <Box
                borderRadius="standard"
                border="standard"
                borderTone="faint"
                background="faint"
                padding="1.5u"
                display="flex"
                flexDirection="column"
                spacing="1u"
              >
                <Row spacing="1u" alignX="spaceBetween" alignY="center">
                  <Text size="small" weight="medium">
                    <FormattedMessage {...connectorSettingsMessages.preview} />
                  </Text>
                  {(sanityLocalesQuery.isFetching || datasetTypeNamesQuery.isFetching) && (
                    <Spinner />
                  )}
                </Row>
                {!form.sanityDataset ? (
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...connectorSettingsMessages.previewNeedsDataset} />
                  </Text>
                ) : localeCatalogPreviewLocales.length > 0 ? (
                  <>
                    <Text size="small" tone="subtle">
                      <FormattedMessage
                        {...connectorSettingsMessages.localesPreviewFields}
                        values={{
                          type: () => (
                            <code className="text-xs">{localeCatalogFields.documentType}</code>
                          ),
                          tag: () => (
                            <code className="text-xs">{localeCatalogFields.tagField}</code>
                          ),
                          title: () => (
                            <code className="text-xs">{localeCatalogFields.titleField}</code>
                          ),
                        }}
                      />
                    </Text>
                    <List direction="row" spacing="1u">
                      {localeCatalogPreviewLocales.slice(0, 12).map((entry) => (
                        <Box
                          tagName="li"
                          key={entry.tag}
                          borderRadius="standard"
                          border="standard"
                          background="canvas"
                          paddingX="1u"
                          paddingY="0.25u"
                          textSize="xsmall"
                        >
                          <LanguageFlag locale={entry.tag} />{" "}
                          {formatSanityLocaleLabel(intl, entry.tag, localeTitleByTag)}
                        </Box>
                      ))}
                      {localeCatalogPreviewLocales.length > 12 ? (
                        <Box
                          tagName="li"
                          paddingX="0.5u"
                          paddingY="0.25u"
                          textSize="xsmall"
                          textTone="subtle"
                        >
                          <FormattedMessage
                            {...connectorSettingsMessages.moreLocales}
                            values={{ count: localeCatalogPreviewLocales.length - 12 }}
                          />
                        </Box>
                      ) : null}
                    </List>
                  </>
                ) : (
                  <Text size="small" tone="subtle">
                    <FormattedMessage
                      {...(isDefaultLocaleCatalog(form)
                        ? connectorSettingsMessages.localesPreviewEmptyDefault
                        : connectorSettingsMessages.localesPreviewEmptyCustom)}
                      values={{
                        type: () => (
                          <code className="text-xs">
                            _type == &quot;{localeCatalogFields.documentType}&quot;
                          </code>
                        ),
                        tag: () => <code className="text-xs">{localeCatalogFields.tagField}</code>,
                      }}
                    />
                  </Text>
                )}
              </Box>

              <Row
                spacing="1u"
                alignX="spaceBetween"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                width="auto"
              >
                <Text size="small" tone="subtle">
                  <FormattedMessage {...connectorSettingsMessages.localesCollectionHint} />
                </Text>
                {!isDefaultLocaleCatalog(form) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...form,
                        sanityLocaleCatalogDocumentType: DEFAULT_SANITY_LOCALE_CATALOG.documentType,
                        sanityLocaleCatalogTagField: DEFAULT_SANITY_LOCALE_CATALOG.tagField,
                        sanityLocaleCatalogTitleField: DEFAULT_SANITY_LOCALE_CATALOG.titleField,
                      })
                    }
                  >
                    <FormattedMessage {...connectorSettingsMessages.resetSanityDefaults} />
                  </Button>
                ) : null}
              </Row>

              <Rows spacing="1u">
                <OptionRow
                  label={<FormattedMessage {...connectorSettingsMessages.documentType} />}
                  help={
                    <FormattedMessage
                      {...connectorSettingsMessages.documentTypeHint}
                      values={{ code: (chunks) => <code className="text-xs">{chunks}</code> }}
                    />
                  }
                >
                  {localeCatalogTypeOptions.length > 0 ? (
                    <OptionSelect
                      label={intl.formatMessage(connectorSettingsMessages.documentType)}
                      value={localeCatalogFields.documentType}
                      options={localeCatalogTypeOptions.map((name) => ({
                        value: name,
                        label: name,
                      }))}
                      disabled={!form.sanityDataset}
                      onValueChange={(sanityLocaleCatalogDocumentType) =>
                        onChange({ ...form, sanityLocaleCatalogDocumentType })
                      }
                    />
                  ) : (
                    <OptionInput
                      label={intl.formatMessage(connectorSettingsMessages.documentType)}
                      width="full"
                      value={form.sanityLocaleCatalogDocumentType}
                      placeholder={DEFAULT_SANITY_LOCALE_CATALOG.documentType}
                      disabled={!form.sanityDataset}
                      spellCheck={false}
                      invalid={
                        form.sanityLocaleCatalogDocumentType.trim().length > 0 &&
                        !isValidSanitySchemaFieldName(localeCatalogFields.documentType)
                      }
                      onValueChange={(sanityLocaleCatalogDocumentType) =>
                        onChange({ ...form, sanityLocaleCatalogDocumentType })
                      }
                    />
                  )}
                </OptionRow>
                <OptionRow
                  label={<FormattedMessage {...connectorSettingsMessages.languageTagField} />}
                  help={
                    <FormattedMessage
                      {...connectorSettingsMessages.languageTagFieldHint}
                      values={{ code: (chunks) => <code className="text-xs">{chunks}</code> }}
                    />
                  }
                >
                  <OptionInput
                    label={intl.formatMessage(connectorSettingsMessages.languageTagField)}
                    width="full"
                    value={form.sanityLocaleCatalogTagField}
                    placeholder={DEFAULT_SANITY_LOCALE_CATALOG.tagField}
                    disabled={!form.sanityDataset}
                    spellCheck={false}
                    invalid={
                      form.sanityLocaleCatalogTagField.trim().length > 0 &&
                      !isValidSanitySchemaFieldName(localeCatalogFields.tagField)
                    }
                    onValueChange={(sanityLocaleCatalogTagField) =>
                      onChange({ ...form, sanityLocaleCatalogTagField })
                    }
                  />
                  <Box paddingX="1u" paddingY="0.5u">
                    <LocaleCatalogFieldSuggestions
                      options={SANITY_LOCALE_TAG_FIELD_SUGGESTIONS}
                      current={localeCatalogFields.tagField}
                      onPick={(sanityLocaleCatalogTagField) =>
                        onChange({ ...form, sanityLocaleCatalogTagField })
                      }
                    />
                  </Box>
                </OptionRow>
                <OptionRow
                  label={<FormattedMessage {...connectorSettingsMessages.displayNameField} />}
                  optional
                  help={<FormattedMessage {...connectorSettingsMessages.displayNameFieldHint} />}
                >
                  <OptionInput
                    label={intl.formatMessage(connectorSettingsMessages.displayNameField)}
                    width="full"
                    value={form.sanityLocaleCatalogTitleField}
                    placeholder={DEFAULT_SANITY_LOCALE_CATALOG.titleField}
                    disabled={!form.sanityDataset}
                    spellCheck={false}
                    invalid={
                      form.sanityLocaleCatalogTitleField.trim().length > 0 &&
                      !isValidSanitySchemaFieldName(localeCatalogFields.titleField)
                    }
                    onValueChange={(sanityLocaleCatalogTitleField) =>
                      onChange({ ...form, sanityLocaleCatalogTitleField })
                    }
                  />
                  <Box paddingX="1u" paddingY="0.5u">
                    <LocaleCatalogFieldSuggestions
                      options={SANITY_LOCALE_TITLE_FIELD_SUGGESTIONS}
                      current={localeCatalogFields.titleField}
                      onPick={(sanityLocaleCatalogTitleField) =>
                        onChange({ ...form, sanityLocaleCatalogTitleField })
                      }
                    />
                  </Box>
                </OptionRow>
              </Rows>
            </CollapsibleContent>
          </Collapsible>
        </Box>
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          value={form.sanityExistingTranslationPolicy}
          onChange={(sanityExistingTranslationPolicy) =>
            onChange({ ...form, sanityExistingTranslationPolicy })
          }
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
          <OptionCheckbox
            checked={form.sanityOverwriteSanityDrafts}
            onCheckedChange={(sanityOverwriteSanityDrafts) =>
              onChange({ ...form, sanityOverwriteSanityDrafts })
            }
          >
            <FormattedMessage {...connectorSettingsMessages.overwriteSanityDrafts} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
