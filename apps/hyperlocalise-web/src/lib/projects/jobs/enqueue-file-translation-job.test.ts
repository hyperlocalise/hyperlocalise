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

const { projectIsArchivedMock } = vi.hoisted(() => ({
  projectIsArchivedMock: vi.fn(async () => false),
}));

vi.mock("@/lib/projects/archived-project", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/archived-project")>()),
  projectIsArchived: projectIsArchivedMock,
}));

vi.mock("@/lib/job-change-events/job-writes", () => import("@/test/mocks/job-writes-passthrough"));

import { err, ok } from "@/lib/primitives/result/results";
import { AI_FEATURES_REQUIRED_CODE, AI_FEATURES_REQUIRED_MESSAGE } from "@/lib/billing/ai-features";

const {
  getStoredFileForJobScopeMock,
  ensureRepositorySourceFileVersionForStoredFileMock,
  validateJobLocalesAgainstProjectMock,
  assertOrganizationCanEnqueueTranslationJobInTransactionMock,
  reserveUsageEventMock,
  selectLimitMock,
  transactionMock,
  updateSetMock,
  jobQueueEnqueueMock,
  ensureAiFeaturesAllowedMock,
  getRepositorySourceFileImportSettingsMock,
} = vi.hoisted(() => ({
  getStoredFileForJobScopeMock: vi.fn(),
  ensureRepositorySourceFileVersionForStoredFileMock: vi.fn(),
  validateJobLocalesAgainstProjectMock: vi.fn(),
  assertOrganizationCanEnqueueTranslationJobInTransactionMock: vi.fn(),
  reserveUsageEventMock: vi.fn(),
  selectLimitMock: vi.fn(),
  transactionMock: vi.fn(),
  updateSetMock: vi.fn(),
  jobQueueEnqueueMock: vi.fn(),
  ensureAiFeaturesAllowedMock: vi.fn(),
  getRepositorySourceFileImportSettingsMock: vi.fn(),
}));

vi.mock("@/lib/projects/files/source-file-import-settings", () => ({
  getRepositorySourceFileImportSettings: (...args: unknown[]) =>
    getRepositorySourceFileImportSettingsMock(...args),
}));

vi.mock("@/lib/billing/ai-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/ai-features")>();
  return {
    ...actual,
    ensureAiFeaturesAllowed: ensureAiFeaturesAllowedMock,
    ensureTranslationAiFeaturesAllowed: ensureAiFeaturesAllowedMock,
  };
});

vi.mock("@/lib/file-storage/records", () => ({
  getStoredFileForJobScope: (...args: unknown[]) => getStoredFileForJobScopeMock(...args),
  ensureRepositorySourceFileVersionForStoredFile: (...args: unknown[]) =>
    ensureRepositorySourceFileVersionForStoredFileMock(...args),
}));

vi.mock("@/lib/i18n/project-job-locales", () => ({
  validateJobLocalesAgainstProject: (...args: unknown[]) =>
    validateJobLocalesAgainstProjectMock(...args),
}));

vi.mock("@/lib/security/organization-operation-budget", () => ({
  assertOrganizationCanEnqueueTranslationJobInTransaction: (...args: unknown[]) =>
    assertOrganizationCanEnqueueTranslationJobInTransactionMock(...args),
  OrganizationJobBudgetExceededError: class OrganizationJobBudgetExceededError extends Error {
    budgetError: { code: string; message: string };
    constructor(budgetError: { code: string; message: string }) {
      super(budgetError.message);
      this.budgetError = budgetError;
    }
  },
}));

vi.mock("@/lib/billing/usage-control", () => ({
  reserveUsageEvent: (...args: unknown[]) => reserveUsageEventMock(...args),
  formatUsageControlError: (error: { code: string }) => error.code,
  usageFeatureIds: { translationJobs: "translation_jobs" },
}));

// source-review.test.ts runs it against the database.
vi.mock("@/lib/projects/source-review/source-review", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isFileAwaitingSourceReview: async () => false,
}));

