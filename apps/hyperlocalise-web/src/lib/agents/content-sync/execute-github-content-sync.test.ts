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

import { isErr, isOk } from "@/lib/primitives/result/results";

import type { ContentSyncConfig } from "./content-sync-types";

const mocks = vi.hoisted(() => ({
  selectLimit: vi.fn(),
  selectWhere: vi.fn(),
  resolveDefaultBranchHeadSha: vi.fn(),
  createGithubRepositoryAutomationSandbox: vi.fn(),
  disposeGithubRepositoryAutomationSandbox: vi.fn(),
  runSandboxCommand: vi.fn(),
  uploadRepositorySourceFilesFromSandbox: vi.fn(),
  canPushToGitHubRepository: vi.fn(),
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  loadProjectOfficeTranslationDownload: vi.fn(),
  loadProjectHtmlTranslationDownload: vi.fn(),
  hasDiffAgainstBase: vi.fn(),
  commitPushAndCreatePullTranslationsPullRequest: vi.fn(),
  dispatchSourceBatchWhenSyncStored: vi.fn(),
  enqueueSourceFileIngestAfterUpload: vi.fn(),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: (...args: unknown[]) => {
          const rowsPromise = Promise.resolve(mocks.selectWhere(...args));
          return Object.assign(rowsPromise, {
            limit: mocks.selectLimit,
          });
        },
      })),
    })),
  },
  schema: {
    githubInstallationRepositories: {
      id: "id",
      organizationId: "organizationId",
    },
    projects: {
      id: "id",
      organizationId: "organizationId",
      targetLocales: "targetLocales",
    },
    repositorySourceFiles: {
      organizationId: "organizationId",
      projectId: "projectId",
      sourcePath: "sourcePath",
    },
    repositorySourceFileVersions: {
      id: "id",
      organizationId: "organizationId",
      ingestState: "ingestState",
    },
  },
}));

vi.mock("@/lib/visual-workflows/dispatch/source-batch", () => ({
  dispatchSourceBatchWhenSyncStored: (...args: unknown[]) =>
    mocks.dispatchSourceBatchWhenSyncStored(...args),
}));

vi.mock("@/lib/projects/files/source-file-ingest", () => ({
  enqueueSourceFileIngestAfterUpload: (...args: unknown[]) =>
    mocks.enqueueSourceFileIngestAfterUpload(...args),
}));

vi.mock("@/lib/agents/github/github-repository-automation-sandbox", () => ({
  createGithubRepositoryAutomationSandbox: (...args: unknown[]) =>
    mocks.createGithubRepositoryAutomationSandbox(...args),
  resolveDefaultBranchHeadSha: (...args: unknown[]) => mocks.resolveDefaultBranchHeadSha(...args),
  disposeGithubRepositoryAutomationSandbox: (...args: unknown[]) =>
    mocks.disposeGithubRepositoryAutomationSandbox(...args),
}));

vi.mock("@/lib/translation/sandbox", () => ({
  runSandboxCommand: (...args: unknown[]) => mocks.runSandboxCommand(...args),
}));

vi.mock("@/lib/file-storage/upload-repository-source-files", () => ({
  uploadRepositorySourceFilesFromSandbox: (...args: unknown[]) =>
    mocks.uploadRepositorySourceFilesFromSandbox(...args),
}));

vi.mock("@/lib/agents/repository-write-gate", () => ({
  canPushToGitHubRepository: (...args: unknown[]) => mocks.canPushToGitHubRepository(...args),
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  loadProjectTranslationsAsPrefilledEntries: (...args: unknown[]) =>
    mocks.loadProjectTranslationsAsPrefilledEntries(...args),
}));

vi.mock("@/lib/projects/files/office-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/office-translation-download")>()),
  loadProjectOfficeTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectOfficeTranslationDownload(...args),
}));

vi.mock("@/lib/projects/files/html-translation-download", () => ({
  loadProjectHtmlTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectHtmlTranslationDownload(...args),
}));

