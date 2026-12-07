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

import {
  toChatRepositoryFromBitbucket,
  toChatRepositoryFromGithub,
  toChatRepositoryFromGitlab,
  type ChatRepository,
} from "./chat-repository";

type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Every repository the workspace can use, across GitHub (enabled, unarchived), GitLab and
 * Bitbucket. A provider that fails to load is left out; all three failing is an error.
 */
export async function listConnectedRepositories(
  client: ApiClient,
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
  const bitbucketRequest = client.api.orgs[":organizationSlug"].bitbucket.repositories.$get({
    param: { organizationSlug },
  });
  const [githubResponse, gitlabResponse, bitbucketResponse] = await Promise.all([
    githubRequest,
    gitlabRequest,
    bitbucketRequest,
  ]);

  if (
    githubResponse.status !== 200 &&
    gitlabResponse.status !== 200 &&
    bitbucketResponse.status !== 200
  ) {
    throw await readApiResponseError(githubResponse, "Failed to load repositories");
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
  if (bitbucketResponse.status === 200) {
    const body = await bitbucketResponse.json();
    repositories.push(...body.repositories.map(toChatRepositoryFromBitbucket));
  }

  return repositories;
}