vi.mock("@/lib/database/client", () => {
  const createSelectBuilder = () => {
    const builder = {
      from: vi.fn(() => builder),
      leftJoin: vi.fn(() => builder),
      where: vi.fn(() => builder),
      limit: selectLimitMock,
    };
    return builder;
  };

  return {
    db: {
      select: vi.fn(() => createSelectBuilder()),
      transaction: (...args: unknown[]) => transactionMock(...args),
      update: vi.fn(() => ({
        set: (payload: unknown) => {
          updateSetMock(payload);
          return { where: vi.fn() };
        },
      })),
    },
    schema: {
      projects: {
        id: "id",
        organizationId: "organizationId",
        source: "source",
        sourceLocale: "sourceLocale",
        targetLocales: "targetLocales",
      },
      jobs: {
        id: "id",
        projectId: "projectId",
        organizationId: "organizationId",
        kind: "kind",
        status: "status",
      },
      translationJobDetails: {
        jobId: "jobId",
        type: "type",
      },
      externalJobDetails: {
        jobId: "jobId",
        providerKind: "providerKind",
      },
    },
  };
});

import {
  buildNativeFileTranslationJobTitle,
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
  enqueueFileTranslationJob,
  mergeNativeFileTranslationJobMetadata,
} from "./enqueue-file-translation-job";

describe("buildNativeFileTranslationJobTitle", () => {
  it("formats filename with a UTC timestamp", () => {
    expect(
      buildNativeFileTranslationJobTitle("messages.json", new Date("2026-07-31T22:11:45.000Z")),
    ).toBe("messages.json · 2026-07-31 22:11");
  });

  it("falls back when filename is blank", () => {
    expect(buildNativeFileTranslationJobTitle("   ", new Date("2026-01-02T03:04:00.000Z"))).toBe(
      "file · 2026-01-02 03:04",
    );
  });
});

describe("mergeNativeFileTranslationJobMetadata", () => {
  it("defaults title from filename and keeps caller fields", () => {
    expect(
      mergeNativeFileTranslationJobMetadata(
        "messages.json",
        { instructions: "Keep brand names" },
        new Date("2026-07-31T22:11:45.000Z"),
      ),
    ).toEqual({
      title: "messages.json · 2026-07-31 22:11",
      instructions: "Keep brand names",
      sourceFilename: "messages.json",
      sourcePath: "messages.json",
    });
  });

  it("keeps a caller-supplied title", () => {
    expect(
      mergeNativeFileTranslationJobMetadata(
        "messages.json",
        { title: "Release notes · JP + KO" },
        new Date("2026-07-31T22:11:45.000Z"),
      ),
    ).toEqual({
      title: "Release notes · JP + KO",
      sourceFilename: "messages.json",
      sourcePath: "messages.json",
    });
  });

  it("stores the original filename instead of a Vercel Blob storage key", () => {
    expect(
      mergeNativeFileTranslationJobMetadata(
        "organizations/org_1/workspace/files/file_abc/brief.docx",
        { sourcePath: "organizations/org_1/workspace/files/file_abc/brief.docx" },
        new Date("2026-07-31T22:11:45.000Z"),
      ),
    ).toEqual({
      title: "brief.docx · 2026-07-31 22:11",
      sourceFilename: "brief.docx",
      sourcePath: "brief.docx",
    });
  });
});

