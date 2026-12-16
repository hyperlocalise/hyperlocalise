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
  createRepositorySourceFileVersionMock,
  createStoredFileMock,
  dbTransactionMock,
  deleteStoredObjectMock,
  enqueueFileUploadedActivityMock,
  enqueueSourceFileIngestAfterUploadMock,
  getLatestRepositorySourceFileVersionMock,
  readStoredFileBytesMock,
  readTranslatedFileMock,
  storedFileRowsMock,
  updateVersionMock,
} = vi.hoisted(() => ({
  createRepositorySourceFileVersionMock: vi.fn(),
  createStoredFileMock: vi.fn(),
  dbTransactionMock: vi.fn(),
  deleteStoredObjectMock: vi.fn(),
  enqueueFileUploadedActivityMock: vi.fn(),
  enqueueSourceFileIngestAfterUploadMock: vi.fn(),
  getLatestRepositorySourceFileVersionMock: vi.fn(),
  readStoredFileBytesMock: vi.fn(),
  readTranslatedFileMock: vi.fn(),
  storedFileRowsMock: vi.fn(),
  updateVersionMock: vi.fn(),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    transaction: dbTransactionMock,
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => storedFileRowsMock() }) }),
    }),
    update: () => ({
      set: (values: unknown) => ({ where: async () => updateVersionMock(values) }),
    }),
  },
  schema: {
    storedFiles: { id: "id", organizationId: "organizationId", storageKey: "storageKey" },
    repositorySourceFileVersions: { id: "id" },
  },
}));

vi.mock("@/lib/file-storage/stored-file-store", () => ({
  readStoredFileBytes: readStoredFileBytesMock,
}));

vi.mock("@/lib/file-storage/get-file-storage-adapter", () => ({
  getFileStorageAdapter: vi.fn(() => ({
    provider: "vercel_blob",
    delete: deleteStoredObjectMock,
  })),
}));

vi.mock("@/lib/file-storage/records", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/file-storage/records")>();
  return {
    ...actual,
    createRepositorySourceFileVersion: createRepositorySourceFileVersionMock,
    createStoredFile: createStoredFileMock,
    getLatestRepositorySourceFileVersion: getLatestRepositorySourceFileVersionMock,
  };
});

vi.mock("@/lib/activity-log/file-segment-events", () => ({
  enqueueFileUploadedActivity: enqueueFileUploadedActivityMock,
}));

vi.mock("@/lib/projects/files/source-file-ingest", () => ({
  enqueueSourceFileIngestAfterUpload: enqueueSourceFileIngestAfterUploadMock,
}));

vi.mock("@/lib/translation/sandbox", () => ({
  readTranslatedFile: readTranslatedFileMock,
}));

vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return {
    createLogger: vi.fn(() => createTestLogger()),
    serializeErrorForLog: vi.fn((error: Error) => ({ error })),
  };
});

import {
  findUnchangedRepositorySourceFile,
  storeRepositorySourceFile,
  uploadRepositorySourceFilesFromSandbox,
} from "./upload-repository-source-files";
import { sha256Hex } from "./records";

describe("uploadRepositorySourceFilesFromSandbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbTransactionMock.mockImplementation(async (callback) => callback("tx"));
    getLatestRepositorySourceFileVersionMock.mockResolvedValue(null);
    enqueueSourceFileIngestAfterUploadMock.mockResolvedValue(undefined);
    enqueueFileUploadedActivityMock.mockResolvedValue(undefined);
    createStoredFileMock.mockImplementation(async (input) => ({
      id: "file_utf8",
      organizationId: input.organizationId,
      projectId: input.projectId,
      createdByUserId: null,
      storageKey: "organizations/org_1/projects/proj_1/files/file_utf8/en.json",
      filename: input.filename,
      contentType: input.contentType,
      sha256: "stored-file-hash",
    }));
    createRepositorySourceFileVersionMock.mockResolvedValue({
      id: "source_file_version_utf8",
    });
  });

  it("preserves UTF-8 bytes and hashes the exact sandbox content", async () => {
    const content = Buffer.from('{"cta":"Tìm hiểu thêm về {name}"}', "utf8");
    readTranslatedFileMock.mockResolvedValue(content);

    const results = await uploadRepositorySourceFilesFromSandbox({
      sandboxId: "sandbox_1",
      organizationId: "org_1",
      projectId: "proj_1",
      paths: ["./src/messages/en.json"],
      commitSha: "abc123",
      workflowRunId: "run_1",
    });

    const expectedSourceHash = await sha256Hex(content);

    expect(results).toEqual([
      {
        path: "src/messages/en.json",
        outcome: "uploaded",
        fileId: "file_utf8",
        sourceFileVersionId: "source_file_version_utf8",
      },
    ]);
    expect(readTranslatedFileMock).toHaveBeenCalledWith("sandbox_1", "src/messages/en.json");
    expect(createStoredFileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org_1",
        projectId: "proj_1",
        role: "source",
        sourceKind: "repository_file",
        filename: "en.json",
        contentType: "application/json",
        content,
        metadata: expect.objectContaining({
          sourcePath: "src/messages/en.json",
          commitSha: "abc123",
          workflowRunId: "run_1",
          uploadSurface: "github_automation",
        }),
        db: "tx",
      }),
    );
    expect(createRepositorySourceFileVersionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePath: "src/messages/en.json",
        sourceHash: expectedSourceHash,
        commitSha: "abc123",
        workflowRunId: "run_1",
        uploadSurface: "github_automation",
        db: "tx",
      }),
    );
    expect(enqueueSourceFileIngestAfterUploadMock).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "proj_1",
      storedFileId: "file_utf8",
      sourceFileVersionId: "source_file_version_utf8",
      sourcePath: "src/messages/en.json",
      sourceHash: expectedSourceHash,
    });
    expect(enqueueFileUploadedActivityMock).toHaveBeenCalledWith({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: null,
      organizationId: "org_1",
      projectId: "proj_1",
      sourcePath: "src/messages/en.json",
      storedFileId: "file_utf8",
      versionId: "source_file_version_utf8",
    });
  });
});

describe("storeRepositorySourceFile", () => {
  const content = Buffer.from('{"title":"Home"}', "utf8");
  const latest = async (overrides: Record<string, unknown>) => ({
    id: "version_latest",
    storedFileId: "file_latest",
    sourceHash: await sha256Hex(content),
    commitSha: "old-commit",
    uploadSurface: "gitlab_content_sync",
    ingestState: "ingested",
    createdAt: new Date(),
    ...overrides,
  });
  const store = (skipUnchanged?: "commit" | "content") =>
    storeRepositorySourceFile({
      organizationId: "org_1",
      projectId: "proj_1",
      sourcePath: "gitlab/acme/web/en.json",
      content,
      commitSha: "new-commit",
      workflowRunId: "run_2",
      uploadSurface: "gitlab_content_sync",
      skipUnchanged,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    dbTransactionMock.mockImplementation(async (callback) => callback("tx"));
    enqueueSourceFileIngestAfterUploadMock.mockResolvedValue(undefined);
    enqueueFileUploadedActivityMock.mockResolvedValue(undefined);
    createStoredFileMock.mockResolvedValue({ id: "file_new", storageKey: "k" });
    createRepositorySourceFileVersionMock.mockResolvedValue({ id: "version_new" });
  });

  it("skips an unchanged file by content only for its own settled versions", async () => {
    getLatestRepositorySourceFileVersionMock.mockResolvedValue(await latest({}));
    expect(await store("content")).toEqual({
      path: "gitlab/acme/web/en.json",
      outcome: "skipped",
      reason: "unchanged",
      sourceFileVersionId: "version_latest",
      storedFileId: "file_latest",
    });
    // By commit, a new commit stores it again, as the GitHub path has always done.
    expect((await store()).outcome).toBe("uploaded");

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(
      await latest({ uploadSurface: "public_api" }),
    );
    expect((await store("content")).outcome).toBe("uploaded");

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(
      await latest({ ingestState: "ingesting" }),
    );
    expect((await store("content")).outcome).toBe("skipped");

    // An ingest still running an hour after its upload is dead, so the file is stored again.
    getLatestRepositorySourceFileVersionMock.mockResolvedValue(
      await latest({ ingestState: "ingesting", createdAt: new Date(Date.now() - 2 * 3_600_000) }),
    );
    expect((await store("content")).outcome).toBe("uploaded");

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(
      await latest({ ingestState: "failed" }),
    );
    expect((await store("content")).outcome).toBe("skipped");
  });

  it("records the repository's id for the bytes, and adds it to an unchanged version", async () => {
    getLatestRepositorySourceFileVersionMock.mockResolvedValue(null);
    await storeRepositorySourceFile({
      organizationId: "org_1",
      projectId: "proj_1",
      sourcePath: "gitlab/acme/web/en.json",
      content,
      contentId: "blob-1",
      commitSha: "new-commit",
      workflowRunId: "run_2",
      uploadSurface: "gitlab_content_sync",
      skipUnchanged: "content",
    });
    expect(createRepositorySourceFileVersionMock).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: "blob-1" }),
    );

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(await latest({ contentId: null }));
    const skipped = await storeRepositorySourceFile({
      organizationId: "org_1",
      projectId: "proj_1",
      sourcePath: "gitlab/acme/web/en.json",
      content,
      contentId: "blob-1",
      commitSha: "new-commit",
      workflowRunId: "run_2",
      uploadSurface: "gitlab_content_sync",
      skipUnchanged: "content",
    });
    expect(skipped.outcome).toBe("skipped");
    expect(updateVersionMock).toHaveBeenCalledWith({ contentId: "blob-1" });
  });
});

