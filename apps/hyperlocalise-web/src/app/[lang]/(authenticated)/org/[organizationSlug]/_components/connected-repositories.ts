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
import type { createApiClient } from "@/lib/api-client";
import { readApiResponseError } from "@/lib/api-error";
import type { GoSvcDevToolsApi } from "@/lib/go-svc/go-svc-dev-tools-api";

import {
  chatRepositorySelectionKey,
  type ChatRepository,
} from "@/packages/inbox/following-conversations/chat-repository";

import type { GithubRepository } from "./github-repository";

type ApiClient = ReturnType<typeof createApiClient>;

export type BitbucketRepositoryReads = Pick<GoSvcDevToolsApi, "listBitbucketRepositories">;

/**
 * Every repository the workspace can use, across GitHub (enabled, unarchived), GitLab and
 * Bitbucket. A provider that fails to load is left out; all three failing is an error.
 */
export async function listConnectedRepositories(
  client: ApiClient,
  bitbucket: BitbucketRepositoryReads,
  organizationSlug: string,
): Promise<ChatRepository[]> {
  const githubRequest = client.api.orgs[":organizationSlug"]["github-installation"][
    "repositories"
  ].$get({
    param: { organizationSlug },
    query: {},
  });
  const gitlabRequest = client.api.orgs[":organizationSlug"].gitlab.projects.$get({
    param: { organizationSlug },
  });
  const bitbucketRequest = bitbucket.listBitbucketRepositories(organizationSlug).catch(() => null);
  const [githubResponse, gitlabResponse, bitbucketRepositories] = await Promise.all([
    githubRequest,
    gitlabRequest,
    bitbucketRequest,
  ]);

  if (githubResponse.status !== 200 && gitlabResponse.status !== 200 && !bitbucketRepositories) {
    throw await readApiResponseError(githubResponse, "Couldn't load repositories");
  }

  const repositories: ChatRepository[] = [];
  if (githubResponse.status === 200) {
    const body = await githubResponse.json();
    repositories.push(
      ...body.repositories
        .filter((repository) => repository.enabled && !repository.archived)
        .map(toChatRepositoryFromGithub),
    );
  }
  if (gitlabResponse.status === 200) {
    const body = await gitlabResponse.json();
    repositories.push(
      ...body.projects.filter((project) => !project.archived).map(toChatRepositoryFromGitlab),
    );
  }
  if (bitbucketRepositories) {
    repositories.push(...bitbucketRepositories.repositories.map(toChatRepositoryFromBitbucket));
  }

  return repositories;
}

function toChatRepositoryFromGithub(repository: GithubRepository): ChatRepository {
  return {
    archived: repository.archived,
    defaultBranch: repository.defaultBranch,
    enabled: repository.enabled,
    fullName: repository.fullName,
    name: repository.name,
    provider: "github",
    selectionKey: chatRepositorySelectionKey("github", repository.fullName),
  };
}

function toChatRepositoryFromGitlab(project: {
  archived: boolean;
  defaultBranch: string | null;
  name: string;
  pathWithNamespace: string;
}): ChatRepository {
  return {
    archived: project.archived,
    defaultBranch: project.defaultBranch,
    enabled: !project.archived,
    fullName: project.pathWithNamespace,
    name: project.name,
    provider: "gitlab",
    selectionKey: chatRepositorySelectionKey("gitlab", project.pathWithNamespace),
  };
}

/** A repository the workspace's Bitbucket connection can read; `fullName` is `workspace/repo-slug`. */
function toChatRepositoryFromBitbucket(repository: {
  fullName: string;
  mainBranch: string | null;
}): ChatRepository {
  return {
    archived: false,
    defaultBranch: repository.mainBranch,
    enabled: true,
    fullName: repository.fullName,
    name: repository.fullName.split("/").pop() || repository.fullName,
    provider: "bitbucket",
    selectionKey: chatRepositorySelectionKey("bitbucket", repository.fullName),
  };
}
