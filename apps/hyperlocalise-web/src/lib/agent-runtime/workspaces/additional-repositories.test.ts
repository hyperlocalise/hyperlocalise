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
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  sandboxState,
  runCommandMock,
  resolveGitLabAccessMock,
  resolveGitLabPipesWorkosUserIdMock,
  writeGitLabArchiveToSandboxMock,
} = vi.hoisted(() => {
  const sandboxState = { cwd: "" };
  return {
    sandboxState,
    // Runs the sandbox's commands for real, in a temporary folder that stands in for the
    // checkout. A clone never reaches the network: it reports success.
    runCommandMock: vi.fn(async (input: { cmd: string; args: string[] }) => {
      if (input.cmd === "git" && input.args[0] === "clone") {
        return { exitCode: 0 };
      }
      const { spawnSync: run } = await import("node:child_process");
      return { exitCode: run(input.cmd, input.args, { cwd: sandboxState.cwd }).status ?? 1 };
    }),
    resolveGitLabAccessMock: vi.fn(),
    resolveGitLabPipesWorkosUserIdMock: vi.fn(),
    writeGitLabArchiveToSandboxMock: vi.fn(),
  };
});

vi.mock("@vercel/sandbox", () => ({
  Sandbox: { get: vi.fn(async () => ({ runCommand: runCommandMock })) },
}));
vi.mock("@/lib/agents/repository-context", () => ({
  resolveWebProjectRepositoryGitHubContext: vi.fn(),
}));
vi.mock("@/lib/bitbucket/pipes", () => ({ loadBitbucketAccess: vi.fn() }));
vi.mock("@/lib/gitlab/access", () => ({ resolveGitLabAccess: resolveGitLabAccessMock }));
vi.mock("@/lib/gitlab/gitlab-archive-sandbox", () => ({
  writeGitLabArchiveToSandbox: writeGitLabArchiveToSandboxMock,
}));
vi.mock("@/lib/gitlab/pipes", () => ({
  resolveGitLabPipesWorkosUserId: resolveGitLabPipesWorkosUserIdMock,
}));

import {
  additionalRepositoryPath,
  buildAdditionalRepositoriesInstructions,
  cloneAdditionalRepositories,
} from "./additional-repositories";

describe("additionalRepositoryPath", () => {
  it("places each repository under its provider folder", () => {
    expect(additionalRepositoryPath({ provider: "gitlab", fullName: "acme/platform/web" })).toBe(
      ".hyperlocalise-repos/gitlab/acme/platform/web",
    );
  });

  it("refuses names that would leave the folder", () => {
    expect(additionalRepositoryPath({ provider: "github", fullName: "acme/../../etc" })).toBeNull();
    expect(additionalRepositoryPath({ provider: "github", fullName: "acme web/x" })).toBeNull();
    expect(additionalRepositoryPath({ provider: "github", fullName: "single" })).toBeNull();
  });
});

describe("buildAdditionalRepositoriesInstructions", () => {
  it("names each cloned repository's path and the ones that failed", () => {
    const text = buildAdditionalRepositoriesInstructions(
      [
        {
          repository: { provider: "github", fullName: "acme/ios" },
          path: ".hyperlocalise-repos/github/acme/ios",
        },
      ],
      [{ provider: "bitbucket", fullName: "acme/android" }],
    );
    expect(text).toContain("github:acme/ios at ./.hyperlocalise-repos/github/acme/ios");
    expect(text).toContain("could not be opened");
    expect(text).toContain("bitbucket:acme/android");
    expect(buildAdditionalRepositoriesInstructions([], [])).toBeNull();
  });
});