vi.mock("@/lib/agents/github/github-repository-automation-pull-translations-pr", () => ({
  commitPushAndCreatePullTranslationsPullRequest: (...args: unknown[]) =>
    mocks.commitPushAndCreatePullTranslationsPullRequest(...args),
  hasDiffAgainstBase: (...args: unknown[]) => mocks.hasDiffAgainstBase(...args),
}));

vi.mock("@/lib/agents/github/github-repository-automation-pull-translations-branch", () => ({
  buildPullTranslationsBranchName: (runId: string) => `content-sync/${runId}`,
}));

vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return {
    createLogger: () => createTestLogger(),
    serializeErrorForLog: vi.fn((error: Error) => ({ error })),
  };
});

import { executeGithubContentSync } from "./execute-github-content-sync";

const ORG_ID = "org-1";
const PROJECT_ID = "project-1";
const AUTOMATION_ID = "automation-1";
const RUN_ID = "run-1";
const CONNECTION_ID = "22222222-2222-4222-8222-222222222222";

const syncConfig: ContentSyncConfig = {
  provider: "github",
  connectionId: CONNECTION_ID,
  resourceKey: "acme/web",
  providerFolder: "locales",
  projectFolder: "github/acme/web",
};

function repository(overrides?: Record<string, unknown>) {
  return {
    id: CONNECTION_ID,
    organizationId: ORG_ID,
    enabled: true,
    archived: false,
    fullName: "acme/web",
    defaultBranch: "main",
    githubInstallationId: "12345",
    githubRepositoryId: "repo-1",
    ...overrides,
  };
}

async function runSync(config: ContentSyncConfig = syncConfig, pullRequestBranchKey?: string) {
  return executeGithubContentSync({
    organizationId: ORG_ID,
    projectId: PROJECT_ID,
    automationId: AUTOMATION_ID,
    runId: RUN_ID,
    syncConfig: config,
    pullRequestBranchKey,
  });
}

async function pullThenPush(options?: {
  targetLocales?: string[];
  sourceFiles?: { sourcePath: string }[];
  canPush?: boolean;
  prefilled?: { translatedKeyCount: number; prefilled: Record<string, string> };
  hasDiff?: boolean;
  pullRequestUrl?: string;
  repositoryOverrides?: Record<string, unknown>;
  pullRequestBranchKey?: string;
}) {
  mocks.selectLimit
    .mockResolvedValueOnce([repository(options?.repositoryOverrides)])
    .mockResolvedValueOnce([{ targetLocales: options?.targetLocales ?? ["fr"] }]);
  mocks.selectWhere.mockResolvedValue(
    options?.sourceFiles ?? [{ sourcePath: "github/acme/web/en.json" }],
  );
  mocks.runSandboxCommand.mockResolvedValue({
    exitCode: 0,
    output: "locales/en.json\0",
  });
  mocks.uploadRepositorySourceFilesFromSandbox.mockResolvedValue([{ outcome: "uploaded" }]);
  mocks.canPushToGitHubRepository.mockResolvedValue({ canPush: options?.canPush ?? true });
  mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue(
    options?.prefilled ?? {
      translatedKeyCount: 1,
      prefilled: { greeting: "Bonjour" },
    },
  );
  mocks.hasDiffAgainstBase.mockResolvedValue(options?.hasDiff ?? true);
  mocks.commitPushAndCreatePullTranslationsPullRequest.mockResolvedValue({
    pullRequestUrl: options?.pullRequestUrl ?? "https://github.com/acme/web/pull/9",
    pushed: true,
  });
  return runSync(syncConfig, options?.pullRequestBranchKey);
}