describe("enqueueFileTranslationJob", () => {
  let capturedJobValues: Record<string, unknown> | null;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedJobValues = null;
    ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
    getRepositorySourceFileImportSettingsMock.mockResolvedValue(null);
    validateJobLocalesAgainstProjectMock.mockReturnValue(ok(undefined));
    assertOrganizationCanEnqueueTranslationJobInTransactionMock.mockResolvedValue(ok(undefined));
    reserveUsageEventMock.mockResolvedValue(ok(undefined));
    ensureRepositorySourceFileVersionForStoredFileMock.mockResolvedValue({ id: "version_1" });
    jobQueueEnqueueMock.mockResolvedValue(undefined);
    selectLimitMock.mockResolvedValue([
      {
        id: "project_1",
        source: "repository",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
    ]);
    transactionMock.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: vi.fn(),
      };
      // First insert returns the job; second insert is translationJobDetails (no returning).
      let insertCount = 0;
      tx.insert = vi.fn(() => ({
        values: vi.fn((values: Record<string, unknown>) => {
          insertCount += 1;
          if (insertCount === 1) {
            capturedJobValues = values;
            return {
              returning: vi.fn().mockResolvedValue([{ id: "job_test", projectId: "project_1" }]),
            };
          }
          return {
            returning: vi.fn().mockResolvedValue([]),
          };
        }),
      }));
      return fn(tx);
    });
  });

  it("refuses an archived project before writing jobs", async () => {
    projectIsArchivedMock.mockResolvedValueOnce(true);

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_1",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toMatchObject({ ok: false, code: "project_archived" });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("accepts CLI catalog source files for file translation jobs", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_properties",
      filename: "messages_en.properties",
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_properties",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "properties",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({ ok: true, jobId: "job_test" });
    expect(jobQueueEnqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "translation",
        type: "file",
        jobId: "job_test",
      }),
    );
  });

  it("accepts png source files for image translation jobs", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_png",
      filename: "banner.png",
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_png",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "png",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({ ok: true, jobId: "job_test" });
    expect(jobQueueEnqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "translation",
        type: "file",
        jobId: "job_test",
      }),
    );
  });

  it("rejects another user's unscoped workspace file as a job source", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_png",
      filename: "banner.png",
      projectId: null,
      createdByUserId: "user_uploader",
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      createdByUserId: "user_translator",
      sourceFileId: "file_png",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "png",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({
      ok: false,
      code: "source_file_not_found",
      message: "Source file not found.",
    });
    expect(jobQueueEnqueueMock).not.toHaveBeenCalled();
  });

  it("sets a human-readable metadata title from filename and UTC time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-31T22:11:45.000Z"));
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_json",
      filename: "messages.json",
    });

    try {
      const result = await createFileTranslationJob({
        organizationId: "org_1",
        projectId: "project_1",
        sourceFileId: "file_json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        fileFormat: "json",
      });

      expect(result).toEqual({
        ok: true,
        jobId: "job_test",
        projectId: "project_1",
        sourceFileVersionId: "version_1",
      });
      expect(capturedJobValues?.inputPayload).toEqual({
        sourceFileId: "file_json",
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        metadata: {
          title: "messages.json · 2026-07-31 22:11",
          sourceFilename: "messages.json",
          sourcePath: "messages.json",
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("stores ignoreTranslationMemory on the job payload when requested", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_json",
      filename: "messages.json",
    });

    const result = await createFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "json",
      ignoreTranslationMemory: true,
    });

    expect(result).toEqual({
      ok: true,
      jobId: "job_test",
      projectId: "project_1",
      sourceFileVersionId: "version_1",
    });
    expect(capturedJobValues?.inputPayload).toEqual(
      expect.objectContaining({
        ignoreTranslationMemory: true,
      }),
    );
  });

  it("binds the stored file version on the requested branch", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_json",
      filename: "messages.json",
    });

    const result = await createFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "json",
      branchName: "feature-checkout",
    });

    expect(result).toMatchObject({ ok: true });
    expect(ensureRepositorySourceFileVersionForStoredFileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: "file_json",
        branchName: "feature-checkout",
      }),
    );
    expect(capturedJobValues?.inputPayload).toEqual(
      expect.objectContaining({
        branch: "feature-checkout",
      }),
    );
  });

  it("keeps a caller-supplied metadata title", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_json",
      filename: "messages.json",
    });

    const result = await createFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "json",
      metadata: { title: "Release notes · JP + KO" },
    });

    expect(result).toMatchObject({ ok: true });
    expect(capturedJobValues?.inputPayload).toMatchObject({
      metadata: { title: "Release notes · JP + KO" },
    });
  });

  it("preserves an agent assignee when no human owner is set", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_json",
      filename: "messages.json",
    });

    const result = await createFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "json",
      assigneeType: "agent",
    });

    expect(result).toMatchObject({ ok: true });
    expect(capturedJobValues).toMatchObject({
      assigneeType: "agent",
      ownerUserId: null,
    });
  });

  it("accepts PDF source files for file translation jobs", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_pdf",
      filename: "brief.pdf",
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_pdf",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toMatchObject({ ok: true });
  });

  it("rejects unsupported source file formats", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_rtf",
      filename: "brief.rtf",
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_rtf",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({
      ok: false,
      code: "unsupported_source_file_format",
      message: "Unsupported source file format.",
    });
    expect(jobQueueEnqueueMock).not.toHaveBeenCalled();
  });

  it("rejects a workbook with no header row and no target column for a locale", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({
      id: "file_xlsx",
      filename: "book.xlsx",
      metadata: { sourcePath: "content/book.xlsx" },
    });
    getRepositorySourceFileImportSettingsMock.mockResolvedValue({
      importSettings: {
        excel: { firstLineContainsHeader: false, columns: { source: 0, context: 1 } },
      },
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_xlsx",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      branchName: "release",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({
      ok: false,
      code: "excel_target_column_missing",
      message:
        "Set a target column for fr-FR in the file's Import filters, then run the job again.",
    });
    expect(getRepositorySourceFileImportSettingsMock).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "content/book.xlsx",
      branchName: "release",
    });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(jobQueueEnqueueMock).not.toHaveBeenCalled();
  });

  it("accepts a headerless workbook with a target column for each locale", async () => {
    getStoredFileForJobScopeMock.mockResolvedValue({ id: "file_xlsx", filename: "book.xlsx" });
    getRepositorySourceFileImportSettingsMock.mockResolvedValue({
      importSettings: {
        excel: { firstLineContainsHeader: false, columns: { source: 0, targets: { fr: 2 } } },
      },
    });

    const result = await enqueueFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_xlsx",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({ ok: true, jobId: "job_test" });
  });

  it("rejects create when AI features are not allowed before writing jobs", async () => {
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );

    const result = await createFileTranslationJob({
      organizationId: "org_1",
      projectId: "project_1",
      sourceFileId: "file_json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      fileFormat: "json",
    });

    expect(result).toEqual({
      ok: false,
      code: AI_FEATURES_REQUIRED_CODE,
      message: AI_FEATURES_REQUIRED_MESSAGE,
    });
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      targetLocales: ["fr-FR"],
      metadata: undefined,
    });
    expect(getStoredFileForJobScopeMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });
});

describe("enqueueExistingFileTranslationJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
    jobQueueEnqueueMock.mockResolvedValue(undefined);
  });

  it("rejects enqueue when AI features are not allowed for the job's pinned model", async () => {
    const metadata = { modelSource: "byok", modelProvider: "openai", modelId: "gpt-6-luna" };
    selectLimitMock.mockResolvedValue([
      {
        id: "job_queued",
        projectId: "project_1",
        kind: "translation",
        status: "queued",
        type: "file",
        externalProviderKind: null,
        inputPayload: { metadata },
      },
    ]);
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );

    const result = await enqueueExistingFileTranslationJob({
      organizationId: "org_1",
      jobId: "job_queued",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({
      ok: false,
      code: AI_FEATURES_REQUIRED_CODE,
      message: AI_FEATURES_REQUIRED_MESSAGE,
    });
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      targetLocales: [],
      metadata,
    });
    expect(updateSetMock).not.toHaveBeenCalled();
    expect(jobQueueEnqueueMock).not.toHaveBeenCalled();
  });

  it("rejects non-queued terminal job statuses", async () => {
    selectLimitMock.mockResolvedValue([
      {
        id: "job_failed",
        projectId: "project_1",
        kind: "translation",
        status: "failed",
        type: "file",
        externalProviderKind: null,
      },
    ]);

    const result = await enqueueExistingFileTranslationJob({
      organizationId: "org_1",
      jobId: "job_failed",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({
      ok: false,
      code: "job_not_enqueueable",
      message: 'Job status "failed" cannot be assigned to the translation agent.',
    });
    expect(jobQueueEnqueueMock).not.toHaveBeenCalled();
  });

  it("enqueues queued native file translation jobs", async () => {
    selectLimitMock.mockResolvedValue([
      {
        id: "job_queued",
        projectId: "project_1",
        kind: "translation",
        status: "queued",
        type: "file",
        externalProviderKind: null,
      },
    ]);

    const result = await enqueueExistingFileTranslationJob({
      organizationId: "org_1",
      jobId: "job_queued",
      jobQueue: { enqueue: jobQueueEnqueueMock } as never,
    });

    expect(result).toEqual({
      ok: true,
      jobId: "job_queued",
      projectId: "project_1",
    });
    expect(jobQueueEnqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "translation",
        type: "file",
        jobId: "job_queued",
      }),
    );
  });

  it("records an automation trigger on the job before enqueue", async () => {
    selectLimitMock.mockResolvedValue([
      {
        id: "job_queued",
        projectId: "project_1",
        kind: "translation",
        status: "queued",
        type: "file",
        externalProviderKind: null,
      },
    ]);
    const trigger = {
      kind: "automation" as const,
      automationId: "auto-1",
      runId: "run-1",
      name: "Nightly Drive",
    };

    await expect(
      enqueueExistingFileTranslationJob({
        organizationId: "org_1",
        jobId: "job_queued",
        trigger,
        jobQueue: { enqueue: jobQueueEnqueueMock } as never,
      }),
    ).resolves.toEqual({
      ok: true,
      jobId: "job_queued",
      projectId: "project_1",
    });

    expect(updateSetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assigneeType: "agent",
        ownerUserId: null,
        generationProvenance: { trigger },
      }),
    );
  });
});
