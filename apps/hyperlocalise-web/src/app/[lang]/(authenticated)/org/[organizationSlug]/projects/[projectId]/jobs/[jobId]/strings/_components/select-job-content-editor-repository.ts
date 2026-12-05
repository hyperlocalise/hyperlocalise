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
export function selectJobContentEditorRepository({
  enabledRepositoryFullNames,
  savedRepositoryFullName,
}: {
  enabledRepositoryFullNames: readonly string[];
  savedRepositoryFullName: string | null;
}) {
  if (savedRepositoryFullName && enabledRepositoryFullNames.includes(savedRepositoryFullName)) {
    return savedRepositoryFullName;
  }

  if (enabledRepositoryFullNames.length === 1) {
    return enabledRepositoryFullNames[0] ?? null;
  }

  return null;
}

export function canLookupFreshCatRepositoryContext(
  enabledRepositoryFullNames: readonly string[],
  selectedRepositoryFullName: string | null,
) {
  return (
    enabledRepositoryFullNames.length > 0 &&
    (enabledRepositoryFullNames.length === 1 || selectedRepositoryFullName != null)
  );
}

export function sortJobContentEditorProviderFiles<T extends { sourcePath: string }>(
  files: readonly T[],
) {
  return [...files].toSorted((left, right) =>
    left.sourcePath.localeCompare(right.sourcePath, undefined, { sensitivity: "base" }),
  );
}

/** Repository select value that searches every repository of the project. */
export const ALL_CONTENT_EDITOR_REPOSITORIES = "__all__";

export type ContentEditorRepositoryOption = {
  provider: "github" | "gitlab" | "bitbucket";
  fullName: string;
  label: string | null;
};

export function contentEditorRepositoryOptionValue(option: {
  provider: ContentEditorRepositoryOption["provider"];
  fullName: string;
}): string {
  return `${option.provider}:${option.fullName}`;
}

/**
 * The repository select's values for a project's repositories: "all" first when there are
 * several, then one value per repository.
 */
export function contentEditorRepositorySelectValues(
  repositories: readonly ContentEditorRepositoryOption[],
): string[] {
  const values = repositories.map(contentEditorRepositoryOptionValue);
  return values.length > 1 ? [ALL_CONTENT_EDITOR_REPOSITORIES, ...values] : values;
}

/**
 * The select value to show: the saved one while it is still offered (a bare `owner/repo` saved
 * before other providers counts as GitHub), else "all", else the only repository.
 */
export function selectContentEditorRepositoryValue({
  repositories,
  savedValue,
}: {
  repositories: readonly ContentEditorRepositoryOption[];
  savedValue: string | null;
}): string | null {
  const values = contentEditorRepositorySelectValues(repositories);
  if (savedValue) {
    const normalized =
      savedValue === ALL_CONTENT_EDITOR_REPOSITORIES || savedValue.includes(":")
        ? savedValue
        : `github:${savedValue}`;
    if (values.includes(normalized)) {
      return normalized;
    }
  }
  return values[0] ?? null;
}

/** The repositories a lookup names for a select value; null searches the project's repositories. */
export function contentEditorRepositoryLookupScope(
  repositories: readonly ContentEditorRepositoryOption[],
  value: string | null,
): { provider: ContentEditorRepositoryOption["provider"]; fullName: string }[] | null {
  if (!value || value === ALL_CONTENT_EDITOR_REPOSITORIES) {
    return null;
  }
  const match = repositories.find(
    (repository) => contentEditorRepositoryOptionValue(repository) === value,
  );
  return match ? [{ provider: match.provider, fullName: match.fullName }] : null;
}
