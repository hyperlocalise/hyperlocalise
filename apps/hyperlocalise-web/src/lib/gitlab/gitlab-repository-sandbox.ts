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
import type { RepositoryAgentGitLabContext } from "@/lib/agent-contracts/gitlab-repository-task";
import { Sandbox } from "@vercel/sandbox";
import {
  createVercelSandboxWorkspace,
  disposeWorkspace,
} from "@/lib/agent-runtime/workspaces/vercel-sandbox-runtime";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";

import { resolveGitLabAccess } from "./access";
import { GITLAB_API_ORIGIN } from "./constants";
import { extractTarGzFiles, fetchGitLabArchiveViaGoSvc } from "./gitlab-egress";

const logger = createLogger("gitlab-repository-sandbox");
const SANDBOX_WRITE_BATCH_SIZE = 100;

function gitlabRepositorySandboxRevisionKind(
  context: RepositoryAgentGitLabContext,
): "commit" | "branch" | "head" {
  if (context.commitSha) {
    return "commit";
  }
  if (context.branch) {
    return "branch";
  }
  return "head";
}

export async function createGitlabRepositorySandbox(input: {
  localOrganizationId: string;
  workosUserId?: string | null;
  gitlabContext: RepositoryAgentGitLabContext;
  cloneDepth?: number;
  timeoutMs?: number;
}): Promise<string> {
  const log = logger.child({
    projectId: input.gitlabContext.projectId,
    revisionKind: gitlabRepositorySandboxRevisionKind(input.gitlabContext),
  });
  log.info("resolving gitlab access for repository sandbox");

  const access = await resolveGitLabAccess(input);
  if (isErr(access)) {
    log.error({ err: access.error.code }, "gitlab access unavailable for sandbox clone");
    throw new Error(access.error.code);
  }

  const revision = input.gitlabContext.commitSha ?? input.gitlabContext.branch ?? "HEAD";

  return createGitlabSandboxFromGoSvcArchive({
    log,
    baseUrl: access.value.baseUrl ?? GITLAB_API_ORIGIN,
    accessToken: access.value.accessToken,
    repositoryFullName: input.gitlabContext.repositoryFullName,
    revision,
    depth: input.cloneDepth ?? 1,
    timeoutMs: input.timeoutMs,
  });
}

/** Deletes the sandbox and its snapshots once the job is done with it. */
export async function disposeGitlabRepositorySandbox(sandboxId: string): Promise<void> {
  await disposeWorkspace(sandboxId);
}

/**
 * The only clone path: go-svc clones from its VPC NAT addresses and returns a
 * working-tree archive, so the Sandbox never touches GitLab directly. The
 * Sandbox is created empty (Vercel's managed `source: {type:"git"}` would
 * bypass go-svc and must not be used) and populated from the archive. The
 * archive includes the shallow `.git` directory, so git history tools keep working.
 */
async function createGitlabSandboxFromGoSvcArchive(input: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  log: any;
  baseUrl: string;
  accessToken: string;
  repositoryFullName: string;
  revision: string;
  depth: number;
  timeoutMs?: number;
}): Promise<string> {
  const { log } = input;
  log.info("creating empty sandbox for go-svc gitlab archive");
  const workspace = await createVercelSandboxWorkspace({ timeoutMs: input.timeoutMs });
  try {
    const archive = await fetchGitLabArchiveViaGoSvc({
      baseUrl: input.baseUrl,
      repositoryFullName: input.repositoryFullName,
      revision: input.revision,
      depth: input.depth,
      accessToken: input.accessToken,
    });
    if (input.depth > 1 && archive.depth === 1) {
      log.warn(
        { requestedDepth: input.depth, depth: archive.depth },
        "gitlab history too large; sandbox has only the latest commit",
      );
    }
    const files = extractTarGzFiles(archive.archive);
    const sandbox = await Sandbox.get({ name: workspace.id });
    for (let i = 0; i < files.length; i += SANDBOX_WRITE_BATCH_SIZE) {
      const batch = files.slice(i, i + SANDBOX_WRITE_BATCH_SIZE).map((file) => ({
        path: file.path,
        content: file.content,
        mode: file.mode,
      }));
      await sandbox.writeFiles(batch);
    }
    log.info({ sandboxId: workspace.id }, "vercel gitlab sandbox populated from go-svc archive");
    return workspace.id;
  } catch (error) {
    await disposeWorkspace(workspace.id).catch(() => undefined);
    log.error(
      { err: serializeErrorForLog(error) },
      "vercel gitlab sandbox archive creation failed",
    );
    throw error;
  }
}