describe("cloneAdditionalRepositories", () => {
  const repository = { provider: "gitlab" as const, fullName: "acme/web" };
  const relativePath = ".hyperlocalise-repos/gitlab/acme/web";
  const gitCommands = () => runCommandMock.mock.calls.filter(([command]) => command.cmd === "git");

  beforeEach(() => {
    sandboxState.cwd = mkdtempSync(join(tmpdir(), "additional-repos-"));
    runCommandMock.mockClear();
    resolveGitLabAccessMock.mockReset();
    resolveGitLabPipesWorkosUserIdMock.mockReset();
    writeGitLabArchiveToSandboxMock.mockReset();
    writeGitLabArchiveToSandboxMock.mockResolvedValue({ depth: 1, fileCount: 1 });
  });

  afterEach(() => {
    rmSync(sandboxState.cwd, { recursive: true, force: true });
  });

  it("maps the local user to a WorkOS user for per-user GitLab connections", async () => {
    resolveGitLabPipesWorkosUserIdMock.mockResolvedValue("user_workos");
    resolveGitLabAccessMock.mockImplementation(async (input: { workosUserId: string | null }) =>
      input.workosUserId === "user_workos"
        ? { ok: true, value: { baseUrl: "https://gitlab.com", accessToken: "token" } }
        : { ok: false, error: { code: "not_connected" } },
    );

    const results = await cloneAdditionalRepositories({
      sandboxId: "sbx_1",
      organizationId: "org_1",
      workosUserId: null,
      localUserId: "local_1",
      repositories: [{ provider: "gitlab", fullName: "group/app" }],
    });

    expect(resolveGitLabPipesWorkosUserIdMock).toHaveBeenCalledWith({
      workosUserId: null,
      localUserId: "local_1",
    });
    expect(resolveGitLabAccessMock).toHaveBeenCalledWith({
      localOrganizationId: "org_1",
      workosUserId: "user_workos",
    });
    expect(results).toEqual([
      {
        repository: { provider: "gitlab", fullName: "group/app" },
        path: ".hyperlocalise-repos/gitlab/group/app",
        status: "cloned",
      },
    ]);
  });

  it("loads GitLab repositories through the go-svc archive, never git inside the sandbox", async () => {
    resolveGitLabPipesWorkosUserIdMock.mockResolvedValue("user_workos");
    resolveGitLabAccessMock.mockResolvedValue({
      ok: true,
      value: { baseUrl: "https://git.acme.example/gitlab", accessToken: "server-token" },
    });

    const results = await cloneAdditionalRepositories({
      sandboxId: "sbx_1",
      organizationId: "org_1",
      workosUserId: "user_workos",
      repositories: [repository],
    });

    expect(results).toEqual([{ repository, path: relativePath, status: "cloned" }]);
    expect(writeGitLabArchiveToSandboxMock).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: "https://git.acme.example/gitlab",
        accessToken: "server-token",
        repositoryFullName: "acme/web",
        revision: "HEAD",
        depth: 1,
        pathPrefix: relativePath,
      }),
    );
    // The sandbox's own egress is not on GitLab allow-lists, so it must not clone.
    expect(gitCommands()).toHaveLength(0);
  });

  it("uses gitlab.com when the connection has no saved server", async () => {
    resolveGitLabPipesWorkosUserIdMock.mockResolvedValue("user_workos");
    resolveGitLabAccessMock.mockResolvedValue({
      ok: true,
      value: { baseUrl: null, accessToken: "token" },
    });

    await cloneAdditionalRepositories({
      sandboxId: "sbx_1",
      organizationId: "org_1",
      workosUserId: "user_workos",
      repositories: [repository],
    });

    expect(writeGitLabArchiveToSandboxMock).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: "https://gitlab.com" }),
    );
  });

  it("reports a GitLab repository as failed when go-svc cannot archive it", async () => {
    resolveGitLabPipesWorkosUserIdMock.mockResolvedValue("user_workos");
    resolveGitLabAccessMock.mockResolvedValue({
      ok: true,
      value: { baseUrl: null, accessToken: "token" },
    });
    writeGitLabArchiveToSandboxMock.mockRejectedValue(new Error("gitlab_archive_too_large"));

    const results = await cloneAdditionalRepositories({
      sandboxId: "sbx_1",
      organizationId: "org_1",
      workosUserId: "user_workos",
      repositories: [repository],
    });

    expect(results).toEqual([{ repository, path: relativePath, status: "failed" }]);
  });

  describe("when the folder is not empty", () => {
    beforeEach(() => {
      // GitLab is not connected here, so a clone that is not skipped fails.
      resolveGitLabPipesWorkosUserIdMock.mockResolvedValue(null);
      resolveGitLabAccessMock.mockResolvedValue({ ok: false, error: { code: "not_connected" } });
    });

    const clone = () =>
      cloneAdditionalRepositories({
        sandboxId: "sandbox_1",
        organizationId: "org_1",
        workosUserId: null,
        repositories: [repository],
      });

    it("keeps a clone already in the folder instead of cloning again", async () => {
      const path = join(sandboxState.cwd, relativePath);
      mkdirSync(path, { recursive: true });
      const git = (...args: string[]) =>
        execFileSync("git", ["-C", path, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
      git("init", "--quiet");
      writeFileSync(join(path, "README.md"), "hello");
      git("add", ".");
      git("commit", "--quiet", "-m", "init");

      const results = await clone();

      expect(results).toEqual([{ repository, path: relativePath, status: "cloned" }]);
      expect(existsSync(join(path, "README.md"))).toBe(true);
      expect(gitCommands()).toHaveLength(0);
      expect(resolveGitLabAccessMock).not.toHaveBeenCalled();
    });

    it("clears what a cut-off clone left behind before cloning", async () => {
      const path = join(sandboxState.cwd, relativePath);
      mkdirSync(join(path, ".git"), { recursive: true });
      writeFileSync(join(path, "partial"), "x");

      const results = await clone();

      expect(results).toEqual([{ repository, path: relativePath, status: "failed" }]);
      expect(existsSync(path)).toBe(false);
    });
  });
});
