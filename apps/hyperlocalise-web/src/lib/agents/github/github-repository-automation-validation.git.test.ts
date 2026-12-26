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
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { GithubRepositoryAutomationJobWithRepository } from "./github-repository-automation-jobs";

const mocks = vi.hoisted(() => ({
  directory: "",
  failDiff: false,
  results: [] as Record<string, unknown>[],
  check: vi.fn<(input: { diffPatch: string }) => Promise<unknown>>(),
}));

vi.mock("./github-repository-automation-i18n-config", () => ({
  discoverI18nConfigInSandbox: async () => ({
    configPath: "i18n.yml",
    patterns: { sourcePatterns: ["locales/en.json"], targetPatterns: ["locales/fr.json"] },
  }),
}));

vi.mock("./github-repository-automation-agent", () => ({
  runRepositoryLocalisationAgentForCommit: async () => "Reviewed",
}));

vi.mock("./github-repository-automation-hl-check", () => ({
  runHlCheckDiffInSandbox: mocks.check,
}));

vi.mock("./github-repository-automation-commit-results", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./github-repository-automation-commit-results")>()),
  upsertGithubRepositoryAutomationCommitResult: async (result: Record<string, unknown>) => {
    mocks.results.push(result);
  },
  listGithubRepositoryAutomationCommitResults: async () => mocks.results,
}));

vi.mock("@/lib/agent-runtime/workspaces/vercel-sandbox-runtime", () => ({
  createVercelSandboxWorkspace: async () => ({ id: "sbx-1" }),
  disposeWorkspace: async () => undefined,
}));

vi.mock("@/lib/agents/github/app", () => ({
  getInstallationOctokit: async () => ({ auth: async () => ({ token: "token" }) }),
}));

// Real git, in a folder instead of a sandbox.
vi.mock("@/lib/translation/sandbox", () => ({
  prepareSandbox: async () => undefined,
  runSandboxCommand: async (_: string, command: string, args: string[]) => {
    expect(command).toBe("git");
    if (mocks.failDiff && args[0] === "diff") {
      return { exitCode: 128, output: "" };
    }
    return git(args).then(
      (output) => ({ exitCode: 0, output }),
      () => ({ exitCode: 128, output: "" }),
    );
  },
}));

import { runGithubRepositoryAutomationValidation } from "./github-repository-automation-validation";

const run = promisify(execFile);

async function git(args: string[]) {
  const identity = ["-c", "user.name=Ann", "-c", "user.email=ann@example.test"];
  const { stdout } = await run("git", [...identity, ...args], { cwd: mocks.directory });
  return stdout;
}

async function commit(files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(mocks.directory, name)), { recursive: true });
    await writeFile(path.join(mocks.directory, name), text);
  }
  await git(["add", "--all"]);
  await git(["commit", "--quiet", "--message", "Change"]);
  return (await git(["rev-parse", "HEAD"])).trim();
}

async function validate() {
  const commitAfter = (await git(["rev-parse", "HEAD"])).trim();
  return runGithubRepositoryAutomationValidation({
    job: {
      id: "job-1",
      organizationId: "org-1",
      repositoryFullName: "acme/web",
      workflows: { validation: true, statusCheck: { enabled: false, mode: "advisory" } },
    } as GithubRepositoryAutomationJobWithRepository,
    commitRange: { commitBefore: null, commitAfter },
  });
}

const directories: string[] = [];

async function useNewDirectory() {
  mocks.directory = await mkdtemp(path.join(tmpdir(), "validation-"));
  directories.push(mocks.directory);
}

