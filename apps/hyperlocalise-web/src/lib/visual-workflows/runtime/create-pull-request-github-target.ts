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
import { and, eq, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import type { PullRequestProviderError } from "./create-pull-request-action";

export type GitHubPullRequestTarget = {
  installationId: string;
  owner: string;
  repo: string;
};

/**
 * Works out which GitHub App installation and repository a create pull request step may use.
 * The installation is always the running workspace's own; the step's connection ID is only
 * accepted when it names that installation (its GitHub ID or row ID) or the repository's row in
 * it, so a step cannot act on another workspace's installation. The repository must be one the
 * installation shares with this workspace.
 */
export async function resolveGitHubPullRequestTarget(input: {
  organizationId: string;
  connectionId: string;
  repositoryFullName: string;
}): Promise<Result<GitHubPullRequestTarget, PullRequestProviderError>> {
  const organizationId = input.organizationId.trim();
  const repositoryFullName = input.repositoryFullName.trim();
  const connectionId = input.connectionId.trim();
  const [owner, repo, ...extra] = repositoryFullName.split("/");
  if (!owner || !repo || extra.length > 0) {
    return err({ kind: "invalid", code: "github_repository_invalid" });
  }
  if (!organizationId) {
    return err({ kind: "permission", code: "github_installation_not_connected" });
  }

  const [installation] = await db
    .select({
      id: schema.githubInstallations.id,
      githubInstallationId: schema.githubInstallations.githubInstallationId,
    })
    .from(schema.githubInstallations)
    .where(eq(schema.githubInstallations.organizationId, organizationId))
    .limit(1);
  if (!installation) {
    return err({ kind: "permission", code: "github_installation_not_connected" });
  }

  const [repository] = await db
    .select({
      id: schema.githubInstallationRepositories.id,
      fullName: schema.githubInstallationRepositories.fullName,
    })
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(schema.githubInstallationRepositories.organizationId, organizationId),
        eq(
          schema.githubInstallationRepositories.githubInstallationId,
          installation.githubInstallationId,
        ),
        // GitHub owner and repository names are case-insensitive.
        sql`lower(${schema.githubInstallationRepositories.fullName}) = ${repositoryFullName.toLowerCase()}`,
      ),
    )
    .limit(1);

  const connectionMatches =
    connectionId === installation.githubInstallationId ||
    connectionId === installation.id ||
    (repository !== undefined && connectionId === repository.id);
  if (!connectionMatches) {
    return err({ kind: "permission", code: "github_connection_not_in_workspace" });
  }
  if (!repository) {
    return err({ kind: "permission", code: "github_repository_not_in_workspace" });
  }

  const [storedOwner, storedRepo] = repository.fullName.split("/");
  if (!storedOwner || !storedRepo) {
    return err({ kind: "invalid", code: "github_repository_invalid" });
  }
  return ok({
    installationId: installation.githubInstallationId,
    owner: storedOwner,
    repo: storedRepo,
  });
}
