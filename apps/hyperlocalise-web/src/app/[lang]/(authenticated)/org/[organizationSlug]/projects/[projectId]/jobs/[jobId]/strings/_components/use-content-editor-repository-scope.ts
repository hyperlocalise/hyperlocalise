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
"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";

import {
  contentEditorFileRepositoryPreferenceKey,
  readCatFileRepositoryPreference,
  writeCatFileRepositoryPreference,
} from "./job-content-editor-repository-preference";
import {
  contentEditorRepositoryLookupScope,
  contentEditorRepositorySelectValues,
  selectContentEditorRepositoryValue,
  type ContentEditorRepositoryOption,
} from "./select-job-content-editor-repository";

/**
 * The repositories String Context searches from the content editor: the project's linked
 * repositories (or the workspace's enabled GitHub ones), the value shown in the repository
 * select for the current file, and the repositories a lookup should name for it.
 */
export function useContentEditorRepositoryScope({
  organizationSlug,
  projectId,
  enabled,
  preferencePath,
}: {
  organizationSlug: string;
  projectId: string;
  enabled: boolean;
  /** Source path, or the all-files path, the selection is remembered for. */
  preferencePath: string | null;
}) {
  const query = useQuery({
    queryKey: ["project-repositories", organizationSlug, projectId],
    enabled,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].repositories.$get({ param: { organizationSlug, projectId } });
      if (response.status !== 200) {
        throw new Error("Failed to load repositories");
      }
      return (await response.json()).projectRepositories;
    },
  });

  const repositories = useMemo<ContentEditorRepositoryOption[]>(
    () =>
      (query.data?.repositories ?? []).map((repository) => ({
        provider: repository.provider,
        fullName: repository.fullName,
        label: repository.label,
      })),
    [query.data],
  );

  const preferenceKey = preferencePath
    ? contentEditorFileRepositoryPreferenceKey(organizationSlug, projectId, preferencePath)
    : null;
  const [override, setOverride] = useState<string | null>(null);

  useEffect(() => {
    setOverride(null);
  }, [preferenceKey]);

  const autoSelectedValue = useMemo(
    () =>
      preferenceKey
        ? selectContentEditorRepositoryValue({
            repositories,
            savedValue: readCatFileRepositoryPreference(preferenceKey),
          })
        : null,
    [preferenceKey, repositories],
  );
  const selectedValue = override ?? autoSelectedValue;
  const lookupScope = useMemo(
    () => contentEditorRepositoryLookupScope(repositories, selectedValue),
    [repositories, selectedValue],
  );
  const selectValues = useMemo(
    () => contentEditorRepositorySelectValues(repositories),
    [repositories],
  );

  const chooseRepository = (value: string, destinationPreferencePath?: string) => {
    const path = destinationPreferencePath ?? preferencePath;
    if (!path) {
      return;
    }
    writeCatFileRepositoryPreference(
      contentEditorFileRepositoryPreferenceKey(organizationSlug, projectId, path),
      value,
    );
    setOverride(value);
  };

  return {
    repositories,
    selectValues,
    selectedValue,
    lookupScope,
    canLookupFreshContext: repositories.length > 0,
    isRepositoryMissing: query.isSuccess && repositories.length === 0,
    isError: query.isError,
    chooseRepository,
  };
}
