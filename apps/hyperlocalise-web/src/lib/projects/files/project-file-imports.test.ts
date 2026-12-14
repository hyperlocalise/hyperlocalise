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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { err, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  selectRows: vi.fn(),
  updateWhere: vi.fn(async () => undefined),
  ensureDefaultBranch: vi.fn(async () => undefined),
  assertWritable: vi.fn(),
  getRepositorySourceFileByPath: vi.fn(),
  getStoredFileContent: vi.fn(),
  parseFiltered: vi.fn(),
  importCatBilingualRows: vi.fn(),
}));

vi.mock("@/lib/database/client", async () => ({
  schema: await import("@/lib/database/schema"),
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: mocks.selectRows }) }) }),
    update: () => ({ set: () => ({ where: mocks.updateWhere }) }),
  },
}));
vi.mock("@/lib/file-storage/records", () => ({
  getStoredFileContent: mocks.getStoredFileContent,
}));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ editorExport: { parseFiltered: mocks.parseFiltered } }),
}));
vi.mock("@/lib/projects/branches/project-branch-service", () => ({
  projectBranchService: {
    ensureDefaultBranch: mocks.ensureDefaultBranch,
    assertWritable: mocks.assertWritable,
  },
}));
vi.mock("@/lib/projects/content-editor/content-editor-bilingual-import-apply", () => ({
  importCatBilingualRows: mocks.importCatBilingualRows,
}));
vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  getRepositorySourceFileByPath: mocks.getRepositorySourceFileByPath,
}));

import {
  importBilingualFile,
  loadProjectImportStoredFile,
  queueTranslationFileImport,
} from "./project-file-imports";

type QueueInput = Parameters<typeof queueTranslationFileImport>[0];

const enqueue = vi.fn(async () => ({ ids: ["run_1"] }));
const protections = { allowEqualToSource: false, overwriteApproved: true };

function importInput(filename: string, overrides: Partial<QueueInput> = {}): QueueInput {
  return {
    organizationId: "org_1",
    projectId: "project_1",
    userId: "user_1",
    targetLocales: ["fr"],
    sourcePath: "locales/en.json",
    locale: "fr",
    branch: "feature",
    status: "needs_review",
    protections,
    storedFile: { id: "file_1", filename } as QueueInput["storedFile"],
    queue: { enqueue } as QueueInput["queue"],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assertWritable.mockResolvedValue(ok("feature"));
  mocks.getRepositorySourceFileByPath.mockResolvedValue({ id: "source_1" });
  mocks.getStoredFileContent.mockResolvedValue({ content: Buffer.from("key,fr") });
  mocks.parseFiltered.mockResolvedValue({ rows: [{ key: "a" }] });
  mocks.importCatBilingualRows.mockResolvedValue({ imported: 1 });
});

describe("loadProjectImportStoredFile", () => {
  const ref = { organizationId: "org_1", projectId: "project_1", storedFileId: "file_1" };

  it("returns the file, or null when the project has no such file", async () => {
    mocks.selectRows.mockResolvedValueOnce([{ id: "file_1" }]);
    await expect(loadProjectImportStoredFile(ref)).resolves.toEqual({ id: "file_1" });
    mocks.selectRows.mockResolvedValueOnce([]);
    await expect(loadProjectImportStoredFile(ref)).resolves.toBeNull();
  });
});

