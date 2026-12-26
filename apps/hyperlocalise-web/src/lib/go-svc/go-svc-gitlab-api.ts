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
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type GitLabForwardInput = {
  baseUrl: string;
  path: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  query?: string;
  bodyJson?: string;
  accept?: string;
  accessToken: string;
  signal?: AbortSignal;
};

export type GitLabForwardOutput = {
  status: number;
  body: Buffer;
  contentType: string | null;
};

export type GitLabArchiveInput = {
  baseUrl: string;
  repositoryFullName: string;
  revision: string;
  depth?: number;
  accessToken: string;
  signal?: AbortSignal;
};

export type GitLabArchiveOutput = {
  revision: string;
  archive: Buffer;
  fileCount: number;
  /** Clone depth go-svc used: 1 when recent history did not fit its `.git` limit. */
  depth: number;
};

type ForwardResponseBody = {
  status: number;
  bodyBase64: string;
  contentType?: string;
};

type ArchiveResponseBody = {
  revision: string;
  archiveBase64: string;
  fileCount: number;
  depth?: number;
};

export type GitLabEgressInput = {
  signal?: AbortSignal;
};

export type GitLabEgressOutput = {
  allowlist: string[];
};

type GitLabOrgEgressResponse = {
  egress?: { allowlist?: unknown };
};

function decodeBase64(value: string): Buffer {
  return Buffer.from(value, "base64");
}

export class GoSvcGitlabApi {
  constructor(private readonly request: GoSvcRequest) {}

  async forward(input: GitLabForwardInput): Promise<GitLabForwardOutput> {
    const body = await this.request.json<ForwardResponseBody>("/internal/gitlab/forward", {
      method: "POST",
      body: {
        baseUrl: input.baseUrl,
        path: input.path,
        method: input.method,
        query: input.query ?? "",
        bodyJson: input.bodyJson ?? "",
        accept: input.accept ?? "application/json",
        accessToken: input.accessToken,
      },
      signal: input.signal,
    });
    return {
      status: body.status,
      body: body.bodyBase64 ? decodeBase64(body.bodyBase64) : Buffer.alloc(0),
      contentType: body.contentType ?? null,
    };
  }

  async archive(input: GitLabArchiveInput): Promise<GitLabArchiveOutput> {
    const requestedDepth = input.depth ?? 1;
    const body = await this.request.json<ArchiveResponseBody>("/internal/gitlab/archive", {
      method: "POST",
      body: {
        baseUrl: input.baseUrl,
        repositoryFullName: input.repositoryFullName,
        revision: input.revision,
        depth: requestedDepth,
        accessToken: input.accessToken,
      },
      signal: input.signal,
    });
    return {
      revision: body.revision,
      archive: decodeBase64(body.archiveBase64),
      fileCount: body.fileCount,
      depth: typeof body.depth === "number" ? body.depth : requestedDepth,
    };
  }

  async egressOrg(
    organizationSlug: string,
    input: GitLabEgressInput = {},
  ): Promise<GitLabEgressOutput> {
    const body = await this.request.json<GitLabOrgEgressResponse>(
      orgPath(organizationSlug, "gitlab", "egress"),
      { method: "GET", signal: input.signal },
    );
    const allowlist = Array.isArray(body.egress?.allowlist)
      ? body.egress.allowlist.filter((address): address is string => typeof address === "string")
      : [];
    return { allowlist };
  }
}
