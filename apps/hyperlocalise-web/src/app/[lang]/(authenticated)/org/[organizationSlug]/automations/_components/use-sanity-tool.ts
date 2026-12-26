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
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  filterTranslatableSanityDocumentTypes,
  sanityDocumentTypeTitle,
} from "@/lib/sanity/localization-mode";
import { pickSanitySourceLocale } from "@/lib/sanity/sanity-locale";
import type { SanityDocumentTypeSummary } from "@/lib/sanity/types";
import { uniqueLocales } from "@/packages/automations/choosing-content/source-language-field";

export const DEFAULT_SANITY_LOCALE_CATALOG = {
  documentType: "locale",
  tagField: "tag",
  titleField: "name",
} as const;

export function normalizedLocaleCatalogFields(form: WorkspaceAutomationFormState) {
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

/** What the Sanity tool can choose from: projects, document types and languages. */
export function useSanityContent({
  organizationSlug,
  form,
  sanityConnected,
  projectSourceLocale,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  sanityConnected: boolean;
  projectSourceLocale?: string | null;
}) {
  const { client, loading: sessionLoading } = useGoSvcClient();
  const canLoad = form.sanityEnabled && sanityConnected;
  const canLoadDataset = canLoad && Boolean(form.sanityProjectId) && Boolean(form.sanityDataset);

  const projectsQuery = useQuery({
    queryKey: ["sanity-projects", organizationSlug],
    enabled: canLoad && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.listSanityProjects(organizationSlug, { signal });
      return body.projects;
    },
  });

  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const selectedProject = projects.find((project) => project.id === form.sanityProjectId);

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

  const translatableDocumentTypes = useMemo(
    () => translatableDocumentTypesQuery.data ?? [],
    [translatableDocumentTypesQuery.data],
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

  const sanityLocaleCatalog = useMemo(() => {
    const fromLocalesCollection = uniqueLocales(sanityLocalesQuery.data?.languages ?? []);
    if (fromLocalesCollection.length > 0) {
      return fromLocalesCollection;
    }
    return uniqueLocales(documentTypesQuery.data?.languages ?? []);
  }, [documentTypesQuery.data?.languages, sanityLocalesQuery.data?.languages]);

  const selectedSanitySourceLocale = useMemo(
    () =>
      pickSanitySourceLocale({
        catalog: sanityLocaleCatalog,
        currentSourceLocale: form.sanitySourceLocale,
        projectSourceLocale,
      }),
    [form.sanitySourceLocale, projectSourceLocale, sanityLocaleCatalog],
  );

  return {
    documentTypesQuery,
    projects,
    projectsQuery,
    sanityLocaleCatalog,
    sanityLocalesQuery,
    selectedProject,
    selectedSanitySourceLocale,
    translatableDocumentTypes,
    translatableDocumentTypesQuery,
  };
}

/**
 * Picks the first project, and keeps the languages and document types the same as in Sanity.
 *
 * It runs for as long as the tool is in the list, because its settings are not always on screen.
 */
export function useSanityDefaults({
  onChange,
  ...input
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  sanityConnected: boolean;
  projectSourceLocale?: string | null;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const { form, projectSourceLocale, sanityConnected } = input;
  const {
    documentTypesQuery,
    projects,
    sanityLocaleCatalog,
    selectedSanitySourceLocale,
    translatableDocumentTypes,
    translatableDocumentTypesQuery,
  } = useSanityContent(input);
  const translatableTypeNames = useMemo(
    () => new Set(translatableDocumentTypes.map((type) => type.name)),
    [translatableDocumentTypes],
  );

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
    const languages = sanityLocaleCatalog;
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
    sanityLocaleCatalog,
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
}