describe("findUnchangedRepositorySourceFile", () => {
  const content = Buffer.from('{"title":"Home"}', "utf8");
  const latest = async (overrides: Record<string, unknown> = {}) => ({
    id: "version_latest",
    storedFileId: "file_latest",
    sourceHash: await sha256Hex(content),
    contentId: "blob-1",
    commitSha: "old-commit",
    uploadSurface: "gitlab_content_sync",
    ingestState: "ingested",
    createdAt: new Date(),
    ...overrides,
  });
  const find = (contentId = "blob-1", withContent = true) =>
    findUnchangedRepositorySourceFile({
      organizationId: "org_1",
      projectId: "proj_1",
      sourcePath: "gitlab/acme/web/en.json",
      contentId,
      uploadSurface: "gitlab_content_sync",
      withContent,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    storedFileRowsMock.mockReturnValue([
      { id: "file_latest", organizationId: "org_1", storageKey: "k" },
    ]);
    readStoredFileBytesMock.mockResolvedValue(content);
  });

  it("reuses the stored copy when the listing names the same bytes", async () => {
    getLatestRepositorySourceFileVersionMock.mockResolvedValue(await latest());
    expect(await find()).toEqual({
      result: {
        path: "gitlab/acme/web/en.json",
        outcome: "skipped",
        reason: "unchanged",
        sourceFileVersionId: "version_latest",
        storedFileId: "file_latest",
      },
      content,
    });

    // Without delivery the stored bytes aren't read at all.
    readStoredFileBytesMock.mockClear();
    expect((await find("blob-1", false))?.content).toBeNull();
    expect(readStoredFileBytesMock).not.toHaveBeenCalled();
  });

  it("asks the provider when the id differs, the version isn't reusable or the copy is gone", async () => {
    getLatestRepositorySourceFileVersionMock.mockResolvedValue(await latest());
    expect(await find("blob-2")).toBeNull();

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(await latest({ contentId: null }));
    expect(await find()).toBeNull();

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(
      await latest({ uploadSurface: "public_api" }),
    );
    expect(await find()).toBeNull();

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(
      await latest({ ingestState: "ingesting", createdAt: new Date(Date.now() - 2 * 3_600_000) }),
    );
    expect(await find()).toBeNull();

    getLatestRepositorySourceFileVersionMock.mockResolvedValue(await latest());
    readStoredFileBytesMock.mockResolvedValueOnce(null);
    expect(await find()).toBeNull();
    readStoredFileBytesMock.mockResolvedValueOnce(Buffer.from("other"));
    expect(await find()).toBeNull();
  });
});