describe("executeGithubContentSync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectLimit.mockReset();
    mocks.selectWhere.mockReset();
    mocks.resolveDefaultBranchHeadSha.mockResolvedValue({ sha: "abc123", branch: "main" });
    mocks.createGithubRepositoryAutomationSandbox.mockResolvedValue("sbx-1");
    mocks.disposeGithubRepositoryAutomationSandbox.mockResolvedValue(undefined);
    mocks.canPushToGitHubRepository.mockResolvedValue({ canPush: false });
    mocks.selectWhere.mockResolvedValue([]);
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue({ ok: true, value: null });
  });

  it("returns content_sync_connection_required when the repository is missing", async () => {
    mocks.selectLimit.mockResolvedValue([]);

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toMatchObject({
        code: "content_sync_connection_required",
        message: expect.stringContaining("Connect this provider"),
      });
    }
    expect(mocks.createGithubRepositoryAutomationSandbox).not.toHaveBeenCalled();
    expect(mocks.disposeGithubRepositoryAutomationSandbox).not.toHaveBeenCalled();
  });

  it("returns content_sync_connection_required when the repository is disabled", async () => {
    mocks.selectLimit.mockResolvedValue([repository({ enabled: false })]);

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toMatchObject({
        code: "content_sync_connection_required",
        message: expect.stringContaining("Enable this repository"),
      });
    }
    expect(mocks.createGithubRepositoryAutomationSandbox).not.toHaveBeenCalled();
  });

  it("returns content_sync_connection_required when the repository is archived", async () => {
    mocks.selectLimit.mockResolvedValue([repository({ archived: true })]);

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe("content_sync_connection_required");
    }
    expect(mocks.createGithubRepositoryAutomationSandbox).not.toHaveBeenCalled();
  });

  it("returns content_sync_connection_required for an invalid repository full name", async () => {
    mocks.selectLimit.mockResolvedValue([repository({ fullName: "invalid-name" })]);

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toMatchObject({
        code: "content_sync_connection_required",
        message: expect.stringContaining("invalid"),
      });
    }
    expect(mocks.createGithubRepositoryAutomationSandbox).not.toHaveBeenCalled();
  });

  it("returns content_sync_folder_invalid when git ls-files fails", async () => {
    mocks.selectLimit.mockResolvedValue([repository()]);
    mocks.runSandboxCommand.mockResolvedValue({ exitCode: 1, output: "" });

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toMatchObject({
        code: "content_sync_folder_invalid",
        message: expect.stringContaining("Could not list files"),
      });
    }
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("returns content_sync_folder_invalid when the provider folder is missing", async () => {
    mocks.selectLimit.mockResolvedValue([repository()]);
    mocks.runSandboxCommand
      .mockResolvedValueOnce({ exitCode: 0, output: "" })
      .mockResolvedValueOnce({ exitCode: 1, output: "" });

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toMatchObject({
        code: "content_sync_folder_invalid",
        message: expect.stringContaining("not found"),
      });
    }
    expect(mocks.runSandboxCommand).toHaveBeenNthCalledWith(
      2,
      "sbx-1",
      "git",
      ["ls-files", "--error-unmatch", "--", "locales"],
      { output: "stdout" },
    );
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("returns content_sync_pull_failed when some source uploads fail", async () => {
    mocks.selectLimit.mockResolvedValue([repository()]);
    mocks.runSandboxCommand.mockResolvedValue({
      exitCode: 0,
      output: "locales/en.json\0",
    });
    mocks.uploadRepositorySourceFilesFromSandbox.mockResolvedValue([
      { outcome: "uploaded" },
      { outcome: "failed" },
    ]);

    const result = await runSync();

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toMatchObject({
        code: "content_sync_pull_failed",
        message: expect.stringContaining("failed to import"),
      });
    }
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("stops the sandbox after a successful pull with push soft-skipped", async () => {
    mocks.selectLimit.mockResolvedValue([repository()]);
    mocks.runSandboxCommand.mockResolvedValue({
      exitCode: 0,
      output: "locales/en.json\0",
    });
    mocks.uploadRepositorySourceFilesFromSandbox.mockResolvedValue([
      { outcome: "uploaded" },
      { outcome: "skipped" },
    ]);

    const result = await runSync();

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual({
        pulled: { uploaded: 1, skipped: 1, failed: 0 },
        pushed: { written: 0 },
      });
    }
    expect(mocks.canPushToGitHubRepository).toHaveBeenCalled();
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("soft-no-ops push when githubInstallationId is not a finite number", async () => {
    const result = await pullThenPush({
      repositoryOverrides: { githubInstallationId: "not-a-number" },
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({ written: 0 });
    }
    expect(mocks.canPushToGitHubRepository).not.toHaveBeenCalled();
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).not.toHaveBeenCalled();
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("soft-no-ops push when the project has no target locales", async () => {
    const result = await pullThenPush({ targetLocales: [] });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({ written: 0 });
    }
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).not.toHaveBeenCalled();
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("soft-no-ops push when no translation candidates are ready", async () => {
    const result = await pullThenPush({
      prefilled: { translatedKeyCount: 0, prefilled: {} },
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({ written: 0 });
    }
    expect(mocks.hasDiffAgainstBase).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).not.toHaveBeenCalled();
  });

  it("soft-no-ops push when the sandbox has no diff against the base", async () => {
    const result = await pullThenPush({ hasDiff: false });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({ written: 0 });
    }
    expect(mocks.hasDiffAgainstBase).toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).not.toHaveBeenCalled();
  });

  it("creates a translations pull request when push candidates differ from base", async () => {
    const result = await pullThenPush({
      pullRequestUrl: "https://github.com/acme/web/pull/42",
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({
        written: 1,
        pullRequestUrl: "https://github.com/acme/web/pull/42",
      });
    }
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        sandboxId: "sbx-1",
        repositoryFullName: "acme/web",
        branchName: "content-sync/run-1",
      }),
    );
    expect(mocks.disposeGithubRepositoryAutomationSandbox).toHaveBeenCalledWith("sbx-1");
  });

  it("reports nothing sent when the open pull request already had the files", async () => {
    mocks.commitPushAndCreatePullTranslationsPullRequest.mockResolvedValue({
      pullRequestUrl: "https://github.com/acme/web/pull/9",
      pushed: false,
    });
    mocks.selectLimit
      .mockResolvedValueOnce([repository()])
      .mockResolvedValueOnce([{ targetLocales: ["fr"] }]);
    mocks.selectWhere.mockResolvedValue([{ sourcePath: "github/acme/web/en.json" }]);
    mocks.runSandboxCommand.mockResolvedValue({ exitCode: 0, output: "locales/en.json\0" });
    mocks.uploadRepositorySourceFilesFromSandbox.mockResolvedValue([{ outcome: "uploaded" }]);
    mocks.canPushToGitHubRepository.mockResolvedValue({ canPush: true });
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      translatedKeyCount: 1,
      prefilled: { greeting: "Bonjour" },
    });
    mocks.hasDiffAgainstBase.mockResolvedValue(true);

    const result = await runSync(syncConfig, "sync-1");

    expect(isOk(result) && result.value.pushed).toEqual({
      written: 0,
      pullRequestUrl: "https://github.com/acme/web/pull/9",
    });
  });

  it("reuses the caller's pull request branch across runs", async () => {
    await pullThenPush({ pullRequestBranchKey: "sync-1" });

    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({ branchName: "content-sync/sync-1", reuseBranch: true }),
    );
  });

  it("pushes generated Excel workbooks only for locales with ready translations", async () => {
    const workbook = Buffer.from("PK\x03\x04xlsx");
    mocks.loadProjectOfficeTranslationDownload.mockImplementation(
      async (input: { targetLocale: string }) => ({
        ok: true,
        value: {
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          content: workbook,
          extension: ".xlsx",
          translatedKeyCount: input.targetLocale === "fr" ? 2 : 0,
        },
      }),
    );

    const result = await pullThenPush({
      targetLocales: ["fr", "de"],
      sourceFiles: [{ sourcePath: "github/acme/web/strings.xlsx" }],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toMatchObject({ written: 1 });
    }
    expect(mocks.loadProjectOfficeTranslationDownload).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      sourcePath: "github/acme/web/strings.xlsx",
      targetLocale: "fr",
    });
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        candidates: [
          expect.objectContaining({ targetPath: "locales/strings-fr.xlsx", content: workbook }),
        ],
      }),
    );
  });

  it("skips Excel exports that fail to generate instead of falling back to JSON", async () => {
    mocks.loadProjectOfficeTranslationDownload.mockResolvedValue({
      ok: false,
      error: { code: "invalid_xlsx" },
    });

    const result = await pullThenPush({
      targetLocales: ["fr"],
      sourceFiles: [{ sourcePath: "github/acme/web/strings.xlsx" }],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({ written: 0 });
    }
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).not.toHaveBeenCalled();
  });

  it("pushes legacy .xls sources as generated .xlsx workbooks", async () => {
    const workbook = Buffer.from("PK\x03\x04xlsx");
    mocks.loadProjectOfficeTranslationDownload.mockResolvedValue({
      ok: true,
      value: {
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        content: workbook,
        extension: ".xlsx",
        translatedKeyCount: 1,
      },
    });

    const result = await pullThenPush({
      targetLocales: ["fr"],
      sourceFiles: [{ sourcePath: "github/acme/web/strings.xls" }],
    });

    expect(isOk(result)).toBe(true);
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        candidates: [
          expect.objectContaining({ targetPath: "locales/strings-fr.xlsx", content: workbook }),
        ],
      }),
    );
  });

  it("pushes reconstructed HTML only for locales with ready translations", async () => {
    const html = Buffer.from("<td>&nbsp;</td><p>Bienvenue</p>");
    mocks.loadProjectHtmlTranslationDownload.mockImplementation(
      async (input: { targetLocale: string }) => ({
        ok: true,
        value: {
          contentType: "text/html",
          content: html,
          extension: ".html",
          translatedKeyCount: input.targetLocale === "fr" ? 1 : 0,
        },
      }),
    );

    const result = await pullThenPush({
      targetLocales: ["fr", "de"],
      sourceFiles: [{ sourcePath: "github/acme/web/welcome.html" }],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toMatchObject({ written: 1 });
    }
    expect(mocks.loadProjectHtmlTranslationDownload).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      sourcePath: "github/acme/web/welcome.html",
      targetLocale: "fr",
    });
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        candidates: [
          expect.objectContaining({ targetPath: "locales/welcome-fr.html", content: html }),
        ],
      }),
    );
  });

  it("skips HTML exports that fail to generate instead of falling back to JSON", async () => {
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue({
      ok: false,
      error: { code: "html_export_failed" },
    });

    const result = await pullThenPush({
      targetLocales: ["fr"],
      sourceFiles: [{ sourcePath: "github/acme/web/welcome.html" }],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.pushed).toEqual({ written: 0 });
    }
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.commitPushAndCreatePullTranslationsPullRequest).not.toHaveBeenCalled();
  });
  it("stores only changed files and starts the per-sync workflows once they are stored", async () => {
    const result = await pullThenPush({ canPush: false });

    expect(isOk(result)).toBe(true);
    expect(mocks.uploadRepositorySourceFilesFromSandbox).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowRunId: RUN_ID,
        uploadSurface: "content_sync",
        skipUnchanged: "content",
      }),
    );
    expect(mocks.dispatchSourceBatchWhenSyncStored).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchSourceBatchWhenSyncStored).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORG_ID, projectId: PROJECT_ID, runId: RUN_ID }),
    );
    expect(mocks.enqueueSourceFileIngestAfterUpload).not.toHaveBeenCalled();
  });

  it("queues an unchanged file's read again when it never finished, and starts no batch", async () => {
    mocks.selectLimit.mockResolvedValueOnce([repository()]);
    mocks.runSandboxCommand.mockResolvedValue({ exitCode: 0, output: "locales/en.json\0" });
    mocks.uploadRepositorySourceFilesFromSandbox.mockResolvedValue([
      {
        path: "github/acme/web/en.json",
        outcome: "skipped",
        reason: "unchanged",
        sourceFileVersionId: "version-1",
        storedFileId: "file-1",
      },
      { path: "github/acme/web/notes.txt", outcome: "skipped", reason: "outside_provider_folder" },
    ]);
    // The lookup of versions whose read is still pending or failed.
    mocks.selectWhere.mockResolvedValue([{ id: "version-1" }]);

    const result = await runSync();

    expect(isOk(result)).toBe(true);
    expect(mocks.enqueueSourceFileIngestAfterUpload).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueSourceFileIngestAfterUpload).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      storedFileId: "file-1",
      sourceFileVersionId: "version-1",
      sourcePath: "github/acme/web/en.json",
    });
    // Nothing new was stored, so there is no batch to start.
    expect(mocks.dispatchSourceBatchWhenSyncStored).not.toHaveBeenCalled();
  });
});
