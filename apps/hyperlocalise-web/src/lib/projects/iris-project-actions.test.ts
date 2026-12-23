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
import { and, eq } from "drizzle-orm";

import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const mocks = vi.hoisted(() => ({
  loadProjectOfficeTranslationDownload: vi.fn(),
  loadProjectPdfTranslationDownload: vi.fn(),
  loadProjectSourceFormatTranslationDownload: vi.fn(),
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  loadProjectLottieTranslationDownload: vi.fn(),
  importBilingualFile: vi.fn(),
  generateContentEditorAiRecommendation: vi.fn(),
  enqueueSourceFileIngestAfterUpload: vi.fn(async () => ({
    enqueued: true as const,
    workflowRunIds: ["run_1"],
  })),
}));

vi.mock("@/lib/translation/content-editor-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/content-editor-core")>()),
  generateContentEditorAiRecommendation: mocks.generateContentEditorAiRecommendation,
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

/** Gives the seeded person a role in the owning team, which is limited to `locales`. */
async function limitOwningTeam(
  seeded: Awaited<ReturnType<typeof seedNativeProject>>,
  locales: string[],
  role: "translator" | "developer" = "translator",
) {
  await db
    .update(schema.organizationMemberships)
    .set({ role })
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, seeded.organization.id),
        eq(schema.organizationMemberships.userId, seeded.user.id),
      ),
    );
  await db
    .insert(schema.teamMemberships)
    .values({ teamId: seeded.project.teamId!, userId: seeded.user.id, role: "member" })
    .onConflictDoNothing();
  await db
    .update(schema.projects)
    .set({ owningTeamLocales: locales, targetLocales: ["fr-FR", "de-DE"] })
    .where(eq(schema.projects.id, seeded.project.id));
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
    );

    expect(result).toEqual({
      status: 500,
      body: {
        error: "lottie_export_failed",
        message: "Could not write translations into the Lottie animation.",
      },
    });
  });

  it("refuses a language outside the owning team's limit", async () => {
    const seeded = await seedNativeProject();
    await limitOwningTeam(seeded, ["fr-FR"]);

    const refused = await runIrisProjectAction("download_file", {
      ...downloadPayload(seeded, "locales/en.json"),
      locale: "de-DE",
    });
    expect(refused).toMatchObject({ status: 403, body: { error: "project_grant_forbidden" } });

    mocks.loadProjectSourceFormatTranslationDownload.mockResolvedValue({
      kind: "file",
      content: new TextEncoder().encode("{}"),
    });
    const allowed = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "locales/en.json"),
    );
    expect(allowed.status).toBe(200);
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

    const result = await runIrisProjectAction("queue_source_ingest", {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      projectId: seeded.project.id,
      sourceFileVersionId: versionId,
    });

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

    const missing = await runIrisProjectAction("queue_source_ingest", {
      ...payload,
      sourceFileVersionId: versionId,
    });
    expect(missing.status).toBe(404);

    const malformed = await runIrisProjectAction("queue_source_ingest", {
      ...payload,
      sourceFileVersionId: "nope",
    });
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
      seeded,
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

    const result = await runIrisProjectAction("import_bilingual", payload);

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
    const result = await runIrisProjectAction("import_bilingual", payload);
    expect(result).toMatchObject({
      status: 409,
      body: { error: "protected_branch", message: "This branch is protected." },
    });
  });

  it("imports only the languages the owning team is limited to", async () => {
    const { seeded, payload } = await seedImport();
    await limitOwningTeam(seeded, ["fr-FR"], "developer");
    mocks.importBilingualFile.mockResolvedValue(ok({ imported: 1 }));

    const refused = await runIrisProjectAction("import_bilingual", {
      ...payload,
      locale: "de-DE",
      status: "approved",
    });
    expect(refused).toMatchObject({ status: 403, body: { error: "project_grant_forbidden" } });
    expect(mocks.importBilingualFile).not.toHaveBeenCalled();

    const allowed = await runIrisProjectAction("import_bilingual", {
      ...payload,
      status: "approved",
      overwriteApproved: false,
    });
    expect(allowed.status).toBe(200);
    // A developer may not approve, so the import runs for review.
    expect(mocks.importBilingualFile).toHaveBeenCalledWith(
      expect.objectContaining({
        locale: "fr-FR",
        status: "needs_review",
        protections: { allowEqualToSource: false, overwriteApproved: false },
      }),
    );
  });

  it("refuses a translator, who may not import files", async () => {
    const { seeded, payload } = await seedImport();
    await limitOwningTeam(seeded, ["fr-FR"], "translator");

    const refused = await runIrisProjectAction("import_bilingual", {
      ...payload,
      overwriteApproved: false,
    });

    expect(refused).toMatchObject({ status: 403, body: { error: "forbidden" } });
    expect(mocks.importBilingualFile).not.toHaveBeenCalled();
  });

  it("refuses to replace approved text for someone who may not approve", async () => {
    const { seeded, payload } = await seedImport();
    await limitOwningTeam(seeded, ["fr-FR"], "developer");

    const refused = await runIrisProjectAction("import_bilingual", {
      ...payload,
      overwriteApproved: true,
    });

    expect(refused).toMatchObject({
      status: 403,
      body: { error: "overwrite_approved_forbidden" },
    });
    expect(mocks.importBilingualFile).not.toHaveBeenCalled();
  });

  it("lets an approver replace approved text", async () => {
    const { payload } = await seedImport();
    mocks.importBilingualFile.mockResolvedValue(ok({ imported: 1 }));

    const result = await runIrisProjectAction("import_bilingual", {
      ...payload,
      status: "approve_changed",
      overwriteApproved: true,
    });

    expect(result.status).toBe(200);
    expect(mocks.importBilingualFile).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "approve_changed",
        protections: { allowEqualToSource: false, overwriteApproved: true },
      }),
    );
  });

  it.each([{ storedFileId: "file_missing" }, { locale: " " }, { status: "done" }])(
    "refuses a request with %o",
    async (change) => {
      const { payload } = await seedImport();
      const result = await runIrisProjectAction("import_bilingual", { ...payload, ...change });
      expect(result).toMatchObject({ status: 400, body: { error: "invalid_request_body" } });
      expect(mocks.importBilingualFile).not.toHaveBeenCalled();
    },
  );
});

