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
import { createHash } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { err, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  dbSelect: vi.fn(),
  dbInsert: vi.fn(),
  dbUpdate: vi.fn(),
  loadGoogleDrivePipesAccessToken: vi.fn(),
  getGoogleDriveFile: vi.fn(),
  downloadGoogleDriveMedia: vi.fn(),
  exportGoogleDriveFile: vi.fn(),
  uploadSourceFile: vi.fn(),
  waitForSourceFileVersionIngest: vi.fn(),
  listGoogleDriveChildren: vi.fn(),
  createFileTranslationJob: vi.fn(),
  enqueueExistingFileTranslationJob: vi.fn(),
}));

vi.mock("@/lib/database/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/database/client")>();
  return {
    ...actual,
    db: {
      select: (...args: unknown[]) => mocks.dbSelect(...args),
      insert: (...args: unknown[]) => mocks.dbInsert(...args),
      update: (...args: unknown[]) => mocks.dbUpdate(...args),
    },
  };
});

vi.mock("./pipes", () => ({
  loadGoogleDrivePipesAccessToken: (...args: unknown[]) =>
    mocks.loadGoogleDrivePipesAccessToken(...args),
}));

vi.mock("./drive-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./drive-api")>();
  return {
    ...actual,
    getGoogleDriveFile: (...args: unknown[]) => mocks.getGoogleDriveFile(...args),
    listGoogleDriveChildren: (...args: unknown[]) => mocks.listGoogleDriveChildren(...args),
    downloadGoogleDriveMedia: (...args: unknown[]) => mocks.downloadGoogleDriveMedia(...args),
    exportGoogleDriveFile: (...args: unknown[]) => mocks.exportGoogleDriveFile(...args),
  };
});

vi.mock("@/lib/projects/files/source-file-upload-service", () => ({
  uploadSourceFile: (...args: unknown[]) => mocks.uploadSourceFile(...args),
}));

vi.mock("@/workflows/adapters", () => ({ createTranslationJobEventQueue: () => "job-queue" }));

vi.mock("@/lib/projects/jobs/enqueue-file-translation-job", () => ({
  createFileTranslationJob: (...args: unknown[]) => mocks.createFileTranslationJob(...args),
  enqueueExistingFileTranslationJob: (...args: unknown[]) =>
    mocks.enqueueExistingFileTranslationJob(...args),
}));

vi.mock("@/lib/intercom/wait-for-source-file-ingest", () => ({
  waitForSourceFileVersionIngest: (...args: unknown[]) =>
    mocks.waitForSourceFileVersionIngest(...args),
}));

import {
  computeGoogleDriveSelectionFingerprint,
  fingerprintGoogleDriveFiles,
  runImportGoogleDriveFiles,
  type ImportGoogleDriveFilesResult,
} from "./import-google-drive-files";

const PDF_BYTES = Buffer.from("%PDF-1.4 imported brief");
const PDF_HASH = createHash("sha256").update(PDF_BYTES).digest("hex");

