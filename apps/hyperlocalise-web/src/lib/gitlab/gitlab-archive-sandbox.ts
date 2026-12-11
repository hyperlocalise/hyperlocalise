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
  for (let i = 0; i < files.length; i += SANDBOX_WRITE_BATCH_SIZE) {
    await input.sandbox.writeFiles(
      files.slice(i, i + SANDBOX_WRITE_BATCH_SIZE).map((file) => ({
        path: `${prefix}${file.path}`,
        content: file.content,
        mode: file.mode,
      })),
    );
  }
  return { depth: archive.depth, fileCount: files.length };
}
