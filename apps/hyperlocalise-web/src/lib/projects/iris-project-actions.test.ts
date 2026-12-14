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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const mocks = vi.hoisted(() => ({
  loadProjectOfficeTranslationDownload: vi.fn(),
  loadProjectPdfTranslationDownload: vi.fn(),
  loadProjectSourceFormatTranslationDownload: vi.fn(),
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  loadProjectLottieTranslationDownload: vi.fn(),
  importBilingualFile: vi.fn(),
  enqueueJobFailedActivity: vi.fn(async () => undefined),
  enqueueJobRetriedActivity: vi.fn(async () => undefined),
  enqueueJobUpdatedActivity: vi.fn(async () => undefined),
  enqueueSourceFileIngestAfterUpload: vi.fn(async () => ({
    enqueued: true as const,
    workflowRunIds: ["run_1"],
  })),
}));

vi.mock("@/lib/projects/files/source-file-ingest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/source-file-ingest")>()),
  enqueueSourceFileIngestAfterUpload: (...args: unknown[]) =>
    mocks.enqueueSourceFileIngestAfterUpload(...(args as [])),
}));

vi.mock("@/lib/projects/files/project-file-imports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/project-file-imports")>()),
  importBilingualFile: (...args: unknown[]) => mocks.importBilingualFile(...args),
}));

vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/job-automation-events")>()),
  enqueueJobFailedActivity: mocks.enqueueJobFailedActivity,
  enqueueJobRetriedActivity: mocks.enqueueJobRetriedActivity,
  enqueueJobUpdatedActivity: mocks.enqueueJobUpdatedActivity,
}));

vi.mock("@/lib/projects/files/office-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/office-translation-download")>()),
  loadProjectOfficeTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectOfficeTranslationDownload(...args),
}));

vi.mock("@/lib/projects/files/pdf-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/pdf-translation-download")>()),
  loadProjectPdfTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectPdfTranslationDownload(...args),
}));

vi.mock("@/lib/projects/files/source-format-translation-download", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/files/source-format-translation-download")
  >()),
  loadProjectSourceFormatTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectSourceFormatTranslationDownload(...args),
}));

vi.mock("@/lib/projects/translations/project-translation-service", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/translations/project-translation-service")
  >()),
  loadProjectTranslationsAsPrefilledEntries: (...args: unknown[]) =>
    mocks.loadProjectTranslationsAsPrefilledEntries(...args),
}));

vi.mock("@/lib/projects/files/lottie-translation-download", () => ({
  loadProjectLottieTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectLottieTranslationDownload(...args),
}));

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();
const unusedDeps = {
  jobQueue: { enqueue: async () => ({ ids: [] }) },
  qaQueue: { enqueue: async () => ({ ids: [] }) },
  importQueue: { enqueue: async () => ({ ids: [] }) },
};

async function seedNativeProject() {
  const created = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(created.organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: created.organization.id,
      teamId: team.id,
      createdByUserId: created.user.id,
      name: "Iris download",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  return { ...created, project: project! };
}

function downloadPayload(
  seeded: Awaited<ReturnType<typeof seedNativeProject>>,
  sourcePath: string,
) {
  return {
    organizationId: seeded.organization.id,
    userId: seeded.user.id,
    projectId: seeded.project.id,
    sourcePath,
    locale: "fr-FR",
  };
}

describe("runIrisProjectAction download_file", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadProjectOfficeTranslationDownload.mockResolvedValue({ ok: true, value: null });
    mocks.loadProjectPdfTranslationDownload.mockResolvedValue({ ok: true, value: null });
    mocks.loadProjectSourceFormatTranslationDownload.mockResolvedValue(null);
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      truncated: false,
      maxKeyCount: 5_000,
      loadedKeyCount: 1,
      prefilled: { hello: "bonjour" },
    });
    mocks.loadProjectLottieTranslationDownload.mockResolvedValue({ ok: true, value: null });
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("refuses a string file it cannot write in its own format", async () => {
    mocks.loadProjectSourceFormatTranslationDownload.mockResolvedValue({ kind: "unavailable" });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "locales/app.json"),
      unusedDeps,
    );

    expect(result).toMatchObject({
      status: 422,
      body: { error: "translation_file_unavailable" },
    });
  });
  it("returns translation_not_found when the locale has no keys", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      truncated: false,
      maxKeyCount: 5_000,
      loadedKeyCount: 0,
      prefilled: {},
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "locales/app.json"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 404,
      body: {
        error: "translation_not_found",
        message: "No translations found for this locale",
      },
    });
    expect(mocks.loadProjectLottieTranslationDownload).not.toHaveBeenCalled();
  });

  it("returns the Lottie export bytes under the source filename", async () => {
    const lottieBytes = Buffer.from("PK\x03\x04lottie");
    mocks.loadProjectLottieTranslationDownload.mockResolvedValue({
      ok: true,
      value: {
        kind: "dotlottie",
        contentType: "application/zip+dotlottie",
        content: lottieBytes,
      },
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "animations/intro.lottie"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 200,
      body: {
        result: {
          filename: "intro.lottie",
          contentBase64: lottieBytes.toString("base64"),
        },
      },
    });
  });

  it("maps a Lottie export failure to lottie_export_failed", async () => {
    mocks.loadProjectLottieTranslationDownload.mockResolvedValue({
      ok: false,
      error: { code: "source_content_not_found" },
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "animations/intro.lottie"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 500,
      body: {
        error: "lottie_export_failed",
        message: "Could not write translations into the Lottie animation.",
      },
    });
  });

  it("returns an office translation before Lottie or JSON fallback", async () => {
    const officeBytes = Buffer.from("PK\x03\x04xlsx");
    mocks.loadProjectOfficeTranslationDownload.mockResolvedValue({
      ok: true,
      value: {
        content: officeBytes,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extension: ".xlsx",
        translatedKeyCount: 1,
      },
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "copy/strings.xlsx"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 200,
      body: {
        result: {
          filename: "strings.xlsx",
          contentBase64: officeBytes.toString("base64"),
        },
      },
    });
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.loadProjectLottieTranslationDownload).not.toHaveBeenCalled();
  });
});

