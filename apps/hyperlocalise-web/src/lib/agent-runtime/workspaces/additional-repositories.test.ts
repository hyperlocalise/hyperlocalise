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
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { err } from "@/lib/primitives/result/results";

import {
  additionalRepositoryPath,
  buildAdditionalRepositoriesInstructions,
  cloneAdditionalRepositories,
} from "./additional-repositories";

const sandboxState = vi.hoisted(() => ({
  cwd: "",
  commands: [] as Array<{ cmd: string; args: string[] }>,
}));

// Runs the sandbox's commands for real, in a temporary folder that stands in for the checkout.
vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    get: async () => ({
      runCommand: async (input: { cmd: string; args: string[] }) => {
        sandboxState.commands.push({ cmd: input.cmd, args: input.args });
        if (input.cmd === "git" && input.args[0] === "clone") {
          throw new Error("the test never clones");
        }
        const run = spawnSync(input.cmd, input.args, { cwd: sandboxState.cwd });
        return { exitCode: run.status ?? 1 };
      },
    }),
  },
}));

vi.mock("@/lib/gitlab/access", () => ({
  resolveGitLabAccess: async () => err({ code: "gitlab_not_connected" }),
}));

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

  beforeEach(() => {
    sandboxState.cwd = mkdtempSync(join(tmpdir(), "additional-repos-"));
    sandboxState.commands = [];
  });

  afterEach(() => {
    rmSync(sandboxState.cwd, { recursive: true, force: true });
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
    expect(sandboxState.commands.some((command) => command.cmd === "git")).toBe(false);
  });

  it("clears what a cut-off clone left behind before cloning", async () => {
    const path = join(sandboxState.cwd, relativePath);
    mkdirSync(join(path, ".git"), { recursive: true });
    writeFileSync(join(path, "partial"), "x");

    const results = await clone();

    // GitLab is not connected in this test, so the clone itself does not run.
    expect(results).toEqual([{ repository, path: relativePath, status: "failed" }]);
    expect(existsSync(path)).toBe(false);
  });
});
