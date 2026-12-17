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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  where: vi.fn(),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: (...args: unknown[]) => {
          mocks.where(...args);
          return { limit: mocks.limit };
        },
      })),
    })),
  },
  schema: {
    githubInstallations: {
      id: "id",
      organizationId: "organizationId",
      githubInstallationId: "githubInstallationId",
    },
    githubInstallationRepositories: {
      id: "id",
      organizationId: "organizationId",
      githubInstallationId: "githubInstallationId",
      fullName: "fullName",
    },
  },
}));

import { isErr, isOk } from "@/lib/primitives/result/results";

import { resolveGitHubPullRequestTarget } from "./create-pull-request-github-target";

const installation = { id: "inst-row-1", githubInstallationId: "111" };
const repository = { id: "repo-row-1", fullName: "Acme/Web" };

function rows(installationRows: unknown[], repositoryRows: unknown[]) {
  mocks.limit.mockResolvedValueOnce(installationRows).mockResolvedValueOnce(repositoryRows);
}

const input = {
  organizationId: "org-1",
  connectionId: "111",
  repositoryFullName: "acme/web",
};

describe("resolveGitHubPullRequestTarget", () => {
  beforeEach(() => {
    mocks.limit.mockReset();
    mocks.where.mockReset();
  });

  it("uses the workspace's own installation and the stored repository name", async () => {
    rows([installation], [repository]);
    const result = await resolveGitHubPullRequestTarget(input);
    expect(isOk(result) && result.value).toEqual({
      installationId: "111",
      owner: "Acme",
      repo: "Web",
    });
  });

  it.each(["inst-row-1", "repo-row-1"])("accepts the workspace's row ID %s", async (id) => {
    rows([installation], [repository]);
    const result = await resolveGitHubPullRequestTarget({ ...input, connectionId: id });
    expect(isOk(result)).toBe(true);
  });

  it("rejects another workspace's installation ID", async () => {
    rows([installation], [repository]);
    const result = await resolveGitHubPullRequestTarget({ ...input, connectionId: "999" });
    expect(isErr(result) && result.error).toEqual({
      kind: "permission",
      code: "github_connection_not_in_workspace",
    });
  });

  it("rejects a workspace without a GitHub installation", async () => {
    rows([], []);
    const result = await resolveGitHubPullRequestTarget(input);
    expect(isErr(result) && result.error).toEqual({
      kind: "permission",
      code: "github_installation_not_connected",
    });
  });

  it("rejects a repository the installation does not share with the workspace", async () => {
    rows([installation], []);
    const result = await resolveGitHubPullRequestTarget({
      ...input,
      repositoryFullName: "other/repo",
    });
    expect(isErr(result) && result.error).toEqual({
      kind: "permission",
      code: "github_repository_not_in_workspace",
    });
  });

  it("rejects a malformed repository name without reading the database", async () => {
    const result = await resolveGitHubPullRequestTarget({
      ...input,
      repositoryFullName: "acme/web/extra",
    });
    expect(isErr(result) && result.error).toEqual({
      kind: "invalid",
      code: "github_repository_invalid",
    });
    expect(mocks.limit).not.toHaveBeenCalled();
  });
});