function automation(
  overrides: Partial<WorkspaceAutomationRecord> & {
    toolConfig?: WorkspaceAutomationRecord["toolConfig"];
  } = {},
): WorkspaceAutomationRecord {
  return {
    id: "automation-1",
    organizationId: "org-1",
    authorUserId: "user-1",
    status: "active",
    name: "Google Drive files",
    instructions: "",
    projectId: "project-1",
    triggerConfig: {
      mode: "scheduled",
      schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
    },
    repositoryTarget: { kind: "none" },
    toolConfig: overrides.toolConfig ?? {
      googleDrive: {
        enabled: true,
        workosUserId: "user-1",
        folderIds: [],
        fileIds: [],
        targetLocales: [],
        includeTranslatedFiles: false,
        translationOutput: "folder",
        existingTranslationPolicy: "seed_empty",
      },
    },
    model: "openai/gpt-6-luna",
    configVersion: 1,
    nextRunAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function pdfFileAutomation() {
  return automation({
    toolConfig: {
      googleDrive: {
        enabled: true,
        workosUserId: "user-1",
        folderIds: [],
        fileIds: ["drive-pdf-1"],
        targetLocales: [],
        includeTranslatedFiles: false,
        translationOutput: "folder",
        existingTranslationPolicy: "seed_empty",
      },
    },
  });
}

function importResult(overrides: Partial<ImportGoogleDriveFilesResult>) {
  return {
    imported: 0,
    skipped: 0,
    failed: 0,
    truncated: 0,
    jobsCreated: 0,
    jobIds: [],
    skippedFiles: [],
    failedFiles: [],
    ...overrides,
  };
}

function syncState(overrides: Record<string, unknown> = {}) {
  return {
    id: "state-1",
    driveFileId: "drive-pdf-1",
    projectId: "project-1",
    sourcePath: "google-drive/folder-root/brief.pdf",
    sourceContentHash: PDF_HASH,
    modifiedTime: null,
    status: "active",
    ...overrides,
  };
}

function selectQueue(rowSets: unknown[][]) {
  let callIndex = 0;
  mocks.dbSelect.mockImplementation(() => {
    const rows = rowSets[callIndex++] ?? [];
    const builder = Promise.resolve(rows) as Promise<unknown[]> & {
      from: () => unknown;
      where: () => unknown;
      limit: () => Promise<unknown[]>;
    };
    builder.from = () => builder;
    builder.where = () => builder;
    builder.limit = async () => rows;
    return builder;
  });
}

function mockPdfDriveFile() {
  mocks.getGoogleDriveFile.mockResolvedValue({
    ok: true,
    value: {
      id: "drive-pdf-1",
      name: "brief.pdf",
      mimeType: "application/pdf",
      size: PDF_BYTES.length,
      modifiedTime: "2026-10-27T00:00:00.000Z",
      md5Checksum: "pdf-md5",
      parents: ["folder-root"],
      driveId: null,
    },
  });
  mocks.downloadGoogleDriveMedia.mockResolvedValue({ ok: true, value: PDF_BYTES });
}

describe("runImportGoogleDriveFiles", () => {
  beforeEach(() => {
    mocks.dbSelect.mockReset();
    mocks.dbInsert.mockReset();
    mocks.loadGoogleDrivePipesAccessToken.mockReset();
    mocks.getGoogleDriveFile.mockReset();
    mocks.downloadGoogleDriveMedia.mockReset();
    mocks.exportGoogleDriveFile.mockReset();
    mocks.uploadSourceFile.mockReset();
    mocks.waitForSourceFileVersionIngest.mockReset();
    mocks.dbInsert.mockImplementation(() => ({
      values: () => ({
        onConflictDoUpdate: async () => [],
      }),
    }));
  });

  it("rejects when Google Drive is disabled or missing a WorkOS user", async () => {
    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: automation({ toolConfig: {} }),
      }),
    ).rejects.toThrow("google_drive_not_configured");
    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: automation({
          toolConfig: {
            googleDrive: {
              enabled: true,
              folderIds: ["11111111-1111-1111-1111-111111111111"],
              fileIds: [],
              targetLocales: [],
              includeTranslatedFiles: false,
              translationOutput: "folder",
              existingTranslationPolicy: "seed_empty",
            },
          },
        }),
      }),
    ).rejects.toThrow("google_drive_not_configured");
  });

  it("rejects when no folders or files are selected", async () => {
    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: automation(),
      }),
    ).rejects.toThrow("google_drive_folders_required");
  });

  it("rejects when the automation has no project", async () => {
    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: automation({
          projectId: null,
          toolConfig: {
            googleDrive: {
              enabled: true,
              workosUserId: "user-1",
              folderIds: ["11111111-1111-1111-1111-111111111111"],
              fileIds: [],
              targetLocales: [],
              includeTranslatedFiles: false,
              translationOutput: "folder",
              existingTranslationPolicy: "seed_empty",
            },
          },
        }),
      }),
    ).rejects.toThrow("project_not_found");
  });

  it("rejects when the project is missing or is not native", async () => {
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue({ ok: true, value: "token" });
    selectQueue([[]]);
    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).rejects.toThrow("google_drive_native_project_required");

    selectQueue([[{ id: "project-1", source: "external_tms", targetLocales: ["vi-VN"] }]]);
    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).rejects.toThrow("google_drive_native_project_required");
  });

  it("downloads an explicitly selected PDF via Drive media and uploads it", async () => {
    selectQueue([[{ id: "project-1", source: "native", targetLocales: ["vi-VN"] }], []]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue({ ok: true, value: "token" });
    mockPdfDriveFile();
    mocks.uploadSourceFile.mockResolvedValue({
      ok: true,
      value: {
        destination: "native",
        file: { sourceFileVersionId: "version-1" },
      },
    });
    mocks.waitForSourceFileVersionIngest.mockResolvedValue("ingested");

    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(importResult({ imported: 1 }));

    expect(mocks.downloadGoogleDriveMedia).toHaveBeenCalledWith({
      accessToken: "token",
      fileId: "drive-pdf-1",
    });
    expect(mocks.exportGoogleDriveFile).not.toHaveBeenCalled();
    expect(mocks.uploadSourceFile).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org-1",
        sourcePath: "google-drive/folder-root/brief.pdf",
        sourceHash: PDF_HASH,
        uploadSurface: "google_drive",
        format: "pdf",
        file: {
          filename: "brief.pdf",
          contentType: "application/pdf",
          content: PDF_BYTES,
        },
      }),
    );
    expect(mocks.dbInsert).toHaveBeenCalled();
  });

  it("skips a PDF whose source content hash is unchanged", async () => {
    selectQueue([
      [{ id: "project-1", source: "native", targetLocales: ["vi-VN"] }],
      [syncState({ sourceContentHash: PDF_HASH })],
    ]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue({ ok: true, value: "token" });
    mockPdfDriveFile();

    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(importResult({ skipped: 1 }));

    expect(mocks.downloadGoogleDriveMedia).toHaveBeenCalled();
    expect(mocks.uploadSourceFile).not.toHaveBeenCalled();
    expect(mocks.dbInsert).not.toHaveBeenCalled();
  });

  it("re-imports a PDF when the downloaded bytes no longer match the stored hash", async () => {
    selectQueue([
      [{ id: "project-1", source: "native", targetLocales: ["vi-VN"] }],
      [syncState({ sourceContentHash: "stale-hash" })],
    ]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue({ ok: true, value: "token" });
    mockPdfDriveFile();
    mocks.uploadSourceFile.mockResolvedValue({
      ok: true,
      value: {
        destination: "native",
        file: { sourceFileVersionId: "version-2" },
      },
    });
    mocks.waitForSourceFileVersionIngest.mockResolvedValue("ingested");

    await expect(
      runImportGoogleDriveFiles({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(importResult({ imported: 1 }));
    expect(mocks.uploadSourceFile).toHaveBeenCalledTimes(1);
  });

  describe("with a watched folder", () => {
    const project = {
      id: "project-1",
      source: "native",
      sourceLocale: "en",
      targetLocales: ["vi-VN", "en"],
    };
    const child = (id: string, name: string, overrides: Record<string, unknown> = {}) => ({
      id,
      name,
      mimeType: "application/json",
      size: 10,
      modifiedTime: "2026-11-20T10:00:00.000Z",
      md5Checksum: null,
      parents: ["folder-root"],
      driveId: null,
      trashed: false,
      ...overrides,
    });
    const folder = child("folder-root", "Campaigns", {
      mimeType: "application/vnd.google-apps.folder",
    });
    const watching = (tools: WorkspaceAutomationRecord["toolConfig"] = {}) =>
      automation({
        toolConfig: {
          ...tools,
          googleDrive: {
            ...pdfFileAutomation().toolConfig.googleDrive!,
            folderIds: ["11111111-1111-1111-1111-111111111111"],
            fileIds: [],
          },
        },
      });
    const folderRow = { folderId: "folder-root", name: "Campaigns", driveId: null };
    const createNativeTmsJob = { enabled: true, useProjectTargetLocales: true, targetLocales: [] };
    const run = (tools?: WorkspaceAutomationRecord["toolConfig"]) =>
      runImportGoogleDriveFiles({ organizationId: "org-1", automation: watching(tools) });
    const uploadedPaths = () =>
      mocks.uploadSourceFile.mock.calls
        .map(([call]) => String(call.sourcePath))
        .toSorted((a, b) => a.localeCompare(b));

    beforeEach(() => {
      mocks.listGoogleDriveChildren.mockReset();
      mocks.createFileTranslationJob.mockReset();
      mocks.enqueueExistingFileTranslationJob.mockReset();
      mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue(ok("token"));
      mocks.getGoogleDriveFile.mockResolvedValue(ok(folder));
      mocks.downloadGoogleDriveMedia.mockResolvedValue(ok(PDF_BYTES));
      mocks.exportGoogleDriveFile.mockResolvedValue(ok(PDF_BYTES));
      mocks.waitForSourceFileVersionIngest.mockResolvedValue("ingested");
      mocks.uploadSourceFile.mockResolvedValue(
        ok({ destination: "native", file: { id: "file-1", sourceFileVersionId: "version-1" } }),
      );
    });

    function listing(files: unknown[], states: unknown[] = []) {
      selectQueue([[project], [folderRow], states]);
      mocks.listGoogleDriveChildren.mockResolvedValue(ok({ files, nextPageToken: null }));
    }

    it("opens a translation job without the source language, and starts it when asked", async () => {
      mocks.createFileTranslationJob.mockResolvedValue({ ok: true, jobId: "job-1" });
      mocks.enqueueExistingFileTranslationJob.mockResolvedValue({ ok: true });
      listing([child("a", "web.json")]);
      await expect(run({ createNativeTmsJob })).resolves.toEqual(
        importResult({ imported: 1, jobsCreated: 1, jobIds: ["job-1"] }),
      );
      expect(mocks.createFileTranslationJob).toHaveBeenCalledWith({
        organizationId: "org-1",
        projectId: "project-1",
        sourceFileId: "file-1",
        sourceLocale: "en",
        targetLocales: ["vi-VN"],
      });
      expect(mocks.enqueueExistingFileTranslationJob).not.toHaveBeenCalled();

      listing([child("a", "web.json")]);
      await run({
        createNativeTmsJob,
        assignTranslateWithAgent: { enabled: true },
      });
      expect(mocks.enqueueExistingFileTranslationJob).toHaveBeenCalledWith({
        organizationId: "org-1",
        jobId: "job-1",
        jobQueue: "job-queue",
      });
    });

    it("opens the job for the languages the automation names", async () => {
      mocks.createFileTranslationJob.mockResolvedValue({ ok: true, jobId: "job-1" });
      selectQueue([[{ ...project, targetLocales: ["vi-VN", "fr-FR", "de-DE"] }], [folderRow], []]);
      mocks.listGoogleDriveChildren.mockResolvedValue(
        ok({ files: [child("a", "web.json")], nextPageToken: null }),
      );
      await run({
        createNativeTmsJob: {
          enabled: true,
          useProjectTargetLocales: false,
          targetLocales: ["fr-FR", "ja-JP"],
        },
      });
      expect(mocks.createFileTranslationJob).toHaveBeenCalledWith(
        expect.objectContaining({ targetLocales: ["fr-FR"] }),
      );
    });

    it("opens no job when the automation does not ask for one", async () => {
      listing([child("a", "web.json")]);
      await expect(run()).resolves.toEqual(importResult({ imported: 1 }));
      expect(mocks.createFileTranslationJob).not.toHaveBeenCalled();
    });

    it("counts a file that could not be read as failed, and tries it again next time", async () => {
      mocks.waitForSourceFileVersionIngest.mockResolvedValue("failed");
      listing([child("a", "web.json")]);
      await expect(run()).resolves.toEqual(
        importResult({
          failed: 1,
          failedFiles: [{ name: "web.json", reason: "source_file_unreadable" }],
        }),
      );
      expect(mocks.dbInsert).not.toHaveBeenCalled();
    });

    it("names the files it left out, but not translations it pushed itself", async () => {
      listing([
        child("a", "photos.zip"),
        child("b", "huge.json", { size: 101 * 1024 * 1024 }),
        child("c", "vi-VN", { mimeType: "application/vnd.google-apps.folder" }),
      ]);
      await expect(run()).resolves.toEqual(
        importResult({
          skipped: 2,
          skippedFiles: [
            { name: "photos.zip", reason: "unsupported_archive" },
            { name: "huge.json", reason: "file_too_large" },
          ],
        }),
      );
    });

    it("reports a folder that could not be listed", async () => {
      selectQueue([[project], [folderRow], []]);
      mocks.listGoogleDriveChildren.mockResolvedValue(
        err({ code: "google_drive_api_error", status: 503, message: "" }),
      );
      await expect(run()).resolves.toEqual(
        importResult({
          failed: 1,
          failedFiles: [{ name: "folder-root", reason: "google_drive_api_error" }],
        }),
      );
    });

    it("reports a watched folder that is in the trash", async () => {
      mocks.getGoogleDriveFile.mockResolvedValue(ok({ ...folder, trashed: true }));
      selectQueue([[project], [folderRow], []]);
      await expect(run()).resolves.toEqual(
        importResult({
          failed: 1,
          failedFiles: [{ name: "Campaigns", reason: "missing_in_google_drive" }],
        }),
      );
    });

    it("asks to reconnect when Google refuses the token", async () => {
      selectQueue([[project], [folderRow], []]);
      mocks.listGoogleDriveChildren.mockResolvedValue(
        err({ code: "google_drive_pipes_needs_reauthorization", message: "" }),
      );
      await expect(run()).rejects.toThrow(
        "Reconnect Google Drive in Integrations, then try again.",
      );
    });

    it("gives two files with the same name their own paths", async () => {
      listing([child("a", "web.json"), child("b", "web.json")]);
      await run();
      expect(uploadedPaths()).toEqual([
        "google-drive/folder-root/web (2).json",
        "google-drive/folder-root/web.json",
      ]);
    });

    it("keeps a renamed file at its path", async () => {
      listing(
        [child("a", "site.json")],
        [
          syncState({
            driveFileId: "a",
            sourcePath: "google-drive/folder-root/web.json",
            sourceContentHash: "old",
          }),
        ],
      );
      await run();
      expect(uploadedPaths()).toEqual(["google-drive/folder-root/web.json"]);
    });

    it("takes over the path of a file that was deleted and uploaded again", async () => {
      const set = vi.fn(() => ({ where: async () => [] }));
      mocks.dbUpdate.mockReturnValue({ set });
      listing(
        [child("new", "web.json")],
        [
          syncState({
            id: "old-state",
            driveFileId: "old",
            sourcePath: "google-drive/folder-root/web.json",
          }),
        ],
      );
      await run();
      expect(uploadedPaths()).toEqual(["google-drive/folder-root/web.json"]);
      expect(set).toHaveBeenCalledWith({
        status: "skipped",
        skipReason: "replaced_in_google_drive",
      });
    });

    it("does not export a Google Doc that was not edited", async () => {
      const doc = child("a", "Brochure", { mimeType: "application/vnd.google-apps.document" });
      listing(
        [doc],
        [
          syncState({
            driveFileId: "a",
            sourceContentHash: "bytes differ on every export",
            modifiedTime: new Date(doc.modifiedTime),
          }),
        ],
      );
      await expect(run()).resolves.toEqual(importResult({ skipped: 1 }));
      expect(mocks.exportGoogleDriveFile).not.toHaveBeenCalled();
    });

    it("imports again when the automation moved to another project", async () => {
      listing([child("drive-pdf-1", "web.json")], [syncState({ projectId: "project-before" })]);
      await expect(run()).resolves.toEqual(importResult({ imported: 1 }));
    });
  });
});

describe("computeGoogleDriveSelectionFingerprint", () => {
  beforeEach(() => {
    mocks.dbSelect.mockReset();
    mocks.loadGoogleDrivePipesAccessToken.mockReset();
    mocks.getGoogleDriveFile.mockReset();
  });

  it("rejects a Drive trigger that is not configured or has no folders or files", async () => {
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: automation({ toolConfig: {} }),
      }),
    ).resolves.toEqual(err({ code: "google_drive_not_configured" }));
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: automation(),
      }),
    ).resolves.toEqual(err({ code: "google_drive_folders_required" }));
  });

  it("rejects a missing project, a TMS project, and a project from another workspace", async () => {
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: automation({
          projectId: null,
          toolConfig: pdfFileAutomation().toolConfig,
        }),
      }),
    ).resolves.toEqual(err({ code: "project_not_found" }));

    selectQueue([[]]);
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(err({ code: "google_drive_native_project_required" }));

    selectQueue([[{ source: "external_tms", targetLocales: ["vi-VN"] }]]);
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(err({ code: "google_drive_native_project_required" }));
  });

  it("fails closed when Drive is disconnected or a selected file cannot be listed", async () => {
    selectQueue([[{ source: "native", targetLocales: ["vi-VN"] }]]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue(
      err({ code: "google_drive_pipes_unavailable" }),
    );
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(err({ code: "google_drive_token_unavailable" }));

    selectQueue([[{ source: "native", targetLocales: ["vi-VN"] }]]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue({ ok: true, value: "token" });
    mocks.getGoogleDriveFile.mockResolvedValue(err({ code: "google_drive_file_not_found" }));
    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual(err({ code: "google_drive_selection_unreadable" }));
  });

  it("tells lost access and a missing item apart from an outage", async () => {
    const check = () =>
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      });
    const project = [{ source: "native", targetLocales: ["vi-VN"] }];
    selectQueue([project]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue(
      err({ code: "google_drive_not_connected" }),
    );
    await expect(check()).resolves.toEqual(err({ code: "google_drive_access_lost" }));

    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue(ok("token"));
    selectQueue([project]);
    mocks.getGoogleDriveFile.mockResolvedValue(
      err({ code: "google_drive_pipes_needs_reauthorization" }),
    );
    await expect(check()).resolves.toEqual(err({ code: "google_drive_access_lost" }));

    selectQueue([project]);
    mocks.getGoogleDriveFile.mockResolvedValue(
      err({ code: "google_drive_api_error", status: 404 }),
    );
    await expect(check()).resolves.toMatchObject({ value: { fileCount: 0, missingCount: 1 } });
  });

  it("hashes the selected files without counting a failed listing as a change", async () => {
    selectQueue([[{ source: "native", targetLocales: ["vi-VN"] }]]);
    mocks.loadGoogleDrivePipesAccessToken.mockResolvedValue({ ok: true, value: "token" });
    mockPdfDriveFile();

    await expect(
      computeGoogleDriveSelectionFingerprint({
        organizationId: "org-1",
        automation: pdfFileAutomation(),
      }),
    ).resolves.toEqual({
      ok: true,
      value: {
        fingerprint: fingerprintGoogleDriveFiles([
          {
            fileId: "drive-pdf-1",
            modifiedTime: "2026-10-27T00:00:00.000Z",
            md5Checksum: "pdf-md5",
          },
        ]),
        fileCount: 1,
        missingCount: 0,
      },
    });
  });
});

