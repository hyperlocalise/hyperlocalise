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
import { CaretRightIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import type { SanityExistingTranslationPolicy } from "@/lib/sanity/existing-translation-policy";
import {
  filterTranslatableSanityDocumentTypes,
  isSanityDocumentTypeLocalizable,
  sanityDocumentI18nModeLabel,
  sanityDocumentTypeTitle,
} from "@/lib/sanity/localization-mode";
import {
  isSanityLocaleSupportedForDocumentType,
  isValidSanitySchemaFieldName,
} from "@/lib/sanity/locale-catalog";
import { cn } from "@/lib/primitives/cn";
import { pickSanitySourceLocale, resolveSanityLocaleKey } from "@/lib/sanity/sanity-locale";
import type { SanityDocumentTypeSummary, SanityLocaleSource } from "@/lib/sanity/types";

const DEFAULT_SANITY_LOCALE_CATALOG = {
  documentType: "locale",
  tagField: "tag",
  titleField: "name",
} as const;

const SANITY_LOCALE_TAG_FIELD_SUGGESTIONS = ["tag", "code", "id"] as const;
const SANITY_LOCALE_TITLE_FIELD_SUGGESTIONS = ["name", "title", "label"] as const;

const SANITY_EXISTING_TRANSLATION_POLICY_LABELS: Record<SanityExistingTranslationPolicy, string> = {
  seed_empty: "Only empty locales",
  refresh_imported: "Refresh imported locales",
  overwrite_all: "Overwrite all locales",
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

function normalizedLocaleCatalogFields(form: WorkspaceAutomationFormState) {
  return {
    documentType:
      form.sanityLocaleCatalogDocumentType.trim() || DEFAULT_SANITY_LOCALE_CATALOG.documentType,
    tagField: form.sanityLocaleCatalogTagField.trim() || DEFAULT_SANITY_LOCALE_CATALOG.tagField,
    titleField:
      form.sanityLocaleCatalogTitleField.trim() || DEFAULT_SANITY_LOCALE_CATALOG.titleField,
  };
}

function sanityLocaleCatalogQuery(form: WorkspaceAutomationFormState) {
  const fields = normalizedLocaleCatalogFields(form);
  return {
    localeType: fields.documentType,
    tagField: fields.tagField,
    titleField: fields.titleField,
  };
}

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
    <Row spacing="0.75u" wrap="wrap" constrainChildren={false} width="auto">
      {options.map((option) => (
        <Button
          key={option}
          type="button"
          variant={current === option ? "secondary" : "outline"}
          size="xs"
          className="px-2 font-mono"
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

function localeSourceDescription(source: SanityLocaleSource, localeCount: number): string {
  if (source === "catalog") {
    const label = localeCount === 1 ? "locale" : "locales";
    return `From Locales collection (${localeCount} ${label}).`;
  }
  if (source === "inferred") {
    return "Inferred from content. Add a Locales collection in Studio for an exact list.";
  }
  return "No locales found.";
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

  const projectsQuery = useQuery({
    queryKey: ["sanity-projects", organizationSlug],
    enabled: canLoad && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.listSanityProjects(organizationSlug, { signal });
      return body.projects;
    },
  });

  const projects = projectsQuery.data ?? [];
  const selectedProject = projects.find((project) => project.id === form.sanityProjectId);

  useEffect(() => {
    if (!form.sanityEnabled || !sanityConnected || form.sanityProjectId.trim()) {
      return;
    }
    const firstProject = projects[0];
    if (!firstProject) {
      return;
    }
    onChange({
      ...form,
      sanityProjectId: firstProject.id,
      sanityDataset: "",
      sanityDocumentTypes: [],
      sanityDocumentTypeModes: {},
      sanityLanguages: [],
      sanityTargetLocales: [],
    });
  }, [form, onChange, projects, sanityConnected]);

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

  const translatableDocumentTypesQuery = useQuery({
    queryKey: [
      "sanity-translatable-document-types",
      organizationSlug,
      form.sanityProjectId,
      form.sanityDataset,
    ],
    enabled: canLoadDataset && !sessionLoading,
    queryFn: async ({ signal }) => {
      const { typeNames } = await client.cms.listSanityTypeNames(
        organizationSlug,
        form.sanityProjectId,
        form.sanityDataset,
        { signal },
      );
      if (typeNames.length === 0) {
        return [] as SanityDocumentTypeSummary[];
      }

      const body = await client.cms.listSanityDocumentTypes(
        organizationSlug,
        form.sanityProjectId,
        form.sanityDataset,
        { typeNames },
        { signal },
      );
      const types = body.types.map((type) => ({
        ...type,
        title: type.title || sanityDocumentTypeTitle(type.name),
      }));
      return filterTranslatableSanityDocumentTypes(types);
    },
  });

  const translatableDocumentTypes = translatableDocumentTypesQuery.data ?? [];
  const translatableTypeNames = useMemo(
    () => new Set(translatableDocumentTypes.map((type) => type.name)),
    [translatableDocumentTypes],
  );

  const localeCatalogQuery = sanityLocaleCatalogQuery(form);

  const sanityLocalesQuery = useQuery({
    queryKey: [
      "sanity-locales",
      organizationSlug,
      form.sanityProjectId,
      form.sanityDataset,
      localeCatalogQuery.localeType,
      localeCatalogQuery.tagField,
      localeCatalogQuery.titleField,
    ],
    enabled: canLoadDataset && !sessionLoading,
    queryFn: ({ signal }) =>
      client.cms.listSanityLocales(
        organizationSlug,
        form.sanityProjectId,
        form.sanityDataset,
        localeCatalogQuery,
        { signal },
      ),
  });

  const documentTypesQuery = useQuery({
    queryKey: [
      "sanity-document-types",
      organizationSlug,
      form.sanityProjectId,
      form.sanityDataset,
      form.sanityDocumentTypes.join(","),
      form.sanitySourceLocale,
      localeCatalogQuery.localeType,
      localeCatalogQuery.tagField,
      localeCatalogQuery.titleField,
    ],
    enabled: canLoadDataset && form.sanityDocumentTypes.length > 0 && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.listSanityDocumentTypes(
        organizationSlug,
        form.sanityProjectId,
        form.sanityDataset,
        {
          typeNames: form.sanityDocumentTypes,
          sourceLocale: form.sanitySourceLocale.trim() || undefined,
          ...localeCatalogQuery,
        },
        { signal },
      );
      return { ...body, unsupportedSourceTypes: body.unsupportedSourceTypes ?? [] };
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
      return "Choose a dataset to detect locale documents";
    }
    if (sanityLocalesQuery.isFetching) {
      return "Checking Locales collection…";
    }
    const locales = sanityLocalesQuery.data?.locales ?? [];
    if (locales.length > 0) {
      return `${locales.length} locale${locales.length === 1 ? "" : "s"} from ${localeCatalogFields.documentType}`;
    }
    if (!isDefaultLocaleCatalog(form)) {
      return "No matching documents — try other field names";
    }
    return "No locale documents in dataset";
  }, [
    form,
    form.sanityDataset,
    localeCatalogFields.documentType,
    sanityLocalesQuery.data?.locales,
    sanityLocalesQuery.isFetching,
  ]);

  const localeCatalogPreviewLocales = sanityLocalesQuery.data?.locales ?? [];

  const sanityLocaleCatalog = useMemo(() => {
    const fromLocalesCollection = uniqueLocales(sanityLocalesQuery.data?.languages ?? []);
    if (fromLocalesCollection.length > 0) {
      return fromLocalesCollection;
    }
    return uniqueLocales(documentTypesQuery.data?.languages ?? []);
  }, [documentTypesQuery.data?.languages, sanityLocalesQuery.data?.languages]);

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

  const resolvedSanityLanguages = sanityLocaleCatalog;

  const languageOptions = sanityLocaleCatalog;

  const selectedSanitySourceLocale = useMemo(
    () =>
      pickSanitySourceLocale({
        catalog: sanityLocaleCatalog,
        currentSourceLocale: form.sanitySourceLocale,
        projectSourceLocale,
      }),
    [form.sanitySourceLocale, projectSourceLocale, sanityLocaleCatalog],
  );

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

  useEffect(() => {
    if (!form.sanityEnabled || !sanityConnected || sanityLocaleCatalog.length === 0) {
      return;
    }
    if (selectedSanitySourceLocale === form.sanitySourceLocale) {
      return;
    }
    onChange({
      ...form,
      sanitySourceLocale: selectedSanitySourceLocale,
    });
  }, [form, onChange, sanityConnected, sanityLocaleCatalog.length, selectedSanitySourceLocale]);

  useEffect(() => {
    if (!form.sanityEnabled || !sanityConnected) {
      return;
    }
    const languages = resolvedSanityLanguages;
    if (languages.length === 0) {
      return;
    }
    const nextLanguagesByType = Object.fromEntries(
      (documentTypesQuery.data?.types ?? [])
        .filter((type) => type.languages.length > 0)
        .map((type) => [type.name, type.languages]),
    );
    const languagesUnchanged =
      languages.length === form.sanityLanguages.length &&
      languages.every((locale) => form.sanityLanguages.includes(locale));
    const languagesByTypeUnchanged =
      Object.keys(nextLanguagesByType).length === Object.keys(form.sanityLanguagesByType).length &&
      Object.entries(nextLanguagesByType).every(
        ([typeName, typeLanguages]) =>
          form.sanityLanguagesByType[typeName]?.length === typeLanguages.length &&
          typeLanguages.every((locale) => form.sanityLanguagesByType[typeName]?.includes(locale)),
      );
    if (languagesUnchanged && languagesByTypeUnchanged) {
      if (form.sanityTargetLocales.length === 0) {
        return;
      }
      onChange({
        ...form,
        sanityTargetLocales: [],
      });
      return;
    }
    onChange({
      ...form,
      sanityLanguages: [...languages],
      sanityLanguagesByType: nextLanguagesByType,
      sanitySourceLocale: pickSanitySourceLocale({
        catalog: languages,
        currentSourceLocale: form.sanitySourceLocale,
        projectSourceLocale,
      }),
      sanityTargetLocales: [],
    });
  }, [
    documentTypesQuery.data?.types,
    form,
    onChange,
    projectSourceLocale,
    resolvedSanityLanguages,
    sanityConnected,
  ]);

  useEffect(() => {
    if (translatableDocumentTypesQuery.isLoading || translatableTypeNames.size === 0) {
      return;
    }
    const pruned = form.sanityDocumentTypes.filter((name) => translatableTypeNames.has(name));
    if (pruned.length === form.sanityDocumentTypes.length) {
      return;
    }
    const nextModes = { ...form.sanityDocumentTypeModes };
    for (const name of Object.keys(nextModes)) {
      if (!pruned.includes(name)) {
        delete nextModes[name];
      }
    }
    onChange({
      ...form,
      sanityDocumentTypes: pruned,
      sanityDocumentTypeModes: nextModes,
      sanityTargetLocales: [],
      ...(pruned.length === 0 ? { sanityLanguages: [], sanityLanguagesByType: {} } : {}),
    });
  }, [form, onChange, translatableDocumentTypesQuery.isLoading, translatableTypeNames]);

  const selectedDocumentTypes = useMemo(
    () => translatableDocumentTypes.filter((type) => form.sanityDocumentTypes.includes(type.name)),
    [form.sanityDocumentTypes, translatableDocumentTypes],
  );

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

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <Rows spacing="1u">
        <Label htmlFor="sanity-project">Sanity project</Label>
        {canLoad && projectsQuery.isPending ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            Loading projects…
          </div>
        ) : (
          <Select
            value={form.sanityProjectId || undefined}
            onValueChange={(projectId) => {
              if (!projectId) {
                return;
              }
              onChange({
                ...form,
                sanityProjectId: projectId,
                sanityDataset: "",
                sanityDocumentTypes: [],
                sanityDocumentTypeModes: {},
                sanityLanguages: [],
                sanityTargetLocales: [],
              });
            }}
          >
            <SelectTrigger id="sanity-project" width="full">
              <SelectValue placeholder="Choose a project">
                {selectedProject?.displayName ?? form.sanityProjectId}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {projects.map((project) => (
                <SelectItem
                  key={project.id}
                  value={project.id}
                  label={project.displayName || project.id}
                >
                  {project.displayName || project.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {errors.sanityProjectId ? (
          <Text size="small" tone="critical">
            {errors.sanityProjectId}
          </Text>
        ) : null}
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="sanity-dataset">Dataset</Label>
        {canLoadDatasets && datasetsQuery.isPending ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            Loading datasets…
          </div>
        ) : (
          <Select
            value={form.sanityDataset || undefined}
            onValueChange={(dataset) => {
              if (!dataset) {
                return;
              }
              onChange({
                ...form,
                sanityDataset: dataset,
                sanityDocumentTypes: [],
                sanityDocumentTypeModes: {},
                sanityLanguages: [],
                sanityTargetLocales: [],
              });
            }}
            disabled={!form.sanityProjectId}
          >
            <SelectTrigger id="sanity-dataset" width="full">
              <SelectValue placeholder="Choose a dataset">
                {form.sanityDataset || undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(datasetsQuery.data ?? []).map((dataset) => (
                <SelectItem key={dataset.name} value={dataset.name} label={dataset.name}>
                  {dataset.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {errors.sanityDataset ? (
          <Text size="small" tone="critical">
            {errors.sanityDataset}
          </Text>
        ) : null}
      </Rows>

      <div className="space-y-2">
        <Label htmlFor="sanity-document-types">Document types</Label>
        {!form.sanityDataset ? (
          <Text size="small" tone="subtle">
            Select a dataset first.
          </Text>
        ) : canLoadDataset && translatableDocumentTypesQuery.isPending ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            Loading translatable document types…
          </div>
        ) : translatableDocumentTypesQuery.isError ? (
          <Text size="small" tone="critical">
            Failed to load document types.
          </Text>
        ) : translatableDocumentTypes.length === 0 ? (
          <Text size="small" tone="subtle">
            No translatable document types found. Configure document- or field-level i18n in your
            Sanity schema.
          </Text>
        ) : (
          <Combobox
            items={translatableDocumentTypes}
            multiple
            value={selectedDocumentTypes}
            onValueChange={setSelectedDocumentTypes}
            itemToValue={(type) => type.name}
            itemToLabel={(type) => type.title}
            itemToKeywords={(type) => [type.name, sanityDocumentI18nModeLabel(type.i18nMode)]}
            disabled={!sanityConnected}
          >
            <ComboboxChips
              id="sanity-document-types"
              className="w-full"
              aria-invalid={Boolean(errors.sanityDocumentTypes) || undefined}
            >
              <ComboboxValue>
                {selectedDocumentTypes.map((type) => (
                  <ComboboxChip key={type.name} value={type}>
                    {type.title}
                  </ComboboxChip>
                ))}
              </ComboboxValue>
              <ComboboxChipsInput placeholder="Search document types" />
            </ComboboxChips>
            <ComboboxContent>
              <ComboboxEmpty>No matching document types.</ComboboxEmpty>
              <ComboboxList>
                {(type: (typeof translatableDocumentTypes)[number]) => (
                  <ComboboxItem key={type.name} value={type}>
                    <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                      <Text tagName="span" display="block" lineClamp={1} size="inherit">
                        {type.title}
                      </Text>
                      <Text
                        tagName="span"
                        display="block"
                        lineClamp={1}
                        size="xsmall"
                        tone="subtle"
                      >
                        {sanityDocumentI18nModeLabel(type.i18nMode)}
                      </Text>
                    </Text>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        )}
        {errors.sanityDocumentTypes ? (
          <Text size="small" tone="critical">
            {errors.sanityDocumentTypes}
          </Text>
        ) : form.sanityDataset ? (
          <Text size="xsmall" tone="subtle">
            Only types with document- or field-level i18n in this dataset. Studio can list more that
            are not localized.
          </Text>
        ) : null}
      </div>

      <Collapsible
        open={localeCatalogOpen}
        onOpenChange={setLocaleCatalogOpen}
        className="rounded-lg border border-border p-3"
      >
        <CollapsibleTrigger className="flex w-full items-start justify-between gap-3 text-start">
          <span className="flex min-w-0 items-start gap-2">
            <CaretRightIcon
              className={cn(
                "mt-0.5 size-4 shrink-0 text-muted-foreground",
                localeCatalogOpen && "rotate-90",
              )}
            />
            <span className="min-w-0 space-y-0.5">
              <Text tagName="span" display="block" size="small" weight="medium">
                Locales collection
              </Text>
              <Text tagName="span" display="block" size="xsmall" weight="regular" tone="subtle">
                {localeCatalogSummary}
              </Text>
            </span>
          </span>
          {!isDefaultLocaleCatalog(form) ? (
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              Custom
            </span>
          ) : null}
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-4">
          <div className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-3">
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <Text size="small" weight="medium">
                Preview
              </Text>
              {(sanityLocalesQuery.isFetching || datasetTypeNamesQuery.isFetching) && (
                <Spinner className="size-4" />
              )}
            </Row>
            {!form.sanityDataset ? (
              <Text size="xsmall" tone="subtle">
                Select a Sanity dataset to query locale documents in Content Lake.
              </Text>
            ) : localeCatalogPreviewLocales.length > 0 ? (
              <>
                <Text size="xsmall" tone="subtle">
                  Language tags for the picker below come from published{" "}
                  <code className="text-xs">{localeCatalogFields.documentType}</code> documents (
                  <code className="text-xs">{localeCatalogFields.tagField}</code> → tag,{" "}
                  <code className="text-xs">{localeCatalogFields.titleField}</code> → label).
                </Text>
                <ul className="flex flex-wrap gap-1.5">
                  {localeCatalogPreviewLocales.slice(0, 12).map((entry) => (
                    <li
                      key={entry.tag}
                      className="rounded-md border border-border bg-background px-2 py-0.5 text-xs"
                    >
                      {formatSanityLocaleLabel(intl, entry.tag, localeTitleByTag)}
                    </li>
                  ))}
                  {localeCatalogPreviewLocales.length > 12 ? (
                    <li className="px-1 py-0.5 text-xs text-muted-foreground">
                      +{localeCatalogPreviewLocales.length - 12} more
                    </li>
                  ) : null}
                </ul>
              </>
            ) : (
              <Text size="xsmall" tone="subtle">
                No published documents matched{" "}
                <code className="text-xs">
                  _type == &quot;{localeCatalogFields.documentType}&quot;
                </code>{" "}
                with a defined <code className="text-xs">{localeCatalogFields.tagField}</code>{" "}
                field.
                {isDefaultLocaleCatalog(form)
                  ? " Add locale documents in Studio or map a custom type below."
                  : " Try another document type or field name, or reset to Sanity defaults."}
              </Text>
            )}
          </div>

          <Row
            spacing="1u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <Text size="xsmall" tone="subtle">
              Map how Hyperlocalise reads your Studio Locales collection.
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
                Reset to Sanity defaults
              </Button>
            ) : null}
          </Row>

          <div className="grid gap-4 sm:grid-cols-1">
            <Rows spacing="1u">
              <Label htmlFor="sanity-locale-document-type">Document type</Label>
              {localeCatalogTypeOptions.length > 0 ? (
                <Select
                  value={localeCatalogFields.documentType}
                  onValueChange={(documentType) => {
                    if (!documentType) {
                      return;
                    }
                    onChange({ ...form, sanityLocaleCatalogDocumentType: documentType });
                  }}
                  disabled={!form.sanityDataset}
                >
                  <SelectTrigger
                    id="sanity-locale-document-type"
                    width="full"
                    className="font-mono text-sm"
                  >
                    <SelectValue placeholder="locale">
                      {localeCatalogFields.documentType}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {localeCatalogTypeOptions.map((typeName) => (
                      <SelectItem key={typeName} value={typeName} label={typeName}>
                        {typeName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="sanity-locale-document-type"
                  value={form.sanityLocaleCatalogDocumentType}
                  onChange={(event) =>
                    onChange({ ...form, sanityLocaleCatalogDocumentType: event.target.value })
                  }
                  placeholder={DEFAULT_SANITY_LOCALE_CATALOG.documentType}
                  disabled={!form.sanityDataset}
                  font="mono"
                  aria-invalid={
                    form.sanityLocaleCatalogDocumentType.trim().length > 0 &&
                    !isValidSanitySchemaFieldName(localeCatalogFields.documentType)
                  }
                />
              )}
              <Text size="xsmall" tone="subtle">
                Sanity document type that stores each language (usually{" "}
                <code className="text-xs">locale</code>).
              </Text>
            </Rows>

            <div className="space-y-2">
              <Label htmlFor="sanity-locale-tag-field">Language tag field</Label>
              <Input
                id="sanity-locale-tag-field"
                value={form.sanityLocaleCatalogTagField}
                onChange={(event) =>
                  onChange({ ...form, sanityLocaleCatalogTagField: event.target.value })
                }
                placeholder={DEFAULT_SANITY_LOCALE_CATALOG.tagField}
                disabled={!form.sanityDataset}
                font="mono"
                aria-invalid={
                  form.sanityLocaleCatalogTagField.trim().length > 0 &&
                  !isValidSanitySchemaFieldName(localeCatalogFields.tagField)
                }
              />
              <LocaleCatalogFieldSuggestions
                options={SANITY_LOCALE_TAG_FIELD_SUGGESTIONS}
                current={localeCatalogFields.tagField}
                onPick={(tagField) => onChange({ ...form, sanityLocaleCatalogTagField: tagField })}
              />
              <Text size="xsmall" tone="subtle">
                Field whose value becomes the BCP-47 tag (for example{" "}
                <code className="text-xs">en-US</code>
                ).
              </Text>
            </div>

            <div className="space-y-2">
              <Label htmlFor="sanity-locale-title-field">Display name field</Label>
              <Input
                id="sanity-locale-title-field"
                value={form.sanityLocaleCatalogTitleField}
                onChange={(event) =>
                  onChange({ ...form, sanityLocaleCatalogTitleField: event.target.value })
                }
                placeholder={DEFAULT_SANITY_LOCALE_CATALOG.titleField}
                disabled={!form.sanityDataset}
                font="mono"
                aria-invalid={
                  form.sanityLocaleCatalogTitleField.trim().length > 0 &&
                  !isValidSanitySchemaFieldName(localeCatalogFields.titleField)
                }
              />
              <LocaleCatalogFieldSuggestions
                options={SANITY_LOCALE_TITLE_FIELD_SUGGESTIONS}
                current={localeCatalogFields.titleField}
                onPick={(titleField) =>
                  onChange({ ...form, sanityLocaleCatalogTitleField: titleField })
                }
              />
              <Text size="xsmall" tone="subtle">
                Optional label shown in the locale picker (falls back to the tag).
              </Text>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Rows spacing="1u">
        <Label htmlFor="sanity-source-locale">Sanity source locale</Label>
        <Select
          value={selectedSanitySourceLocale || undefined}
          onValueChange={(sanitySourceLocale) => {
            if (!sanitySourceLocale) {
              return;
            }
            onChange({ ...form, sanitySourceLocale });
          }}
          disabled={
            !form.sanityDataset ||
            languageOptions.length === 0 ||
            sanityLocalesQuery.isLoading ||
            !sanityConnected
          }
        >
          <SelectTrigger
            id="sanity-source-locale"
            width="full"
            aria-invalid={Boolean(errors.sanitySourceLocale)}
          >
            <SelectValue placeholder="Choose source locale">
              {selectedSanitySourceLocale
                ? formatSanityLocaleLabel(intl, selectedSanitySourceLocale, localeTitleByTag)
                : "Choose source locale"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {languageOptions.map((locale) => (
              <SelectItem
                key={locale}
                value={locale}
                label={formatSanityLocaleLabel(intl, locale, localeTitleByTag)}
              >
                {formatSanityLocaleLabel(intl, locale, localeTitleByTag)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.sanitySourceLocale ? (
          <p data-slot="field-error" className="text-sm text-destructive">
            {errors.sanitySourceLocale}
          </p>
        ) : (
          <Text size="xsmall" tone="subtle">
            {localeSourceDescription(resolvedLocaleSource, languageOptions.length)}
          </Text>
        )}
        {!errors.sanitySourceLocale ? (
          <Text size="xsmall" tone="subtle">
            The Sanity language for original copy. It must be the same language as the project
            source, for example English (United States) maps to English (en).
          </Text>
        ) : null}
        {localeMappingRows.length > 0 ? (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {localeMappingRows.map((row) => {
              const unsupportedTypes = unsupportedTypesForSanityLocale(row.sanityLocale);
              return (
                <li key={`${row.role}-${row.projectLocale}`}>
                  {formatLocaleOptionLabel(intl, row.projectLocale)}
                  {row.role === "source" ? " (source)" : ""}
                  {" → "}
                  {row.sanityLocale
                    ? formatSanityLocaleLabel(intl, row.sanityLocale, localeTitleByTag)
                    : "Unmapped, skipped"}
                  {unsupportedTypes.length > 0
                    ? ` (not on ${unsupportedTypes.map((typeName) => sanityDocumentTypeTitle(typeName)).join(", ")})`
                    : ""}
                </li>
              );
            })}
          </ul>
        ) : null}
      </Rows>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.sanityIncludeDrafts}
          onCheckedChange={(checked) =>
            onChange({ ...form, sanityIncludeDrafts: checked === true })
          }
        />
        Include draft documents on import
      </label>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.sanityOverwriteSanityDrafts}
          onCheckedChange={(checked) =>
            onChange({ ...form, sanityOverwriteSanityDrafts: checked === true })
          }
        />
        Overwrite Sanity drafts when remote target is newer
      </label>

      <Rows spacing="1u">
        <Label htmlFor="sanity-existing-translation-policy">Existing Sanity translations</Label>
        <Select
          value={form.sanityExistingTranslationPolicy}
          onValueChange={(sanityExistingTranslationPolicy) =>
            onChange({
              ...form,
              sanityExistingTranslationPolicy:
                sanityExistingTranslationPolicy as SanityExistingTranslationPolicy,
            })
          }
        >
          <SelectTrigger id="sanity-existing-translation-policy" width="full">
            <SelectValue>
              {SANITY_EXISTING_TRANSLATION_POLICY_LABELS[form.sanityExistingTranslationPolicy]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.keys(
                SANITY_EXISTING_TRANSLATION_POLICY_LABELS,
              ) as SanityExistingTranslationPolicy[]
            ).map((policy) => (
              <SelectItem key={policy} value={policy}>
                {SANITY_EXISTING_TRANSLATION_POLICY_LABELS[policy]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Rows>
    </div>
  );
}
