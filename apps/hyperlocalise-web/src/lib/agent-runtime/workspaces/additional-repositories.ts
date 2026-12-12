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
import { Sandbox } from "@vercel/sandbox";

import { resolveWebProjectRepositoryGitHubContext } from "@/lib/agents/repository-context";
import { buildBitbucketCloneUrl, isBitbucketRepositoryFullName } from "@/lib/bitbucket/client";
import { BITBUCKET_GIT_TOKEN_USERNAME } from "@/lib/bitbucket/constants";
import { loadBitbucketAccess } from "@/lib/bitbucket/pipes";
import { resolveGitLabAccess } from "@/lib/gitlab/access";
import { GITLAB_API_ORIGIN } from "@/lib/gitlab/constants";
import { writeGitLabArchiveToSandbox } from "@/lib/gitlab/gitlab-archive-sandbox";
import { resolveGitLabPipesWorkosUserId } from "@/lib/gitlab/pipes";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { repositoryRefKey, type RepositoryRef } from "@/lib/repositories/repository-ref";

const logger = createLogger("additional-repositories");

/** Folder, inside the main checkout, that holds the other repositories of a conversation. */
export const ADDITIONAL_REPOSITORIES_DIR = ".hyperlocalise-repos";

/** Most repositories one conversation works with, the main one included. */
export const MAX_CONVERSATION_REPOSITORIES = 5;

const CLONE_TIMEOUT_MS = 3 * 60 * 1000;

/** Exit code of `PREPARE_CLONE_SCRIPT` when the folder already holds a finished clone. */
const ALREADY_CLONED_EXIT_CODE = 10;

/**
 * Run before a clone into `$1`. A folder holding a clone with a commit checked out is kept (exit
 * 10): a retried turn, or one after a crash, reuses the sandbox without knowing it cloned there.
 * Anything else in the folder, such as a clone cut off halfway, is removed so the clone can run.
 * `--git-dir` stops git from walking up to the main checkout's repository when `$1/.git` is
 * incomplete, which would make a cut-off clone look finished.
 */
const PREPARE_CLONE_SCRIPT = `if [ -f "$1/.git/HEAD" ] && git --git-dir="$1/.git" rev-parse --verify --quiet "HEAD^{commit}" >/dev/null 2>&1; then exit ${ALREADY_CLONED_EXIT_CODE}; fi; rm -rf -- "$1"`;

/**
 * How a repository reaches the sandbox. GitLab never uses `git`: its checkout comes through
 * go-svc so the traffic leaves from the fixed VPC addresses GitLab servers allow-list.
 */
type CloneSource =
  | { kind: "git"; url: string; username: string; password: string }
  | { kind: "gitlab-archive"; baseUrl: string; accessToken: string };

export type AdditionalRepositoryCloneResult = {
  repository: RepositoryRef;
  path: string;
  status: "cloned" | "failed";
};

const SAFE_FULL_NAME = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)+$/;

/** Path, relative to the main checkout, a repository is cloned to; null for names that are not safe paths. */
export function additionalRepositoryPath(repository: RepositoryRef): string | null {
  if (
    !SAFE_FULL_NAME.test(repository.fullName) ||
    repository.fullName.split("/").some((part) => part === "." || part === "..")
  ) {
    return null;
  }
  return `${ADDITIONAL_REPOSITORIES_DIR}/${repository.provider}/${repository.fullName}`;
}

async function resolveCloneSource(
  repository: RepositoryRef,
  input: { organizationId: string; workosUserId: string | null; localUserId?: string | null },
): Promise<CloneSource | null> {
  switch (repository.provider) {
    case "github": {
      const resolution = await resolveWebProjectRepositoryGitHubContext({
        organizationId: input.organizationId,
        repositoryFullName: repository.fullName,
      });
      if (resolution.status !== "resolved" || !resolution.context.resolved) {
        return null;
      }
      const { getInstallationOctokit } = await import("@/lib/agents/github/app");
      const octokit = await getInstallationOctokit(resolution.context.installationId);
      const { token } = (await octokit.auth({ type: "installation" })) as { token: string };
      return {
        kind: "git",
        url: `https://github.com/${resolution.context.repositoryFullName}.git`,
        username: "x-access-token",
        password: token,
      };
    }
    case "gitlab": {
      // Channels such as web chat pass only the local user id; per-user (Pipes) GitLab
      // connections are keyed by WorkOS user, so map it the same way the main sandbox does.
      const workosUserId = await resolveGitLabPipesWorkosUserId({
        workosUserId: input.workosUserId,
        localUserId: input.localUserId,
      });
      const access = await resolveGitLabAccess({
        localOrganizationId: input.organizationId,
        workosUserId,
      });
      if (isErr(access)) {
        return null;
      }
      return {
        kind: "gitlab-archive",
        baseUrl: access.value.baseUrl ?? GITLAB_API_ORIGIN,
        accessToken: access.value.accessToken,
      };
    }
    case "bitbucket": {
      if (!isBitbucketRepositoryFullName(repository.fullName)) {
        return null;
      }
      const access = await loadBitbucketAccess({ localOrganizationId: input.organizationId });
      if (isErr(access)) {
        return null;
      }
      return {
        kind: "git",
        url: buildBitbucketCloneUrl(repository.fullName),
        username: BITBUCKET_GIT_TOKEN_USERNAME,
        password: access.value.accessToken,
      };
    }
  }
}

