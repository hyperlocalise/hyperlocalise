import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { err, isErr, isOk, ok, type Result } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  projectRows: vi.fn(),
  reportRows: vi.fn(),
  markReportsShown: vi.fn(async (_condition: unknown) => undefined),
  dispatchSourceBatchWhenSyncStored: vi.fn(async (..._args: unknown[]) => undefined),
  deliverGitLabTranslations: vi.fn(),
  createGitLabContentSyncWriter: vi.fn(),
  storeRepositorySourceFile: vi.fn(),
  findUnchangedRepositorySourceFile: vi.fn(),
  waitForSourceFileVersionIngest: vi.fn(),
  enqueueSourceFileIngestAfterUpload: vi.fn(),
  settleUnchangedSourceFile: vi.fn(),
  hideKeysMissingFromSync: vi.fn(),
  syncedFileRows: vi.fn(),
  versionRows: vi.fn(),
  unhideKeysSyncHid: vi.fn(),
  resolveGitLabAccess: vi.fn(),
  getGitLabProject: vi.fn(),
  createGitLabContentSyncReader: vi.fn(),
  importExistingRepositoryTranslations: vi.fn(),
}));

vi.mock("@/lib/database/client", () => {
  const tables = {
    projects: {
      id: "id",
      organizationId: "organizationId",
    },
    repositorySourceFileVersions: {
      id: "id",
      syncReport: "syncReport",
      uploadSurface: "uploadSurface",
      ingestState: "ingestState",
      ingestWorkflowRunId: "ingestWorkflowRunId",
      repositorySourceFileId: "repositorySourceFileId",
    },
    repositorySourceFiles: {
      id: "id",
      organizationId: "organizationId",
      projectId: "projectId",
      sourcePath: "sourcePath",
      branchName: "branchName",
      reconciledSourceFileVersionId: "reconciledSourceFileVersionId",
    },
  };
  // Each table answers from its own mock: `.limit()` for single rows, awaited for lists.
  const answer = (rows: () => unknown[], single: () => unknown[]) =>
    Object.assign(Promise.resolve(rows()), { limit: () => Promise.resolve(single()) });
  const from = (table: unknown) => {
    if (table === tables.projects) {
      return { where: () => answer(mocks.projectRows, mocks.projectRows) };
    }
    if (table === tables.repositorySourceFileVersions) {
      return { where: () => answer(mocks.reportRows, mocks.versionRows) };
    }
    return {
      innerJoin: () => ({ where: () => answer(mocks.syncedFileRows, mocks.syncedFileRows) }),
    };
  };
  // The only write is the "report shown" marker; the test reads which versions it marked.
  const update = () => ({
    set: () => ({ where: (condition: unknown) => mocks.markReportsShown(condition) }),
  });
  // Hide and unhide run in a transaction tagged for the change log; the tag is a no-op here.
  const transaction = (write: (tx: unknown) => unknown) =>
    write({ execute: async () => ({ rows: [] }) });
  return { db: { select: () => ({ from }), update, transaction }, schema: tables };
});
vi.mock("@/lib/file-storage/upload-repository-source-files", () => ({
  storeRepositorySourceFile: (...args: unknown[]) => mocks.storeRepositorySourceFile(...args),
  findUnchangedRepositorySourceFile: (...args: unknown[]) =>
    mocks.findUnchangedRepositorySourceFile(...args),
}));
vi.mock("@/lib/projects/files/source-file-ingest", () => ({
  enqueueSourceFileIngestAfterUpload: (...args: unknown[]) =>
    mocks.enqueueSourceFileIngestAfterUpload(...args),
}));
vi.mock("@/lib/projects/files/settle-unchanged-source-file", () => ({
  settleUnchangedSourceFile: (...args: unknown[]) => mocks.settleUnchangedSourceFile(...args),
}));
vi.mock("@/lib/projects/files/hide-keys-missing-from-sync", () => ({
  hideKeysMissingFromSync: (...args: unknown[]) => mocks.hideKeysMissingFromSync(...args),
  unhideKeysSyncHid: (...args: unknown[]) => mocks.unhideKeysSyncHid(...args),
}));
vi.mock("@/lib/visual-workflows/dispatch/source-batch", () => ({
  dispatchSourceBatchWhenSyncStored: (...args: unknown[]) =>
    mocks.dispatchSourceBatchWhenSyncStored(...args),
}));
vi.mock("@/lib/intercom/wait-for-source-file-ingest", () => ({
  waitForSourceFileVersionIngest: (...args: unknown[]) =>
    mocks.waitForSourceFileVersionIngest(...args),
}));
vi.mock("@/lib/gitlab/access", () => ({
  resolveGitLabAccess: (...args: unknown[]) => mocks.resolveGitLabAccess(...args),
}));
vi.mock("@/lib/gitlab/client", () => ({
  getGitLabProject: (...args: unknown[]) => mocks.getGitLabProject(...args),
}));
vi.mock("@/lib/gitlab/content-sync-reader", () => ({
  createGitLabContentSyncReader: (...args: unknown[]) =>
    mocks.createGitLabContentSyncReader(...args),
}));
vi.mock("@/lib/gitlab/content-sync-writer", () => ({
  createGitLabContentSyncWriter: (...args: unknown[]) =>
    mocks.createGitLabContentSyncWriter(...args),
}));
vi.mock("./import-existing-repository-translations", () => ({
  importExistingRepositoryTranslations: (...args: unknown[]) =>
    mocks.importExistingRepositoryTranslations(...args),
}));
vi.mock("@/workflows/adapters", () => ({
  createTranslationFileImportQueue: () => ({ enqueue: vi.fn() }),
}));
vi.mock("./deliver-gitlab-translations", () => ({
  deliverGitLabTranslations: (...args: unknown[]) => mocks.deliverGitLabTranslations(...args),
}));
vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return { createLogger: () => createTestLogger() };
});