describe("runIrisProjectAction editor_suggestion", () => {
  beforeEach(() => {
    mocks.generateContentEditorAiRecommendation.mockReset();
    mocks.generateContentEditorAiRecommendation.mockResolvedValue(ok({ aiSuggestion: "Bonjour" }));
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  const suggest = (
    seeded: Awaited<ReturnType<typeof seedNativeProject>>,
    payload: Record<string, unknown> = {},
  ) =>
    runIrisProjectAction("editor_suggestion", {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      key: "greeting",
      sourceText: "Hello",
      context: null,
      maxLength: 20,
      ...payload,
    });

  it("answers what the web editor would, for the person who asked", async () => {
    const seeded = await seedNativeProject();

    expect(await suggest(seeded)).toEqual({
      status: 200,
      body: { result: { aiSuggestion: "Bonjour" } },
    });
    expect(mocks.generateContentEditorAiRecommendation).toHaveBeenCalledWith({
      projectId: seeded.project.id,
      organizationId: seeded.organization.id,
      actorUserId: seeded.user.id,
      sourcePath: "locales/en.json",
      filename: "en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      key: "greeting",
      sourceText: "Hello",
      context: null,
      maxLength: 20,
      acceptsMachineTranslation: true,
    });
  });

  it("needs edit on the target language", async () => {
    const seeded = await seedNativeProject();
    await limitOwningTeam(seeded, ["fr-FR"]);

    expect((await suggest(seeded)).status).toBe(200);
    expect(await suggest(seeded, { targetLocale: "de-DE" })).toMatchObject({
      status: 403,
      body: { error: "project_grant_forbidden" },
    });
    expect(mocks.generateContentEditorAiRecommendation).toHaveBeenCalledTimes(1);
  });

  it("refuses an empty source text", async () => {
    expect(await suggest(await seedNativeProject(), { sourceText: "" })).toMatchObject({
      status: 400,
      body: { error: "invalid_request_body" },
    });
  });

  it.each([
    ["ai_recommendation_failed", 400],
    ["ai_features_required", 403],
    ["ai_credit_exhausted", 402],
    ["ai_features_check_failed", 503],
  ])("passes on %s as %i", async (code, status) => {
    mocks.generateContentEditorAiRecommendation.mockResolvedValue(err({ code, message: "Why." }));

    expect(await suggest(await seedNativeProject())).toEqual({
      status,
      body: { error: code, message: "Why." },
    });
  });
});