/**
 * Shallow-clones each repository into `.hyperlocalise-repos/<provider>/<fullName>` inside the
 * sandbox's main checkout, and hides that folder from the main repository's git status. The
 * credential goes to git through environment config for the one clone command only: it is not
 * in the command line, the clone's remote URL or any config file.
 */
export async function cloneAdditionalRepositories(input: {
  sandboxId: string;
  organizationId: string;
  workosUserId: string | null;
  localUserId?: string | null;
  repositories: RepositoryRef[];
}): Promise<AdditionalRepositoryCloneResult[]> {
  if (input.repositories.length === 0) {
    return [];
  }
  const log = logger.child({ sandboxId: input.sandboxId });
  const sandbox = await Sandbox.get({ name: input.sandboxId });
  const results: AdditionalRepositoryCloneResult[] = [];

  for (const repository of input.repositories) {
    const path = additionalRepositoryPath(repository);
    if (!path) {
      results.push({ repository, path: "", status: "failed" });
      continue;
    }
    try {
      const prepare = await sandbox.runCommand({
        cmd: "bash",
        args: ["-c", PREPARE_CLONE_SCRIPT, "prepare-clone", path],
      });
      if (prepare.exitCode === ALREADY_CLONED_EXIT_CODE) {
        results.push({ repository, path, status: "cloned" });
        continue;
      }
      if (prepare.exitCode !== 0) {
        log.warn(
          { provider: repository.provider, exitCode: prepare.exitCode },
          "additional repository folder could not be prepared",
        );
        results.push({ repository, path, status: "failed" });
        continue;
      }
      const source = await resolveCloneSource(repository, input);
      if (!source) {
        log.warn({ provider: repository.provider }, "additional repository access unavailable");
        results.push({ repository, path, status: "failed" });
        continue;
      }
      if (source.kind === "gitlab-archive") {
        // Default branch, latest commit, the same as the `git clone --depth=1` below.
        await writeGitLabArchiveToSandbox({
          sandbox,
          baseUrl: source.baseUrl,
          accessToken: source.accessToken,
          repositoryFullName: repository.fullName,
          revision: "HEAD",
          depth: 1,
          pathPrefix: path,
        });
        results.push({ repository, path, status: "cloned" });
        continue;
      }
      const authorization = Buffer.from(`${source.username}:${source.password}`).toString("base64");
      const clone = await sandbox.runCommand({
        cmd: "git",
        args: ["clone", "--depth=1", "--single-branch", "--quiet", source.url, path],
        env: {
          GIT_TERMINAL_PROMPT: "0",
          GIT_CONFIG_COUNT: "1",
          GIT_CONFIG_KEY_0: "http.extraHeader",
          GIT_CONFIG_VALUE_0: `Authorization: Basic ${authorization}`,
        },
        signal: AbortSignal.timeout(CLONE_TIMEOUT_MS),
      });
      if (clone.exitCode !== 0) {
        log.warn(
          { provider: repository.provider, exitCode: clone.exitCode },
          "additional repository clone failed",
        );
        results.push({ repository, path, status: "failed" });
        continue;
      }
      results.push({ repository, path, status: "cloned" });
    } catch (error) {
      log.warn(
        { provider: repository.provider, err: serializeErrorForLog(error) },
        "additional repository clone failed",
      );
      results.push({ repository, path, status: "failed" });
    }
  }

  if (results.some((result) => result.status === "cloned")) {
    await sandbox
      .runCommand({
        cmd: "bash",
        args: [
          "-lc",
          `[ -d .git ] && { grep -qxF '/${ADDITIONAL_REPOSITORIES_DIR}/' .git/info/exclude 2>/dev/null || echo '/${ADDITIONAL_REPOSITORIES_DIR}/' >> .git/info/exclude; } || true`,
        ],
      })
      .catch(() => undefined);
  }
  return results;
}

/** Tells the agent where each other repository of the conversation is. */
export function buildAdditionalRepositoriesInstructions(
  cloned: { repository: RepositoryRef; path: string }[],
  failed: RepositoryRef[],
): string | null {
  if (cloned.length === 0 && failed.length === 0) {
    return null;
  }
  return [
    cloned.length > 0
      ? "The user selected more repositories for this conversation. Each is checked out inside the workspace:"
      : null,
    ...cloned.map((entry) => `- ${repositoryRefKey(entry.repository)} at ./${entry.path}`),
    cloned.length > 0
      ? `Search every selected repository when looking for strings, for example grep -rn "<text>" . (the main checkout and ./${ADDITIONAL_REPOSITORIES_DIR}). Say which repository each finding comes from.`
      : null,
    failed.length > 0
      ? `These selected repositories could not be opened, so do not claim anything about their contents: ${failed.map(repositoryRefKey).join(", ")}.`
      : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}