import type {
  ContentSyncProviderError,
  ContentSyncRepositoryFile,
  ContentSyncRepositoryReader,
} from "./content-sync-provider";
import type { ContentSyncConfig } from "./content-sync-types";
import { executeGitLabContentSync } from "./execute-gitlab-content-sync";

const syncConfig: ContentSyncConfig = {
  provider: "gitlab",
  connectionId: "42",
  resourceKey: "acme/web",
  providerFolder: "locales",
  projectFolder: "gitlab/acme/web",
  pathTemplate: "{{locale}}.json",
};

const files = new Map<string, string>([
  ["locales/en.json", '{"title":"Home"}'],
  ["locales/fr.json", '{"title":"Accueil"}'],
  ["locales/es.json", '{"title":"Inicio"}'],
  ["locales/README.md", "# Locales"],
  ["locales/en.txt", "notes"],
]);

type Reader = {
  [K in keyof ContentSyncRepositoryReader]: ReturnType<
    typeof vi.fn<ContentSyncRepositoryReader[K]>
  >;
};

function fakeReader(overrides: Partial<ContentSyncRepositoryReader> = {}): Reader {
  const reader: Reader = {
    resolveBranchHead: vi.fn<ContentSyncRepositoryReader["resolveBranchHead"]>(async ({ branch }) =>
      ok({ branch: branch || "main", commitSha: "abc" }),
    ),
    listFiles: vi.fn<ContentSyncRepositoryReader["listFiles"]>(async () =>
      ok([...files.keys()].map((path) => ({ path, contentId: null }))),
    ),
    readFile: vi.fn<ContentSyncRepositoryReader["readFile"]>(async ({ path }) =>
      ok(Buffer.from(files.get(path) ?? "", "utf8")),
    ),
    listCommitPaths: vi.fn<ContentSyncRepositoryReader["listCommitPaths"]>(async () => ok([])),
  };
  for (const [name, override] of Object.entries(overrides)) {
    reader[name as keyof Reader].mockImplementation(override as never);
  }
  return reader;
}

function run(reader: ContentSyncRepositoryReader | undefined, config = syncConfig) {
  return executeGitLabContentSync({
    organizationId: "org-1",
    projectId: "project-1",
    automationId: "workflow-1",
    runId: "run-1",
    syncConfig: config,
    reader,
  });
}