describe("queueTranslationFileImport", () => {
  it("records the status the import runs with, then queues it", async () => {
    const queued = await queueTranslationFileImport(importInput("fr.json"));

    expect(queued).toMatchObject({
      ok: true,
      value: {
        id: "file_1",
        status: "queued",
        sourcePath: "locales/en.json",
        locale: "fr",
        importStatus: "needs_review",
      },
    });
    expect(mocks.updateWhere).toHaveBeenCalledOnce();
    expect(enqueue).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      storedFileId: "file_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      actorUserId: "user_1",
      branchName: "feature",
      importStatus: "needs_review",
      translationFilename: "fr.json",
      protections,
    });
  });

  it.each([
    ["fr.csv", {}, 400, "translation_file_format_mismatch"],
    ["notes.exe", { sourcePath: "notes.exe" }, 400, "unsupported_translation_source_file"],
    ["de.json", { locale: "de" }, 400, "invalid_target_locale"],
  ])("refuses %s with %o", async (filename, overrides, status, code) => {
    const queued = await queueTranslationFileImport(importInput(filename, overrides));
    expect(queued).toMatchObject({ ok: false, error: { status, code } });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ["protected_branch", 409],
    ["branch_not_found", 404],
  ])("refuses a branch that answers %s", async (code, status) => {
    mocks.assertWritable.mockResolvedValue(err(code));
    const queued = await queueTranslationFileImport(importInput("fr.json"));
    expect(queued).toMatchObject({ ok: false, error: { status, code } });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses a source file the branch does not have", async () => {
    mocks.getRepositorySourceFileByPath.mockResolvedValue(null);
    const queued = await queueTranslationFileImport(importInput("fr.json"));
    expect(queued).toMatchObject({
      ok: false,
      error: { status: 404, code: "source_file_not_found" },
    });
    expect(mocks.updateWhere).not.toHaveBeenCalled();
  });
});

describe("importBilingualFile", () => {
  it("imports the rows go-svc reads from the file", async () => {
    const imported = await importBilingualFile(importInput("queue.csv"));

    expect(imported).toMatchObject({ ok: true, value: { imported: 1 } });
    expect(mocks.getStoredFileContent).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      fileId: "file_1",
    });
    expect(mocks.parseFiltered).toHaveBeenCalledWith({
      format: "csv",
      filename: "queue.csv",
      body: new Uint8Array(Buffer.from("key,fr")),
    });
    expect(mocks.importCatBilingualRows).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      rows: [{ key: "a" }],
      actorUserId: "user_1",
      branchName: "feature",
      status: "needs_review",
      protections,
    });
  });

  it("refuses a locale, branch, source file or format it cannot use", async () => {
    await expect(
      importBilingualFile(importInput("queue.csv", { locale: "de" })),
    ).resolves.toMatchObject({ error: { status: 400, code: "invalid_target_locale" } });

    await expect(importBilingualFile(importInput("queue.docx"))).resolves.toMatchObject({
      error: { status: 400, code: "unsupported_bilingual_format" },
    });

    mocks.getRepositorySourceFileByPath.mockResolvedValue(null);
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: { status: 404, code: "source_file_not_found" },
    });

    mocks.assertWritable.mockResolvedValue(err("protected_branch"));
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: { status: 409, code: "protected_branch" },
    });
    expect(mocks.parseFiltered).not.toHaveBeenCalled();
  });

  it("separates a bad file from a parser that is down", async () => {
    mocks.parseFiltered.mockRejectedValueOnce(
      new GoSvcClientError({ code: "invalid_file", message: "Row 2 has no key", status: 400 }),
    );
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: { status: 400, code: "invalid_bilingual_file", message: "Row 2 has no key" },
    });

    mocks.parseFiltered.mockRejectedValueOnce(new Error("offline"));
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: { status: 503, code: "bilingual_parse_unavailable" },
    });
  });

  it("refuses an empty file and one with too many rows", async () => {
    mocks.parseFiltered.mockResolvedValueOnce({ rows: [] });
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: { status: 400, code: "empty_bilingual_file" },
    });

    mocks.parseFiltered.mockResolvedValueOnce({ rows: Array.from({ length: 5001 }, () => ({})) });
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: { status: 400, code: "too_many_bilingual_rows" },
    });
    expect(mocks.importCatBilingualRows).not.toHaveBeenCalled();
  });

  it("reports rows it could not save", async () => {
    mocks.importCatBilingualRows.mockRejectedValueOnce(new Error("deadlock"));
    await expect(importBilingualFile(importInput("queue.csv"))).resolves.toMatchObject({
      error: {
        status: 400,
        code: "bilingual_import_failed",
        message: "Failed to import bilingual translations.",
      },
    });
  });
});
