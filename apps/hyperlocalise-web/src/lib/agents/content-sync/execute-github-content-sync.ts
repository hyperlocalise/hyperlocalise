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
import { and, eq } from "drizzle-orm";

import { getInstallationOctokit } from "@/lib/agents/github/app";
import {
  createGitHubContentSyncReader,
  createGitHubContentSyncWriter,
} from "@/lib/agents/github/github-content-sync-repository";
import { canPushToGitHubRepository } from "@/lib/agents/repository-write-gate";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { serializeErrorForLog } from "@/lib/serialize-error-for-log";

import { GITHUB_CONTENT_SYNC_UPLOAD_SURFACE } from "./content-sync-types";
import {
  executeRepositoryContentSync,
  type RepositoryContentSyncInput,
  type RepositoryContentSyncSummary,
  type ResolvedContentSyncRepository,
} from "./execute-gitlab-content-sync";

const logger = createLogger("content-sync-github");

export type ContentSyncSummary = {
  pulled: { uploaded: number; skipped: number; failed: number };
  pushed: { written: number; pullRequestUrl?: string };
};

export type ContentSyncError = {
  code: string;
  message: string;
};

/**
 * GitHub content sync: the same pull and pull-request delivery as GitLab's and Bitbucket's, over
 * GitHub's REST API with the Hyperlocalise app's installation. `connectionId` holds the
 * installation repository's id. The branch is the sync's own or the repository's default one,
 * and the path template says which files are the source language's and where each language's
 * files go. Without push access the sync pulls only.
 */
export async function executeGithubContentSync(
  input: RepositoryContentSyncInput,
): Promise<Result<RepositoryContentSyncSummary, ContentSyncError>> {
  return executeRepositoryContentSync({
    ...input,
    providerName: "GitHub",
    uploadSurface: GITHUB_CONTENT_SYNC_UPLOAD_SURFACE,
    resolveRepository: () => resolveGitHubRepository(input),
  });
}

export async function resolveGitHubRepository(
  input: Pick<RepositoryContentSyncInput, "organizationId" | "syncConfig">,
): Promise<Result<ResolvedContentSyncRepository, ContentSyncError>> {
  const [repository] = await db
    .select()
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
        eq(schema.githubInstallationRepositories.id, input.syncConfig.connectionId),
      ),
    )
    .limit(1);
  if (!repository) {
    return err({
      code: "content_sync_connection_required",
      message: "Connect this provider in Integrations before enabling content sync.",
    });
  }
  if (!repository.enabled || repository.archived) {
    return err({
      code: "content_sync_connection_required",
      message: "Enable this repository in Integrations before syncing.",
    });
  }
  const [owner, repo] = repository.fullName.split("/");
  if (!owner || !repo) {
    return err({
      code: "content_sync_connection_required",
      message: "The GitHub repository name is invalid.",
    });
  }
  let octokit: Awaited<ReturnType<typeof getInstallationOctokit>>;
  try {
    octokit = await getInstallationOctokit(repository.githubInstallationId);
  } catch (error) {
    logger.warn({ err: serializeErrorForLog(error) }, "github content sync could not sign in");
    return err({
      code: "content_sync_connection_required",
      message:
        "GitHub refused the Hyperlocalise app. Check that it is still installed on this repository in Integrations.",
    });
  }
  const target = { octokit, owner, repo };
  const installationId = Number.parseInt(repository.githubInstallationId, 10);
  const writeGate = Number.isFinite(installationId)
    ? await canPushToGitHubRepository({ installationId, repositoryFullName: repository.fullName })
    : { canPush: false };
  return ok({
    reader: createGitHubContentSyncReader(target),
    // Without push access translations are never sent; the pull still lands.
    ...(writeGate.canPush ? { writer: createGitHubContentSyncWriter(target) } : {}),
  });
}
