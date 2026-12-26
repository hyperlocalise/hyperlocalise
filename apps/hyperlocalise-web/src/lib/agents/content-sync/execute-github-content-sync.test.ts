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
  repositoryRows: vi.fn(),
  getInstallationOctokit: vi.fn(),
  canPushToGitHubRepository: vi.fn(),
  executeRepositoryContentSync: vi.fn(),
  createReader: vi.fn(),
  createWriter: vi.fn(),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: () => Promise.resolve(mocks.repositoryRows()) }) }),
    }),
  },
  schema: {
    githubInstallationRepositories: { organizationId: "organizationId", id: "id" },
  },
}));
vi.mock("@/lib/agents/github/app", () => ({
  getInstallationOctokit: (...args: unknown[]) => mocks.getInstallationOctokit(...args),
}));
vi.mock("@/lib/agents/repository-write-gate", () => ({
  canPushToGitHubRepository: (...args: unknown[]) => mocks.canPushToGitHubRepository(...args),
}));
vi.mock("@/lib/agents/github/github-content-sync-repository", () => ({
  createGitHubContentSyncReader: (...args: unknown[]) => mocks.createReader(...args),
  createGitHubContentSyncWriter: (...args: unknown[]) => mocks.createWriter(...args),
}));
vi.mock("./execute-gitlab-content-sync", () => ({
  executeRepositoryContentSync: (...args: unknown[]) => mocks.executeRepositoryContentSync(...args),
}));
vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return { createLogger: () => createTestLogger() };
});

import { isErr, isOk, ok } from "@/lib/primitives/result/results";

import type { ContentSyncConfig } from "./content-sync-types";
import { executeGithubContentSync, resolveGitHubRepository } from "./execute-github-content-sync";

const syncConfig: ContentSyncConfig = {
  provider: "github",
  connectionId: "repo-row-1",
  resourceKey: "acme/web",
  providerFolder: "locales",
  projectFolder: "github/acme/web",
  pathTemplate: "{{locale}}.json",
};

const repositoryRow = {
  id: "repo-row-1",
  githubInstallationId: "123",
  fullName: "acme/web",
  enabled: true,
  archived: false,
};

describe("executeGithubContentSync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.repositoryRows.mockReturnValue([repositoryRow]);
    mocks.getInstallationOctokit.mockResolvedValue({ octokit: true });
    mocks.canPushToGitHubRepository.mockResolvedValue({ canPush: true });
    mocks.createReader.mockReturnValue({ reader: true });
    mocks.createWriter.mockReturnValue({ writer: true });
  });

  it("runs through the shared repository pipeline under GitHub's own upload surface", async () => {
    mocks.executeRepositoryContentSync.mockResolvedValue(ok({ pulled: {}, pushed: {} }));

    await executeGithubContentSync({
      organizationId: "org-1",
      projectId: "project-1",
      automationId: "automation-1",
      runId: "run-1",
      syncConfig,
    });

    expect(mocks.executeRepositoryContentSync).toHaveBeenCalledWith(
      expect.objectContaining({
        providerName: "GitHub",
        uploadSurface: "content_sync",
        syncConfig,
        automationId: "automation-1",
      }),
    );
  });

  it("reads and writes the repository with the app's installation", async () => {
    const resolved = await resolveGitHubRepository({ organizationId: "org-1", syncConfig });

    expect(isOk(resolved) && resolved.value).toEqual({
      reader: { reader: true },
      writer: { writer: true },
    });
    expect(mocks.getInstallationOctokit).toHaveBeenCalledWith("123");
    expect(mocks.createReader).toHaveBeenCalledWith({
      octokit: { octokit: true },
      owner: "acme",
      repo: "web",
    });
    expect(mocks.canPushToGitHubRepository).toHaveBeenCalledWith({
      installationId: 123,
      repositoryFullName: "acme/web",
    });
  });

  it("pulls only when the app can't push to the repository", async () => {
    mocks.canPushToGitHubRepository.mockResolvedValue({ canPush: false });

    const resolved = await resolveGitHubRepository({ organizationId: "org-1", syncConfig });

    expect(isOk(resolved) && resolved.value).toEqual({ reader: { reader: true } });
    expect(mocks.createWriter).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", []],
    ["disabled", [{ ...repositoryRow, enabled: false }]],
    ["archived", [{ ...repositoryRow, archived: true }]],
    ["badly named", [{ ...repositoryRow, fullName: "acme" }]],
  ])("asks for the connection when the repository is %s", async (_label, rows) => {
    mocks.repositoryRows.mockReturnValue(rows);

    const resolved = await resolveGitHubRepository({ organizationId: "org-1", syncConfig });

    expect(isErr(resolved) && resolved.error.code).toBe("content_sync_connection_required");
    expect(mocks.getInstallationOctokit).not.toHaveBeenCalled();
  });

  it("asks for the connection when GitHub refuses the installation", async () => {
    mocks.getInstallationOctokit.mockRejectedValue(new Error("installation suspended"));

    const resolved = await resolveGitHubRepository({ organizationId: "org-1", syncConfig });

    expect(isErr(resolved) && resolved.error.code).toBe("content_sync_connection_required");
  });
});
