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
import type { Sandbox } from "@vercel/sandbox";

import { extractTarGzFiles, fetchGitLabArchiveViaGoSvc } from "./gitlab-egress";

const SANDBOX_WRITE_BATCH_SIZE = 100;
const GIT_DIR_PREFIX = ".git/";
const GIT_HEAD_PATH = ".git/HEAD";

/**
 * Write order: the work tree, then `.git`, then `.git/HEAD` alone. Git only treats the folder as a
 * repository once `HEAD` exists, so a write cut off partway never looks like a finished clone.
 */
function writeOrder(path: string): number {
  if (path === GIT_HEAD_PATH) {
    return 2;
  }
  return path.startsWith(GIT_DIR_PREFIX) ? 1 : 0;
}

export type GitLabArchiveSandboxInput = {
  sandbox: Pick<Sandbox, "writeFiles">;
  baseUrl: string;
  accessToken: string;
  repositoryFullName: string;
  revision: string;
  depth: number;
  /** Folder, relative to the sandbox's working directory, to write the checkout into. */
  pathPrefix?: string;
};

/**
 * Fetches a GitLab checkout as an archive through go-svc and writes it into a sandbox. go-svc
 * clones from the VPC's fixed NAT addresses (`GET /outbound-ip`), so GitLab servers that
 * allow-list those addresses accept it; the sandbox itself never contacts GitLab. Every GitLab
 * checkout in a sandbox must go through here rather than `git clone` inside the sandbox.
 *
 * Writes `.git/HEAD` last, in a write of its own, so a failed write leaves no usable repository.
 *
 * Returns the clone depth go-svc used, which is 1 when recent history was too large.
 */
export async function writeGitLabArchiveToSandbox(
  input: GitLabArchiveSandboxInput,
): Promise<{ depth: number; fileCount: number }> {
  const archive = await fetchGitLabArchiveViaGoSvc({
    baseUrl: input.baseUrl,
    repositoryFullName: input.repositoryFullName,
    revision: input.revision,
    depth: input.depth,
    accessToken: input.accessToken,
  });
  const files = extractTarGzFiles(archive.archive);
  const prefix = input.pathPrefix ? `${input.pathPrefix.replace(/\/+$/, "")}/` : "";
  const ordered = [...files].sort((a, b) => writeOrder(a.path) - writeOrder(b.path));
  const head = ordered.at(-1)?.path === GIT_HEAD_PATH ? ordered.pop() : undefined;
  const toSandboxFile = (file: (typeof files)[number]) => ({
    path: `${prefix}${file.path}`,
    content: file.content,
    mode: file.mode,
  });
  for (let i = 0; i < ordered.length; i += SANDBOX_WRITE_BATCH_SIZE) {
    await input.sandbox.writeFiles(
      ordered.slice(i, i + SANDBOX_WRITE_BATCH_SIZE).map(toSandboxFile),
    );
  }
  if (head) {
    await input.sandbox.writeFiles([toSandboxFile(head)]);
  }
  return { depth: archive.depth, fileCount: files.length };
}