beforeEach(async () => {
  mocks.results.length = 0;
  mocks.failDiff = false;
  mocks.check.mockReset();
  mocks.check.mockResolvedValue({ findings: [] });
  await useNewDirectory();
  await git(["init", "--quiet", "--initial-branch=main"]);
});

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("runGithubRepositoryAutomationValidation", () => {
  it("checks every localisation file of a repository's first commit", async () => {
    mocks.check.mockResolvedValueOnce({ findings: [{ severity: "error" }] });
    const first = await commit({
      "locales/en.json": '{"greeting":"Hello, {name}"}\n',
      "locales/fr.json": '{"greeting":"Bonjour"}\n',
      "README.md": "Shop\n",
    });
    const second = await commit({ "locales/fr.json": '{"greeting":"Bonjour, {name}"}\n' });

    await expect(validate()).resolves.toMatchObject({
      status: "failed",
      lastError: "localization_validation_failed",
    });

    expect(mocks.results).toEqual([
      expect.objectContaining({
        commitSha: first,
        parentCommitSha: null,
        status: "failed",
        changedPaths: ["locales/en.json", "locales/fr.json"],
      }),
      expect.objectContaining({
        commitSha: second,
        parentCommitSha: first,
        status: "passed",
        changedPaths: ["locales/fr.json"],
      }),
    ]);
    const { diffPatch } = mocks.check.mock.calls[0]![0];
    expect(diffPatch).toContain('+{"greeting":"Hello, {name}"}');
    expect(diffPatch).toContain('+{"greeting":"Bonjour"}');
    expect(diffPatch).not.toContain("README.md");
  });

  it("does not blame the oldest commit of a shallow clone for older files", async () => {
    await commit({ "locales/en.json": "{}\n" });
    const oldest = await commit({ "README.md": "Shop\n" });
    const newest = await commit({ "locales/en.json": '{"greeting":"Hello"}\n' });
    const origin = mocks.directory;
    await useNewDirectory();
    await git(["clone", "--quiet", "--depth", "2", `file://${origin}`, "."]);

    await expect(validate()).resolves.toMatchObject({ status: "succeeded" });

    expect(mocks.results).toEqual([
      expect.objectContaining({
        commitSha: oldest,
        status: "skipped",
        skipReason: "parent_commit_not_cloned",
      }),
      expect.objectContaining({ commitSha: newest, status: "passed" }),
    ]);
    expect(mocks.check).toHaveBeenCalledOnce();
  });

  it("checks what a merge changed itself, and not what it brought in", async () => {
    const english = "locales/en.json";
    const french = "locales/fr.json";
    await commit({ [english]: "0\n", [french]: "0\n" });
    await git(["checkout", "--quiet", "-b", "feature"]);
    await commit({ [english]: "feature\n", [french]: "feature\n" });
    await git(["checkout", "--quiet", "main"]);
    const main = await commit({ [french]: "main\n" });
    await git(["merge", "--no-commit", "feature"]).catch(() => undefined);
    const conflict = await commit({ [french]: "resolved\n" });
    await git(["checkout", "--quiet", "-b", "readme"]);
    await commit({ [french]: "later\n" });
    await git(["checkout", "--quiet", "main"]);
    await git(["merge", "--quiet", "--no-ff", "--no-edit", "readme"]);
    const clean = (await git(["rev-parse", "HEAD"])).trim();

    await expect(validate()).resolves.toMatchObject({ status: "succeeded" });

    const resultOf = (sha: string) => mocks.results.find(({ commitSha }) => commitSha === sha);
    expect(resultOf(conflict)).toMatchObject({
      parentCommitSha: main,
      status: "passed",
      changedPaths: [french],
    });
    const patches = mocks.check.mock.calls.map(([{ diffPatch }]) => diffPatch);
    expect(patches.filter((patch) => patch.includes("+resolved"))).toEqual([
      expect.stringMatching(/^-main$/m),
    ]);
    expect(resultOf(clean)).toMatchObject({
      parentCommitSha: conflict,
      status: "skipped",
      skipReason: "no_configured_localisation_paths_changed",
    });
  });

  it("reports an error when git cannot say what a commit changed", async () => {
    await commit({ "locales/en.json": "{}\n" });
    mocks.failDiff = true;

    await validate();

    expect(mocks.results).toEqual([
      expect.objectContaining({ status: "error", skipReason: "failed_to_build_commit_diff" }),
    ]);
    expect(mocks.check).not.toHaveBeenCalled();
  });
});
