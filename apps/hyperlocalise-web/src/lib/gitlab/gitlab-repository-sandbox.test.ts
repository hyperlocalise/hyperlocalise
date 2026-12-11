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

const {
  createVercelSandboxWorkspaceMock,
  disposeWorkspaceMock,
  loadGitLabPipesAccessTokenMock,
  loadGitLabConnectionCredentialsMock,
  fetchGitLabArchiveViaGoSvcMock,
  extractTarGzFilesMock,
  sandboxGetMock,
  sandboxWriteFilesMock,
} = vi.hoisted(() => ({
  createVercelSandboxWorkspaceMock: vi.fn(),
  disposeWorkspaceMock: vi.fn(),
  loadGitLabPipesAccessTokenMock: vi.fn(),
  loadGitLabConnectionCredentialsMock: vi.fn(),
  fetchGitLabArchiveViaGoSvcMock: vi.fn(),
  extractTarGzFilesMock: vi.fn(),
  sandboxGetMock: vi.fn(),
  sandboxWriteFilesMock: vi.fn(),
}));

vi.mock("./connections", () => ({
  loadGitLabConnectionCredentials: loadGitLabConnectionCredentialsMock,
  getGitLabConnection: vi.fn(),
}));

vi.mock("@/lib/agent-runtime/workspaces/vercel-sandbox-runtime", () => ({
  createVercelSandboxWorkspace: createVercelSandboxWorkspaceMock,
  disposeWorkspace: disposeWorkspaceMock,
}));

vi.mock("./pipes", () => ({
  loadGitLabPipesAccessToken: loadGitLabPipesAccessTokenMock,
}));

vi.mock("./gitlab-egress", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./gitlab-egress")>();
  return {
    ...actual,
    fetchGitLabArchiveViaGoSvc: (...args: Parameters<typeof actual.fetchGitLabArchiveViaGoSvc>) =>
      fetchGitLabArchiveViaGoSvcMock(...args),
    extractTarGzFiles: (...args: Parameters<typeof actual.extractTarGzFiles>) =>
      extractTarGzFilesMock(...args),
  };
});

vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    get: (...args: unknown[]) => sandboxGetMock(...args),
  },
}));

import { err, ok } from "@/lib/primitives/result/results";

import { createGitlabRepositorySandbox } from "./gitlab-repository-sandbox";

describe("createGitlabRepositorySandbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(null));
    fetchGitLabArchiveViaGoSvcMock.mockResolvedValue({
      revision: "HEAD",
      archive: Buffer.from("fake-tar-gz"),
      fileCount: 1,
      depth: 1,
    });
    extractTarGzFilesMock.mockReturnValue([
      { path: "README.md", content: Buffer.from("# web"), mode: 0o644 },
      { path: "scripts/sync.sh", content: Buffer.from("#!/bin/sh"), mode: 0o755 },
    ]);
    sandboxGetMock.mockResolvedValue({ writeFiles: sandboxWriteFilesMock });
    createVercelSandboxWorkspaceMock.mockResolvedValue({ id: "sbx_gitlab" });
  });

  it("populates an empty sandbox from the go-svc archive, never a managed git source", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "https://git.acme.example/gitlab", accessToken: "server-token" }),
    );

    const sandboxId = await createGitlabRepositorySandbox({
      localOrganizationId: "org_1",
      workosUserId: null,
      gitlabContext: {
        resolved: true,
        provider: "gitlab",
        projectId: 11,
        repositoryFullName: "acme/web",
        httpUrlToRepo: "https://old-server.example/acme/web.git",
      },
    });

    expect(sandboxId).toBe("sbx_gitlab");
    expect(loadGitLabPipesAccessTokenMock).not.toHaveBeenCalled();
    // Empty sandbox: Vercel's managed git source would bypass go-svc egress.
    const workspaceInput = createVercelSandboxWorkspaceMock.mock.calls[0]?.[0] as
      | Record<string, unknown>
      | undefined;
    expect(workspaceInput).not.toHaveProperty("source");
    expect(fetchGitLabArchiveViaGoSvcMock).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: "https://git.acme.example/gitlab",
        repositoryFullName: "acme/web",
        revision: "HEAD",
        depth: 1,
        accessToken: "server-token",
      }),
    );
    expect(sandboxWriteFilesMock).toHaveBeenCalledWith([
      { path: "README.md", content: Buffer.from("# web"), mode: 0o644 },
      { path: "scripts/sync.sh", content: Buffer.from("#!/bin/sh"), mode: 0o755 },
    ]);
  });

  it("resolves the revision from the commit before the branch", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "https://git.acme.example", accessToken: "server-token" }),
    );

    await createGitlabRepositorySandbox({
      localOrganizationId: "org_1",
      workosUserId: null,
      gitlabContext: {
        resolved: true,
        provider: "gitlab",
        projectId: 11,
        repositoryFullName: "acme/web",
        httpUrlToRepo: "https://git.acme.example/acme/web.git",
        branch: "main",
        commitSha: "abc123",
      },
    });

    expect(fetchGitLabArchiveViaGoSvcMock).toHaveBeenCalledWith(
      expect.objectContaining({ revision: "abc123" }),
    );
  });

  it("routes local development servers through go-svc as well", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "http://localhost:8929", accessToken: "server-token" }),
    );

    await createGitlabRepositorySandbox({
      localOrganizationId: "org_1",
      workosUserId: null,
      gitlabContext: {
        resolved: true,
        provider: "gitlab",
        projectId: 11,
        repositoryFullName: "acme/web",
        httpUrlToRepo: "http://localhost:8929/acme/web.git",
      },
    });

    expect(fetchGitLabArchiveViaGoSvcMock).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: "http://localhost:8929" }),
    );
    const workspaceInput = createVercelSandboxWorkspaceMock.mock.calls[0]?.[0] as
      | Record<string, unknown>
      | undefined;
    expect(workspaceInput).not.toHaveProperty("source");
  });

  it("disposes the empty sandbox when the archive fails", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "https://git.acme.example", accessToken: "server-token" }),
    );
    fetchGitLabArchiveViaGoSvcMock.mockRejectedValue(new Error("go-svc down"));

    await expect(
      createGitlabRepositorySandbox({
        localOrganizationId: "org_1",
        workosUserId: null,
        gitlabContext: {
          resolved: true,
          provider: "gitlab",
          projectId: 11,
          repositoryFullName: "acme/web",
          httpUrlToRepo: "https://git.acme.example/acme/web.git",
        },
      }),
    ).rejects.toThrow();
    expect(disposeWorkspaceMock).toHaveBeenCalledWith("sbx_gitlab");
  });

  it("throws a stable error code when GitLab is not connected", async () => {
    loadGitLabPipesAccessTokenMock.mockResolvedValue(
      err({ code: "gitlab_not_connected", message: "Connect GitLab" }),
    );

    await expect(
      createGitlabRepositorySandbox({
        localOrganizationId: "org-local",
        workosUserId: "user_workos",
        gitlabContext: {
          resolved: true,
          provider: "gitlab",
          projectId: 11,
          repositoryFullName: "acme/web",
          httpUrlToRepo: "https://gitlab.com/acme/web.git",
        },
      }),
    ).rejects.toThrow("gitlab_not_connected");
  });
});
