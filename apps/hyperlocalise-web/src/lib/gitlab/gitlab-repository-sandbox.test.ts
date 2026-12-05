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
  loadGitLabPipesAccessTokenMock,
  loadGitLabConnectionCredentialsMock,
} = vi.hoisted(() => ({
  createVercelSandboxWorkspaceMock: vi.fn(),
  loadGitLabPipesAccessTokenMock: vi.fn(),
  loadGitLabConnectionCredentialsMock: vi.fn(),
}));

vi.mock("./connections", () => ({
  loadGitLabConnectionCredentials: loadGitLabConnectionCredentialsMock,
  getGitLabConnection: vi.fn(),
}));

vi.mock("@/lib/agent-runtime/workspaces/vercel-sandbox-runtime", () => ({
  createVercelSandboxWorkspace: createVercelSandboxWorkspaceMock,
  disposeWorkspace: vi.fn(),
}));

vi.mock("./pipes", () => ({
  loadGitLabPipesAccessToken: loadGitLabPipesAccessTokenMock,
}));

import { err, ok } from "@/lib/primitives/result/results";

import { createGitlabRepositorySandbox } from "./gitlab-repository-sandbox";

describe("createGitlabRepositorySandbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadGitLabConnectionCredentialsMock.mockResolvedValue(ok(null));
  });

  it("clones from the workspace's server with its token, whatever an old context says", async () => {
    loadGitLabConnectionCredentialsMock.mockResolvedValue(
      ok({ baseUrl: "https://git.acme.example/gitlab", accessToken: "server-token" }),
    );
    createVercelSandboxWorkspaceMock.mockResolvedValue({ id: "sbx_gitlab" });

    await createGitlabRepositorySandbox({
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

    expect(loadGitLabPipesAccessTokenMock).not.toHaveBeenCalled();
    expect(createVercelSandboxWorkspaceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          url: "https://git.acme.example/gitlab/acme/web.git",
          password: "server-token",
        }),
      }),
    );
  });

  it("never sends a GitLab.com token to a server named in an old context", async () => {
    loadGitLabPipesAccessTokenMock.mockResolvedValue(ok("oauth-token"));
    createVercelSandboxWorkspaceMock.mockResolvedValue({ id: "sbx_gitlab" });

    await createGitlabRepositorySandbox({
      localOrganizationId: "org_1",
      workosUserId: "user_1",
      gitlabContext: {
        resolved: true,
        provider: "gitlab",
        projectId: 11,
        repositoryFullName: "acme/web",
        httpUrlToRepo: "https://old-server.example/acme/web.git",
      },
    });

    expect(createVercelSandboxWorkspaceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({ url: "https://gitlab.com/acme/web.git" }),
      }),
    );
  });

  it("clones with oauth2 credentials and the Pipes access token", async () => {
    loadGitLabPipesAccessTokenMock.mockResolvedValue(ok("oauth-token"));
    createVercelSandboxWorkspaceMock.mockResolvedValue({ id: "sbx_gitlab" });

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
          branch: "main",
        },
      }),
    ).resolves.toBe("sbx_gitlab");

    expect(createVercelSandboxWorkspaceMock).toHaveBeenCalledWith({
      source: {
        type: "git",
        url: "https://gitlab.com/acme/web.git",
        revision: "main",
        depth: 1,
        username: "oauth2",
        password: "oauth-token",
      },
    });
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