describe("fingerprintGoogleDriveFiles", () => {
  const docs = { fileId: "f1", modifiedTime: "2026-11-20T10:00:00.000Z", md5Checksum: null };
  const sheet = { fileId: "f2", modifiedTime: "2026-11-21T10:00:00.000Z", md5Checksum: "abc" };

  it("does not depend on the order Drive lists files in", () => {
    expect(fingerprintGoogleDriveFiles([docs, sheet])).toBe(
      fingerprintGoogleDriveFiles([sheet, docs]),
    );
  });

  it("changes when a file is edited, added or removed", () => {
    const base = fingerprintGoogleDriveFiles([docs, sheet]);
    const edited = { ...docs, modifiedTime: "2026-11-22T10:00:00.000Z" };

    expect(fingerprintGoogleDriveFiles([edited, sheet])).not.toBe(base);
    expect(fingerprintGoogleDriveFiles([docs, sheet, { ...sheet, fileId: "f3" }])).not.toBe(base);
    expect(fingerprintGoogleDriveFiles([docs])).not.toBe(base);
  });

  it("changes when only the checksum changes", () => {
    expect(fingerprintGoogleDriveFiles([{ ...sheet, md5Checksum: "def" }])).not.toBe(
      fingerprintGoogleDriveFiles([sheet]),
    );
  });
});