describe("executeGitLabContentSync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.projectRows.mockReturnValue([{ sourceLocale: "en-US", targetLocales: ["fr-FR"] }]);
    mocks.reportRows.mockReturnValue([]);
    mocks.storeRepositorySourceFile.mockImplementation(async (input: { sourcePath: string }) => ({
      path: input.sourcePath,
      outcome: "uploaded",
      fileId: "file-1",
      sourceFileVersionId: `version:${input.sourcePath}`,
    }));
    mocks.findUnchangedRepositorySourceFile.mockResolvedValue(null);
    mocks.waitForSourceFileVersionIngest.mockResolvedValue("ingested");
    mocks.syncedFileRows.mockReturnValue([]);
    mocks.hideKeysMissingFromSync.mockResolvedValue([]);
    mocks.settleUnchangedSourceFile.mockResolvedValue([]);
    mocks.unhideKeysSyncHid.mockResolvedValue(undefined);
    mocks.versionRows.mockReturnValue([]);
    mocks.enqueueSourceFileIngestAfterUpload.mockResolvedValue({ workflowRunIds: ["wf-retry"] });
  });

  it("imports only the source locale's matching files and waits for their ingest", async () => {
    const reader = fakeReader();
    mocks.reportRows.mockReturnValue([
      {
        id: "version:gitlab/acme/web/en.json",
        syncReport: { missingKeys: ["old"] },
      },
    ]);

    const result = await run(reader);

    expect(isOk(result) && result.value).toEqual({
      pulled: {
        uploaded: 1,
        skipped: 0,
        failed: 0,
        unmatched: 3,
        translationFiles: 1,
        commitSha: "abc",
        files: [{ path: "gitlab/acme/web/en.json", clashes: [], missingKeys: ["old"] }],
      },
      pushed: { written: 0 },
    });
    const { readFile } = reader;
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(readFile).toHaveBeenCalledWith({ commitSha: "abc", path: "locales/en.json" });
    expect(mocks.storeRepositorySourceFile).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "project-1",
      sourcePath: "gitlab/acme/web/en.json",
      content: Buffer.from('{"title":"Home"}', "utf8"),
      contentId: null,
      commitSha: "abc",
      workflowRunId: "run-1",
      uploadSurface: "gitlab_content_sync",
      skipUnchanged: "content",
    });
    expect(mocks.waitForSourceFileVersionIngest).toHaveBeenCalledWith({
      organizationId: "org-1",
      sourceFileVersionId: "version:gitlab/acme/web/en.json",
      timeoutMs: 120_000,
    });
    // The files are read, so workflows that run once per sync start, for this run's files.
    expect(mocks.dispatchSourceBatchWhenSyncStored).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "project-1",
      runId: "run-1",
      waitTimeoutMs: 0,
    });
  });

  it("imports the repository's existing language files when the sync asks, matched to their source", async () => {
    mocks.importExistingRepositoryTranslations.mockResolvedValue({
      queued: 1,
      skipped: 0,
      failed: 0,
    });

    const result = await run(fakeReader(), {
      ...syncConfig,
      importExistingTranslations: true,
    });

    expect(mocks.importExistingRepositoryTranslations).toHaveBeenCalledWith(
      expect.objectContaining({
        commitSha: "abc",
        status: "needs_review",
        uploadSurface: "gitlab_content_sync",
        files: [
          {
            repositoryPath: "locales/fr.json",
            sourcePath: "gitlab/acme/web/en.json",
            locale: "fr-FR",
          },
        ],
      }),
    );
    expect(isOk(result) && result.value.pulled.existingTranslations).toEqual({
      queued: 1,
      skipped: 0,
      failed: 0,
    });
  });

  it("leaves the repository's language files alone unless the sync asks", async () => {
    await run(fakeReader());
    expect(mocks.importExistingRepositoryTranslations).not.toHaveBeenCalled();
  });

  it("waits for an unchanged file's earlier ingest too, queueing it again when it stalled", async () => {
    const skipped = {
      path: "gitlab/acme/web/en.json",
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: "version:old",
      storedFileId: "stored:old",
    };
    const versionRow = (ingestState: string, ingestWorkflowRunId: string | null = "wf-old") => [
      { ingestState, ingestWorkflowRunId, repositorySourceFileId: "file:en" },
    ];
    mocks.storeRepositorySourceFile.mockResolvedValueOnce(skipped);
    mocks.versionRows.mockReturnValueOnce(versionRow("ingested"));
    const unchanged = await run(fakeReader());
    expect(isOk(unchanged) && unchanged.value.pulled).toMatchObject({
      uploaded: 0,
      skipped: 1,
      files: [],
    });
    expect(mocks.storeRepositorySourceFile).toHaveBeenCalledWith(
      expect.objectContaining({ skipUnchanged: "content" }),
    );
    expect(mocks.waitForSourceFileVersionIngest).toHaveBeenCalledWith(
      expect.objectContaining({ sourceFileVersionId: "version:old" }),
    );
    expect(mocks.enqueueSourceFileIngestAfterUpload).not.toHaveBeenCalled();
    // Keys an earlier run hid while the repository lacked the file come back without an ingest.
    expect(mocks.unhideKeysSyncHid).toHaveBeenCalledWith(expect.anything(), {
      repositorySourceFileId: "file:en",
      sourceFileVersionId: "version:old",
    });

    // A failed ingest is queued again; the waiter runs once a run has claimed the version.
    mocks.storeRepositorySourceFile.mockResolvedValueOnce(skipped);
    mocks.versionRows
      .mockReturnValueOnce(versionRow("failed"))
      .mockReturnValueOnce(versionRow("failed"))
      .mockReturnValueOnce(versionRow("ingesting", "wf-other"));
    const retried = await run(fakeReader());
    expect(isOk(retried)).toBe(true);
    expect(mocks.enqueueSourceFileIngestAfterUpload).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "project-1",
      storedFileId: "stored:old",
      sourceFileVersionId: "version:old",
      sourcePath: "gitlab/acme/web/en.json",
    });
    expect(mocks.waitForSourceFileVersionIngest).toHaveBeenCalledTimes(2);

    // A queued run that fails at once is seen by its run id, not mistaken for a stall.
    mocks.storeRepositorySourceFile.mockResolvedValueOnce(skipped);
    mocks.versionRows
      .mockReturnValueOnce(versionRow("pending", null))
      .mockReturnValueOnce(versionRow("failed", "wf-retry"));
    mocks.waitForSourceFileVersionIngest.mockResolvedValueOnce("failed");
    const failedFast = await run(fakeReader());
    expect(isErr(failedFast) && failedFast.error.message).toContain("failed. Check the file");

    mocks.storeRepositorySourceFile.mockResolvedValueOnce(skipped);
    mocks.versionRows.mockReturnValueOnce(versionRow("failed"));
    mocks.enqueueSourceFileIngestAfterUpload.mockRejectedValueOnce(new Error("queue down"));
    const notQueued = await run(fakeReader());
    expect(isErr(notQueued) && notQueued.error.message).toContain("could not be queued");

    mocks.waitForSourceFileVersionIngest.mockResolvedValueOnce("skipped");
    const superseded = await run(fakeReader());
    expect(isOk(superseded) && superseded.value.pulled).toMatchObject({ uploaded: 1 });
  });

  it("reads only the source files whose blob id changed, a few at once", async () => {
    // A representative repository: 40 source files, each with a French copy.
    const names = Array.from({ length: 40 }, (_, index) => `page-${index}.json`);
    const blobs = new Map<string, string>(names.map((name) => [`locales/en/${name}`, "v1"]));
    const config = { ...syncConfig, pathTemplate: "{{locale}}/*.json" };
    const listing = (): Result<ContentSyncRepositoryFile[], ContentSyncProviderError> =>
      ok(
        names.flatMap((name) => [
          {
            path: `locales/en/${name}`,
            contentId: `blob:${name}:${blobs.get(`locales/en/${name}`)}`,
          },
          { path: `locales/fr/${name}`, contentId: `blob:fr:${name}` },
        ]),
      );
    // What the project last stored, by project path: the blob id it recorded.
    const stored = new Map<string, string | null>();
    mocks.storeRepositorySourceFile.mockImplementation(
      async (input: { sourcePath: string; contentId: string | null }) => {
        stored.set(input.sourcePath, input.contentId);
        return {
          path: input.sourcePath,
          outcome: "uploaded",
          fileId: "file-1",
          sourceFileVersionId: `version:${input.sourcePath}`,
        };
      },
    );
    mocks.findUnchangedRepositorySourceFile.mockImplementation(
      async (input: { sourcePath: string; contentId: string; withContent: boolean }) =>
        stored.get(input.sourcePath) === input.contentId
          ? {
              result: {
                path: input.sourcePath,
                outcome: "skipped",
                reason: "unchanged",
                sourceFileVersionId: `version:${input.sourcePath}`,
                storedFileId: `stored:${input.sourcePath}`,
              },
              content: input.withContent ? Buffer.from("{}") : null,
            }
          : null,
    );
    mocks.versionRows.mockReturnValue([
      { ingestState: "ingested", ingestWorkflowRunId: "wf", repositorySourceFileId: "file" },
    ]);
    let inFlight = 0;
    let maxInFlight = 0;
    const reader = fakeReader({
      listFiles: async () => listing(),
      readFile: async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight -= 1;
        return ok(Buffer.from("{}"));
      },
    });

    const first = await run(reader, config);
    expect(isOk(first) && first.value.pulled).toMatchObject({ uploaded: 40, skipped: 0 });
    expect(reader.readFile).toHaveBeenCalledTimes(40);
    expect(maxInFlight).toBeGreaterThan(1);
    expect(maxInFlight).toBeLessThanOrEqual(6);

    // A no-op sync reads nothing from the provider.
    reader.readFile.mockClear();
    const noop = await run(reader, config);
    expect(isOk(noop) && noop.value.pulled).toMatchObject({ uploaded: 0, skipped: 40 });
    expect(reader.readFile).not.toHaveBeenCalled();

    // One changed file is the one file read.
    blobs.set("locales/en/page-7.json", "v2");
    reader.readFile.mockClear();
    const oneChange = await run(reader, config);
    expect(isOk(oneChange) && oneChange.value.pulled).toMatchObject({ uploaded: 1, skipped: 39 });
    expect(reader.readFile).toHaveBeenCalledTimes(1);
    expect(reader.readFile).toHaveBeenCalledWith({
      commitSha: "abc",
      path: "locales/en/page-7.json",
    });
  });

  it("hands delivery every source file, from the provider or the stored copy", async () => {
    const writer = {} as never;
    mocks.deliverGitLabTranslations.mockResolvedValue({ written: 0 });
    const reader = fakeReader({
      listFiles: async () =>
        ok([...files.keys()].map((path) => ({ path, contentId: `blob:${path}` }))),
    });
    mocks.findUnchangedRepositorySourceFile.mockResolvedValueOnce({
      result: {
        path: "gitlab/acme/web/en.json",
        outcome: "skipped",
        reason: "unchanged",
        sourceFileVersionId: "version:old",
        storedFileId: "stored:old",
      },
      content: Buffer.from('{"title":"Stored"}'),
    });
    mocks.versionRows.mockReturnValue([
      { ingestState: "ingested", ingestWorkflowRunId: "wf", repositorySourceFileId: "file" },
    ]);
    const result = await executeGitLabContentSync({
      organizationId: "org-1",
      projectId: "project-1",
      automationId: "workflow-1",
      runId: "run-1",
      syncConfig,
      reader,
      writer,
    });
    expect(isOk(result)).toBe(true);
    expect(reader.readFile).not.toHaveBeenCalled();
    expect(mocks.findUnchangedRepositorySourceFile).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: "blob:locales/en.json", withContent: true }),
    );
    expect(mocks.deliverGitLabTranslations).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceFiles: [
          {
            relativePath: "en.json",
            projectPath: "gitlab/acme/web/en.json",
            content: Buffer.from('{"title":"Stored"}'),
          },
        ],
      }),
    );
  });

  it("delivers approved translations after the pull, on one branch per sync", async () => {
    mocks.deliverGitLabTranslations.mockResolvedValue({
      written: 1,
      pullRequestUrl: "https://gitlab.com/acme/web/-/merge_requests/3",
      heldBack: 0,
      listsHeldBack: 0,
      unsupported: 0,
      unreadable: 0,
      conflicts: 0,
    });
    const writer = {
      commitFiles: vi.fn(),
      upsertReview: vi.fn(),
      findReview: vi.fn(),
      closeReview: vi.fn(),
      deleteBranch: vi.fn(),
    };

    const result = await executeGitLabContentSync({
      organizationId: "org-1",
      projectId: "project-1",
      automationId: "workflow-1",
      runId: "run-1",
      syncConfig,
      pullRequestBranchKey: "sync-9",
      reader: fakeReader(),
      writer,
    });

    expect(isOk(result) && result.value.pushed).toEqual({
      written: 1,
      pullRequestUrl: "https://gitlab.com/acme/web/-/merge_requests/3",
      heldBack: 0,
      listsHeldBack: 0,
      unsupported: 0,
      unreadable: 0,
      conflicts: 0,
    });
    expect(mocks.deliverGitLabTranslations).toHaveBeenCalledWith(
      expect.objectContaining({
        writer,
        branchName: "hyperlocalise/translations-sync-9",
        head: { branch: "main", commitSha: "abc" },
        targetLocales: ["fr-FR"],
        // The source's own code is remembered too, for naming new files.
        localeCodes: new Map([
          ["fr-FR", "fr"],
          ["en-US", "en"],
        ]),
        repositoryPaths: new Set(files.keys()),
        sourceFiles: [
          {
            relativePath: "en.json",
            projectPath: "gitlab/acme/web/en.json",
            content: Buffer.from('{"title":"Home"}', "utf8"),
          },
        ],
      }),
    );
  });

  it("keeps a run whose delivery was refused, with the pull's report and the reason", async () => {
    mocks.deliverGitLabTranslations.mockResolvedValue({
      written: 0,
      heldBack: 0,
      listsHeldBack: 0,
      unsupported: 0,
      unreadable: 0,
      conflicts: 0,
      error: { code: "content_sync_connection_required", message: "refused" },
    });
    const result = await executeGitLabContentSync({
      organizationId: "org-1",
      projectId: "project-1",
      automationId: "workflow-1",
      runId: "run-1",
      syncConfig,
      reader: fakeReader(),
      writer: {
        commitFiles: vi.fn(),
        upsertReview: vi.fn(),
        findReview: vi.fn(),
        closeReview: vi.fn(),
        deleteBranch: vi.fn(),
      },
    });
    expect(isOk(result) && result.value.pulled.uploaded).toBe(1);
    expect(isOk(result) && result.value.pushed.error).toEqual({
      code: "content_sync_connection_required",
      message: "refused",
    });
  });

  it("keeps a run whose delivery threw, with a generic reason", async () => {
    mocks.deliverGitLabTranslations.mockRejectedValue(new Error("database gone"));
    const result = await executeGitLabContentSync({
      organizationId: "org-1",
      projectId: "project-1",
      automationId: "workflow-1",
      runId: "run-1",
      syncConfig,
      reader: fakeReader(),
      writer: {
        commitFiles: vi.fn(),
        upsertReview: vi.fn(),
        findReview: vi.fn(),
        closeReview: vi.fn(),
        deleteBranch: vi.fn(),
      },
    });
    expect(isOk(result) && result.value.pushed.error?.code).toBe("content_sync_push_failed");
  });

  it("imports only the exact-code file when two source files differ only by their code", async () => {
    files.set("locales/en-US.json", '{"title":"Home US"}');
    try {
      const result = await run(fakeReader());
      // README.md, en.txt and es.json were unmatched already; en.json joins them.
      expect(isOk(result) && result.value.pulled).toMatchObject({ uploaded: 1, unmatched: 4 });
      expect(mocks.storeRepositorySourceFile).toHaveBeenCalledTimes(1);
      expect(mocks.storeRepositorySourceFile).toHaveBeenCalledWith(
        expect.objectContaining({ sourcePath: "gitlab/acme/web/en-US.json" }),
      );
    } finally {
      files.delete("locales/en-US.json");
    }
  });

  it("does not repeat the stored report of an unchanged file it skipped", async () => {
    mocks.storeRepositorySourceFile.mockResolvedValue({
      path: "gitlab/acme/web/en.json",
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: "version:old",
      storedFileId: "stored:old",
    });
    mocks.versionRows.mockReturnValue([
      { ingestState: "ingested", ingestWorkflowRunId: "wf-old", repositorySourceFileId: "file:en" },
    ]);
    mocks.reportRows.mockReturnValue([
      { id: "version:old", syncReport: { missingKeys: ["old"], reportedRunId: "run-0" } },
    ]);

    const result = await run(fakeReader());

    // The stored report was shown by the run that imported the file.
    expect(isOk(result) && result.value.pulled.files).toEqual([]);
    expect(mocks.markReportsShown).not.toHaveBeenCalled();
  });

  it("shows an unchanged file's report once when the run that imported it never showed it", async () => {
    mocks.storeRepositorySourceFile.mockResolvedValue({
      path: "gitlab/acme/web/en.json",
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: "version:old",
      storedFileId: "stored:old",
    });
    mocks.versionRows.mockReturnValue([
      { ingestState: "ingested", ingestWorkflowRunId: "wf-old", repositorySourceFileId: "file:en" },
    ]);
    // No reportedRunId: the earlier run failed on another file after this one was ingested.
    mocks.reportRows.mockReturnValue([{ id: "version:old", syncReport: { missingKeys: ["old"] } }]);

    const result = await run(fakeReader());

    expect(isOk(result) && result.value.pulled.files).toEqual([
      { path: "gitlab/acme/web/en.json", clashes: [], missingKeys: ["old"] },
    ]);
    expect(mocks.markReportsShown).toHaveBeenCalledTimes(1);
  });

  it("reports an imported file's clashes and passes the setting to delivery", async () => {
    mocks.projectRows.mockReturnValue([
      { sourceLocale: "en-US", targetLocales: ["fr-FR"], sourceTextEditable: true },
    ]);
    mocks.reportRows.mockReturnValue([
      {
        id: "version:gitlab/acme/web/en.json",
        syncReport: { clashes: [{ key: "title", fileText: "Start" }], missingKeys: [] },
      },
    ]);
    mocks.deliverGitLabTranslations.mockResolvedValue({ written: 0 });

    const result = await executeGitLabContentSync({
      organizationId: "org-1",
      projectId: "project-1",
      automationId: "workflow-1",
      runId: "run-1",
      syncConfig,
      reader: fakeReader(),
      writer: {
        commitFiles: vi.fn(),
        upsertReview: vi.fn(),
        findReview: vi.fn(),
        closeReview: vi.fn(),
        deleteBranch: vi.fn(),
      },
    });

    expect(isOk(result) && result.value.pulled.files).toEqual([
      { path: "gitlab/acme/web/en.json", clashes: ["title"], missingKeys: [] },
    ]);
    expect(mocks.settleUnchangedSourceFile).not.toHaveBeenCalled();
    expect(mocks.deliverGitLabTranslations).toHaveBeenCalledWith(
      expect.objectContaining({ sourceTextEditable: true }),
    );
  });

  it("settles an unchanged file and reports its clashes on every run", async () => {
    mocks.storeRepositorySourceFile.mockResolvedValue({
      path: "gitlab/acme/web/en.json",
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: "version:old",
      storedFileId: "stored:old",
    });
    mocks.versionRows.mockReturnValue([
      { ingestState: "ingested", ingestWorkflowRunId: "wf-old", repositorySourceFileId: "file:en" },
    ]);
    // Its hidden keys were shown already; a clash is not shown once and dropped.
    mocks.reportRows.mockReturnValue([
      {
        id: "version:old",
        syncReport: {
          clashes: [{ key: "title", fileText: "Start" }],
          missingKeys: ["old"],
          reportedRunId: "run-0",
        },
      },
    ]);
    mocks.settleUnchangedSourceFile.mockResolvedValue([{ key: "title", fileText: "Start" }]);

    const result = await run(fakeReader());

    expect(mocks.settleUnchangedSourceFile).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "project-1",
      sourcePath: "gitlab/acme/web/en.json",
    });
    expect(isOk(result) && result.value.pulled.files).toEqual([
      { path: "gitlab/acme/web/en.json", clashes: ["title"], missingKeys: [] },
    ]);
  });

  it("drops a clash the settle found settled", async () => {
    mocks.storeRepositorySourceFile.mockResolvedValue({
      path: "gitlab/acme/web/en.json",
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: "version:old",
      storedFileId: "stored:old",
    });
    mocks.versionRows.mockReturnValue([
      { ingestState: "ingested", ingestWorkflowRunId: "wf-old", repositorySourceFileId: "file:en" },
    ]);
    mocks.reportRows.mockReturnValue([
      {
        id: "version:old",
        syncReport: {
          clashes: [{ key: "title", fileText: "Start" }],
          missingKeys: [],
          reportedRunId: "run-0",
        },
      },
    ]);
    mocks.settleUnchangedSourceFile.mockResolvedValue([]);

    const result = await run(fakeReader());

    expect(isOk(result) && result.value.pulled.files).toEqual([]);
  });

  it("hides the keys of synced files the repository no longer has, and only this sync's", async () => {
    mocks.syncedFileRows.mockReturnValue([
      { id: "file:en", sourcePath: "gitlab/acme/web/web-en.json" },
      { id: "file:old", sourcePath: "gitlab/acme/web/old-en.json" },
      // Another sync's file under the same project folder, outside this template.
      { id: "file:other", sourcePath: "gitlab/acme/web/admin/en.json" },
      // A translation file is delivery's, never hidden.
      { id: "file:fr", sourcePath: "gitlab/acme/web/old-fr.json" },
    ]);
    mocks.hideKeysMissingFromSync.mockResolvedValue(["a", "b"]);

    const result = await run(
      fakeReader({
        listFiles: async () => ok([{ path: "locales/web-en.json", contentId: null }]),
      }),
      { ...syncConfig, pathTemplate: "*-{{locale}}.json" },
    );

    expect(mocks.hideKeysMissingFromSync).toHaveBeenCalledTimes(1);
    expect(mocks.hideKeysMissingFromSync).toHaveBeenCalledWith(expect.anything(), {
      organizationId: "org-1",
      projectId: "project-1",
      repositorySourceFileId: "file:old",
    });
    expect(isOk(result) && result.value.pulled.files).toEqual([
      { path: "gitlab/acme/web/old-en.json", clashes: [], missingKeys: ["a", "b"] },
    ]);
  });

  it("stores a count when a dropped file hid more keys than the report keeps", async () => {
    const missingKeys = Array.from({ length: 201 }, (_, index) => `key-${index}`);
    mocks.syncedFileRows.mockReturnValue([
      { id: "file:old", sourcePath: "gitlab/acme/web/old-en.json" },
    ]);
    mocks.hideKeysMissingFromSync.mockResolvedValue(missingKeys);

    const result = await run(
      fakeReader({
        listFiles: async () => ok([{ path: "locales/web-en.json", contentId: null }]),
      }),
      { ...syncConfig, pathTemplate: "*-{{locale}}.json" },
    );

    expect(isOk(result) && result.value.pulled.files).toEqual([
      {
        path: "gitlab/acme/web/old-en.json",
        missingKeys: missingKeys.slice(0, 200),
        missingKeyCount: 201,
        clashes: [],
      },
    ]);
  });

  it("fails the run when a file can't be read, stored or parsed", async () => {
    const unreadable = await run(
      fakeReader({
        readFile: async () => err({ code: "content_sync_provider_failed", message: "down" }),
      }),
    );
    expect(isErr(unreadable) && unreadable.error).toMatchObject({
      code: "content_sync_pull_failed",
      message: expect.stringContaining("locales/en.json (could not be read"),
    });

    mocks.waitForSourceFileVersionIngest.mockResolvedValueOnce("failed");
    const unparsed = await run(fakeReader());
    expect(isErr(unparsed) && unparsed.error).toEqual({
      code: "content_sync_pull_failed",
      message: "Importing gitlab/acme/web/en.json failed. Check the file in Files.",
    });
  });

  it("reports a missing provider folder, path template and source locale", async () => {
    const emptyFolder = await run(fakeReader({ listFiles: async () => ok([]) }));
    expect(isErr(emptyFolder) && emptyFolder.error.code).toBe("content_sync_folder_invalid");

    const noTemplate = await run(fakeReader(), { ...syncConfig, pathTemplate: "" });
    expect(isErr(noTemplate) && noTemplate.error.code).toBe("content_sync_path_template_required");

    const noMatch = await run(fakeReader(), { ...syncConfig, pathTemplate: "app-{{locale}}.json" });
    expect(isErr(noMatch) && noMatch.error).toMatchObject({
      code: "content_sync_no_source_files",
      message: expect.stringContaining("en-US"),
    });

    mocks.projectRows.mockReturnValue([{ sourceLocale: null, targetLocales: [] }]);
    const noLocale = await run(fakeReader());
    expect(isErr(noLocale) && noLocale.error.code).toBe("content_sync_source_locale_required");
  });

  it("reads through the workspace's server and checks the path still names the chosen project", async () => {
    mocks.resolveGitLabAccess.mockResolvedValue(
      ok({ accessToken: "t", baseUrl: "http://localhost:8929" }),
    );
    mocks.getGitLabProject.mockResolvedValue(ok({ id: 43, pathWithNamespace: "acme/web" }));

    const other = await run(undefined);
    expect(isErr(other) && other.error).toMatchObject({
      code: "content_sync_connection_required",
      message: expect.stringContaining("not the one chosen"),
    });
    expect(mocks.createGitLabContentSyncReader).not.toHaveBeenCalled();

    mocks.getGitLabProject.mockResolvedValue(ok({ id: 42, pathWithNamespace: "acme/web" }));
    mocks.createGitLabContentSyncReader.mockReturnValue(fakeReader());
    const same = await run(undefined);
    expect(isOk(same)).toBe(true);
    expect(mocks.createGitLabContentSyncReader).toHaveBeenCalledWith({
      access: { accessToken: "t", baseUrl: "http://localhost:8929" },
      pathWithNamespace: "acme/web",
    });

    mocks.resolveGitLabAccess.mockResolvedValue(
      err({ code: "gitlab_not_connected" as const, message: "no" }),
    );
    const disconnected = await run(undefined);
    expect(isErr(disconnected) && disconnected.error.code).toBe("content_sync_connection_required");

    // A sync names its connection; one that was removed is reported, not replaced by another.
    mocks.resolveGitLabAccess.mockResolvedValue(
      err({ code: "gitlab_connection_removed" as const, message: "gone" }),
    );
    const removed = await run(undefined);
    expect(isErr(removed) && removed.error).toMatchObject({
      code: "content_sync_connection_required",
      message: expect.stringContaining("removed in Integrations"),
    });
    expect(mocks.resolveGitLabAccess).toHaveBeenLastCalledWith({
      localOrganizationId: expect.any(String),
      connectionId: undefined,
    });
  });

  it("runs with the connection the sync names, not the workspace's default", async () => {
    mocks.resolveGitLabAccess.mockResolvedValue(
      ok({ accessToken: "t", baseUrl: "http://localhost:8929" }),
    );
    mocks.getGitLabProject.mockResolvedValue(ok({ id: 42, pathWithNamespace: "acme/web" }));
    mocks.createGitLabContentSyncReader.mockReturnValue(fakeReader());
    const gitlabConnectionId = "33333333-3333-4333-8333-333333333333";

    const result = await run(undefined, { ...syncConfig, gitlabConnectionId });

    expect(isOk(result)).toBe(true);
    expect(mocks.resolveGitLabAccess).toHaveBeenLastCalledWith({
      localOrganizationId: expect.any(String),
      connectionId: gitlabConnectionId,
    });
  });
});