describe("runIrisProjectAction job_action activity", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  async function insertJob(
    seeded: Awaited<ReturnType<typeof seedNativeProject>>,
    values: Partial<typeof schema.jobs.$inferInsert>,
  ) {
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        createdByUserId: seeded.user.id,
        kind: "translation",
        status: "running",
        assigneeType: "agent",
        inputPayload: {},
        ...values,
      })
      .returning();
    return job!;
  }

  function jobActionPayload(
    seeded: Awaited<ReturnType<typeof seedNativeProject>>,
    jobId: string,
    extra: Record<string, unknown>,
  ) {
    return {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      projectId: seeded.project.id,
      jobId,
      ...extra,
    };
  }

  const userActor = (userId: string) => ({
    actorCredentialId: null,
    actorKind: "user",
    actorUserId: userId,
  });

  it("logs a job marked failed", async () => {
    const seeded = await seedNativeProject();
    const job = await insertJob(seeded, {});

    const result = await runIrisProjectAction(
      "job_action",
      jobActionPayload(seeded, job.id, { action: "mark_failed" }),
      unusedDeps,
    );

    expect(result.status).toBe(200);
    expect(mocks.enqueueJobFailedActivity).toHaveBeenCalledWith({
      ...userActor(seeded.user.id),
      errorCode: "manual_failure",
      jobId: job.id,
      kind: "translation",
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      status: "failed",
    });
  });

  it("logs a failed job sent back to the queue", async () => {
    const seeded = await seedNativeProject();
    const job = await insertJob(seeded, { status: "failed" });

    const result = await runIrisProjectAction(
      "job_action",
      jobActionPayload(seeded, job.id, { action: "retry" }),
      unusedDeps,
    );

    expect(result.status).toBe(200);
    expect(mocks.enqueueJobRetriedActivity).toHaveBeenCalledWith({
      ...userActor(seeded.user.id),
      jobId: job.id,
      kind: "translation",
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      status: "queued",
    });
  });

  it("logs a due date change without the date itself", async () => {
    const seeded = await seedNativeProject();
    const job = await insertJob(seeded, { kind: "proofread", status: "waiting_for_review" });

    const result = await runIrisProjectAction(
      "job_action",
      jobActionPayload(seeded, job.id, { action: "due", dueAt: "2027-01-15T00:00:00.000Z" }),
      unusedDeps,
    );

    expect(result.status).toBe(200);
    expect(mocks.enqueueJobUpdatedActivity).toHaveBeenCalledWith({
      ...userActor(seeded.user.id),
      changedFields: ["dueAt"],
      jobId: job.id,
      kind: "proofread",
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
    });
  });

  it("logs nothing when the action is not available", async () => {
    const seeded = await seedNativeProject();
    const job = await insertJob(seeded, { status: "succeeded" });

    const result = await runIrisProjectAction(
      "job_action",
      jobActionPayload(seeded, job.id, { action: "mark_failed" }),
      unusedDeps,
    );

    expect(result.status).toBe(409);
    expect(mocks.enqueueJobFailedActivity).not.toHaveBeenCalled();
  });
});

