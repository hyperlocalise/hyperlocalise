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

const mocks = vi.hoisted(() => ({ directory: "", failDiff: false, upload: vi.fn() }));

vi.mock("./github-repository-automation-settings-store", () => ({
  getGithubRepositoryAutomationSettings: async () => ({
    settings: { workflows: { pushSource: { projectId: "project-1" } } },
  }),
}));

vi.mock("./github-repository-automation-project", () => ({
  resolveGithubRepositoryAutomationProjectId: async () => "project-1",
}));

vi.mock("./github-repository-automation-i18n-config", () => ({
  discoverI18nConfigInSandbox: async () => ({
    configPath: "i18n.yml",
    patterns: { sourcePatterns: ["locales/*.json"], targetPatterns: [] },
  }),
}));

vi.mock("./github-repository-automation-jobs", () => ({
  updateGithubRepositoryAutomationJobStatus: vi.fn(),
}));

vi.mock("@/lib/file-storage/upload-repository-source-files", () => ({
  uploadRepositorySourceFilesFromSandbox: mocks.upload,
}));

// Real git, in a folder instead of a sandbox.
vi.mock("./github-repository-automation-sandbox", () => ({
  createGithubRepositoryAutomationSandbox: async () => "sbx-1",
  disposeGithubRepositoryAutomationSandbox: async () => undefined,
  runGitLogInSandbox: async (_: string, args: string[]) =>
    git(args).then(
      (output) => ({ exitCode: 0, output }),
      () => ({ exitCode: 128, output: "" }),
    ),
  runGitDiffInSandbox: async (_: string, args: string[]) =>
    mocks.failDiff ? { exitCode: 128, output: "" } : { exitCode: 0, output: await git(args) },
  listTrackedFilesInSandbox: async (_: string, patterns: string[]) =>
    new Set((await git(["ls-files", "--", ...patterns])).split("\n").filter(Boolean)),
}));

import { runGithubRepositoryAutomationPushSource } from "./github-repository-automation-push-source";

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

async function pushSource(commitBefore: string | null) {
  const commitAfter = (await git(["rev-parse", "HEAD"])).trim();
  return runGithubRepositoryAutomationPushSource({
    job: {
      id: "job-1",
      organizationId: "org-1",
      repositoryFullName: "acme/web",
      workflows: { pushSource: true },
    } as GithubRepositoryAutomationJobWithRepository,
    commitRange: { commitBefore, commitAfter },
  });
}

/** The paths of the one upload. */
function uploadedPaths() {
  expect(mocks.upload).toHaveBeenCalledOnce();
  return (mocks.upload.mock.calls[0]![0] as { paths: string[] }).paths.toSorted();
}

beforeEach(async () => {
  mocks.directory = await mkdtemp(path.join(tmpdir(), "push-source-"));
  mocks.failDiff = false;
  mocks.upload.mockReset();
  mocks.upload.mockImplementation(async ({ paths }: { paths: string[] }) =>
    paths.map((name) => ({ path: name, outcome: "uploaded" })),
  );
  await git(["init", "--quiet", "--initial-branch=main"]);
});

afterEach(async () => {
  await rm(mocks.directory, { recursive: true, force: true });
});

describe("runGithubRepositoryAutomationPushSource", () => {
  it("uploads the source files of a repository's first commit", async () => {
    await commit({ "locales/en.json": "{}", "locales/emails.json": "{}", "README.md": "Shop" });

    await expect(pushSource(null)).resolves.toMatchObject({
      ok: true,
      value: { totalCommits: 1, counts: { uploaded: 2 } },
    });
    expect(uploadedPaths()).toEqual(["locales/emails.json", "locales/en.json"]);
  });

  it("uploads a file that changed only while a merge was resolved", async () => {
    const before = await commit({ "locales/en.json": "1", "README.md": "Shop" });
    await git(["checkout", "--quiet", "-b", "feature"]);
    await commit({ "README.md": "Gift shop" });
    await git(["checkout", "--quiet", "main"]);
    await git(["merge", "--quiet", "--no-ff", "--no-commit", "feature"]);
    await commit({ "locales/en.json": "2" });

    await expect(pushSource(before)).resolves.toMatchObject({ ok: true });
    expect(uploadedPaths()).toEqual(["locales/en.json"]);
  });

  it("leaves out a file that a later commit removed", async () => {
    await commit({ "locales/en.json": "{}", "locales/old.json": "{}" });
    await git(["rm", "--quiet", "locales/old.json"]);
    await commit({});

    await expect(pushSource(null)).resolves.toMatchObject({ ok: true });
    expect(uploadedPaths()).toEqual(["locales/en.json"]);
  });

  it("uploads every source file when the clone lacks the earlier commit", async () => {
    await commit({ "locales/en.json": "{}", "locales/emails.json": "{}" });
    await commit({ "README.md": "Shop" });

    await expect(pushSource("1".repeat(40))).resolves.toMatchObject({ ok: true });
    expect(uploadedPaths()).toEqual(["locales/emails.json", "locales/en.json"]);
  });

  it("fails when git cannot say what a commit changed", async () => {
    await commit({ "locales/en.json": "{}" });
    mocks.failDiff = true;

    await expect(pushSource(null)).resolves.toMatchObject({
      ok: false,
      error: { code: "failed_to_read_commit_changes" },
    });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
