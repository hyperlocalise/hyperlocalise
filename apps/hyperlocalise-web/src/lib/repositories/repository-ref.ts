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
import { z } from "zod";

export const REPOSITORY_PROVIDERS = ["github", "gitlab", "bitbucket"] as const;

export type RepositoryProvider = (typeof REPOSITORY_PROVIDERS)[number];

export const repositoryProviderSchema = z.enum(REPOSITORY_PROVIDERS);

/** A repository on one of the connected git providers. `fullName` is `owner/repo` or a GitLab path. */
export type RepositoryRef = {
  provider: RepositoryProvider;
  fullName: string;
};

export const repositoryRefSchema = z.object({
  provider: repositoryProviderSchema,
  fullName: z.string().trim().min(1).max(255),
});

/** Most repositories one request may name. */
export const MAX_REQUEST_REPOSITORIES = 10;

export const repositoryRefListSchema = z.array(repositoryRefSchema).max(MAX_REQUEST_REPOSITORIES);

/** Stable `provider:fullName` key, the same shape the chat composer uses. */
export function repositoryRefKey(ref: RepositoryRef): string {
  return `${ref.provider}:${ref.fullName}`;
}

export function parseRepositoryRefKey(key: string): RepositoryRef | null {
  const separator = key.indexOf(":");
  if (separator <= 0) {
    return null;
  }
  const provider = repositoryProviderSchema.safeParse(key.slice(0, separator));
  const fullName = key.slice(separator + 1).trim();
  if (!provider.success || !fullName) {
    return null;
  }
  return { provider: provider.data, fullName };
}

/**
 * The name string context rows are cached under. GitHub keeps the bare `owner/repo` that rows
 * written before other providers used; GitLab and Bitbucket carry their provider so a repository
 * with the same name on two providers never shares a cache row.
 */
export function repositoryCacheName(ref: RepositoryRef): string {
  return ref.provider === "github" ? ref.fullName : repositoryRefKey(ref);
}

export function repositoryRefFromCacheName(name: string): RepositoryRef {
  return parseRepositoryRefKey(name) ?? { provider: "github", fullName: name };
}

/** Drops repeats, keeping the first occurrence of each repository. */
export function dedupeRepositoryRefs(refs: readonly RepositoryRef[]): RepositoryRef[] {
  const seen = new Set<string>();
  const result: RepositoryRef[] = [];
  for (const ref of refs) {
    const key = repositoryRefKey(ref);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(ref);
    }
  }
  return result;
}