describe("runIrisProjectAction queue_source_ingest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  async function seedVersion(seeded: Awaited<ReturnType<typeof seedNativeProject>>) {
    const storedFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      id: storedFileId,
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      createdByUserId: seeded.user.id,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: "vercel_blob",
      storageKey: `organizations/o/projects/p/files/${storedFileId}/en.json`,
      storageUrl: "https://blob.example/en.json",
      filename: "en.json",
      contentType: "application/json",
      byteSize: 2,
      sha256: "abc",
    });
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        sourcePath: "locales/en.json",
      })
      .returning();
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({
        repositorySourceFileId: sourceFile!.id,
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        sourcePath: "locales/en.json",
        storedFileId,
        sourceHash: "sha256:1",
        uploadSurface: "public_api",
      })
      .returning();
    return { storedFileId, versionId: version!.id };
  }

  it("queues the import of a stored source file version", async () => {
    const seeded = await seedNativeProject();
    const { storedFileId, versionId } = await seedVersion(seeded);

    const result = await runIrisProjectAction(
      "queue_source_ingest",
      {
        organizationId: seeded.organization.id,
        userId: seeded.user.id,
        projectId: seeded.project.id,
        sourceFileVersionId: versionId,
      },
      unusedDeps,
    );

    expect(result.status).toBe(202);
    expect(result.body).toEqual({
      result: { sourceFileVersionId: versionId, workflowRunIds: ["run_1"] },
    });
    expect(mocks.enqueueSourceFileIngestAfterUpload).toHaveBeenCalledWith({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      storedFileId,
      sourceFileVersionId: versionId,
      sourcePath: "locales/en.json",
      sourceHash: "sha256:1",
    });
  });

  it("refuses a version of another project or a malformed id", async () => {
    const seeded = await seedNativeProject();
    const other = await seedNativeProject();
    const { versionId } = await seedVersion(other);
    const payload = {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      projectId: seeded.project.id,
    };

    const missing = await runIrisProjectAction(
      "queue_source_ingest",
      { ...payload, sourceFileVersionId: versionId },
      unusedDeps,
    );
    expect(missing.status).toBe(404);

    const malformed = await runIrisProjectAction(
      "queue_source_ingest",
      { ...payload, sourceFileVersionId: "nope" },
      unusedDeps,
    );
    expect(malformed.status).toBe(400);
    expect(mocks.enqueueSourceFileIngestAfterUpload).not.toHaveBeenCalled();
  });
});

describe("runIrisProjectAction import_bilingual", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  async function seedImport() {
    const seeded = await seedNativeProject();
    const storedFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      id: storedFileId,
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      createdByUserId: seeded.user.id,
      role: "reference",
      sourceKind: "tms_file",
      storageProvider: "primary",
      storageKey: `organizations/o/projects/p/files/${storedFileId}/queue.csv`,
      storageUrl: "",
      filename: "queue.csv",
      contentType: "text/csv",
      byteSize: 2,
      sha256: "abc",
    });
    return {
      storedFileId,
      payload: {
        ...downloadPayload(seeded, "locales/en.json"),
        storedFileId,
        branch: " feature ",
        overwriteApproved: true,
      },
    };
  }

  it("imports the file go-svc stored", async () => {
    const { storedFileId, payload } = await seedImport();
    mocks.importBilingualFile.mockResolvedValue(ok({ imported: 2 }));

    const result = await runIrisProjectAction("import_bilingual", payload, unusedDeps);

    expect(result).toMatchObject({ status: 200, body: { result: { import: { imported: 2 } } } });
    expect(mocks.importBilingualFile).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: payload.organizationId,
        projectId: payload.projectId,
        userId: payload.userId,
        targetLocales: ["fr-FR"],
        sourcePath: "locales/en.json",
        locale: "fr-FR",
        branch: "feature",
        status: "needs_review",
        protections: { allowEqualToSource: false, overwriteApproved: true },
        storedFile: expect.objectContaining({ id: storedFileId, filename: "queue.csv" }),
      }),
    );
  });

  it("answers with the import's own status and code", async () => {
    const { payload } = await seedImport();
    mocks.importBilingualFile.mockResolvedValue(
      err({ status: 409, code: "protected_branch", message: "This branch is protected." }),
    );
    const result = await runIrisProjectAction("import_bilingual", payload, unusedDeps);
    expect(result).toMatchObject({
      status: 409,
      body: { error: "protected_branch", message: "This branch is protected." },
    });
  });

  it.each([{ storedFileId: "file_missing" }, { locale: " " }, { status: "done" }])(
    "refuses a request with %o",
    async (change) => {
      const { payload } = await seedImport();
      const result = await runIrisProjectAction(
        "import_bilingual",
        { ...payload, ...change },
        unusedDeps,
      );
      expect(result).toMatchObject({ status: 400, body: { error: "invalid_request_body" } });
      expect(mocks.importBilingualFile).not.toHaveBeenCalled();
    },
  );

  it("does not record a translation file as a source upload", async () => {
    const { payload } = await seedImport();
    const result = await runIrisProjectAction("upload_file", payload, unusedDeps);
    expect(result).toMatchObject({ status: 400, body: { error: "invalid_request_body" } });
  });
});
