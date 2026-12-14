/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
    10| * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  createRepositorySourceFileVersion,
  ensureRepositorySourceFile,
} from "@/lib/file-storage/records";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import type { TranslationFileImportEventData, TranslationJobEventData } from "@/lib/workflow/types";

const fixture = createAuthTestFixture();
const enqueueJob = vi.fn(async (event: TranslationJobEventData) => ({ ids: [event.jobId] }));
const enqueuedImports: TranslationFileImportEventData[] = [];

function serviceHeaders() {
  const password = env.WORKOS_COOKIE_PASSWORD;
  if (!password) {
    throw new Error("WORKOS_COOKIE_PASSWORD is required for internal iris route tests");
  }
  return {
    "content-type": "application/json",
    [GO_SVC_SERVICE_TOKEN_HEADER]: mintGoSvcServiceToken(password),
  };
}

const app = createApp({
  jobQueue: { enqueue: enqueueJob },
  translationFileImportQueue: {
    async enqueue(event: TranslationFileImportEventData) {
      enqueuedImports.push(event);
      return { ids: [`run_${enqueuedImports.length}`] };
    },
  },
});

async function postAction(
  action: string,
  payload: Record<string, unknown>,
  headers = serviceHeaders(),
) {
  return app.request("/api/internal/iris/project-action", {
    method: "POST",
    headers,
    body: JSON.stringify({ action, payload }),
  });
}

async function seedNativeProject(identity = fixture.createWorkosIdentity()) {
  const created = await fixture.createLocalWorkosIdentity(identity);
  const { organization, user } = created;
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Iris native",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  return { ...created, project: project! };
}

async function seedOtherTeamProject(organizationId: string, createdByUserId: string) {
  const [team] = await db
    .insert(schema.teams)
    .values({
      organizationId,
      slug: `other-${randomUUID().slice(0, 8)}`,
      name: "Other team",
    })
    .returning();
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId,
      teamId: team!.id,
      createdByUserId,
      name: "Other team project",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  return { team: team!, project: project! };
}

describe("internal iris project-action route", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    enqueuedImports.length = 0;
    await fixture.cleanup();
  });

  it("rejects requests without the go-svc service token", async () => {
    const response = await app.request("/api/internal/iris/project-action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "upload_file", payload: {} }),
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "unauthorized" });
  });

  it("rejects a wrong service token", async () => {
    const response = await postAction(
      "upload_file",
      {},
      {
        "content-type": "application/json",
        [GO_SVC_SERVICE_TOKEN_HEADER]: "deadbeef",
      },
    );
    expect(response.status).toBe(401);
  });

  it("rejects a missing action or payload", async () => {
    const response = await app.request("/api/internal/iris/project-action", {
      method: "POST",
      headers: serviceHeaders(),
      body: JSON.stringify({ action: "upload_file" }),
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_request_body",
      message: "Invalid project action",
    });
  });

  it("rejects unknown actions and incomplete identity", async () => {
    const unknown = await postAction("explode", {
      organizationId: randomUUID(),
      userId: randomUUID(),
      projectId: `project_${randomUUID()}`,
    });
    expect(unknown.status).toBe(400);
    await expect(unknown.json()).resolves.toMatchObject({ error: "unknown_project_action" });

    const missing = await postAction("upload_file", { organizationId: randomUUID() });
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      error: "invalid_request_body",
      message: "organization, user, and project are required",
    });
  });

  it.each(["job_action", "create_job", "qa_start", "import_queries"])(
    "no longer runs %s, which go-svc does itself",
    async (action) => {
      const { organization, user, project } = await seedNativeProject();
      const response = await postAction(action, {
        organizationId: organization.id,
        userId: user.id,
        projectId: project.id,
      });
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error: "unknown_project_action" });
    },
  );

  it("does not run an action against a project from another organization", async () => {
    const owned = await seedNativeProject();
    const other = await seedNativeProject();
    const response = await postAction("upload_file", {
      organizationId: owned.organization.id,
      userId: owned.user.id,
      projectId: other.project.id,
      sourcePath: "app.json",
      contentBase64: Buffer.from("{}").toString("base64"),
    });
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "project_not_found" });
  });

  it.each(["notes.exe", "locales/README"])(
    "rejects an upload to %s, which is not a supported source format",
    async (sourcePath) => {
      const { organization, user, project } = await seedNativeProject();
      const storedFile = await insertStoredSourceFile({
        organizationId: organization.id,
        projectId: project.id,
        filename: sourcePath.split("/").pop(),
        contentType: "application/octet-stream",
        sourceKind: "repository_file",
      });
      const response = await postAction("upload_file", {
        organizationId: organization.id,
        userId: user.id,
        projectId: project.id,
        sourcePath,
        storedFileId: storedFile.id,
      });
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "unsupported_translation_source_file",
        message: "Unsupported source file",
        details: { filename: sourcePath },
      });
      const versions = await db
        .select({ id: schema.repositorySourceFileVersions.id })
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.projectId, project.id));
      expect(versions).toEqual([]);
    },
  );

  it("records a source file version for the file go-svc stored", async () => {
    const { organization, user, project } = await seedNativeProject();
    const sourcePath = "assets/hero.jpg";
    const storedFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "hero.jpg",
      contentType: "image/jpeg",
      sourceKind: "repository_file",
      metadata: { sourcePath },
    });
    const response = await postAction("upload_file", {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
      sourcePath,
      storedFileId: storedFile.id,
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      result: { sourcePath, fileId: storedFile.id },
    });
    const versions = await db
      .select({
        sourcePath: schema.repositorySourceFileVersions.sourcePath,
        storedFileId: schema.repositorySourceFileVersions.storedFileId,
      })
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.projectId, project.id));
    expect(versions).toEqual([{ sourcePath, storedFileId: storedFile.id }]);
  });

  it("validates file, job, and settings payloads before calling workflows", async () => {
    const { organization, user, project } = await seedNativeProject();
    const identity = {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
    };

    const upload = await postAction("upload_file", identity);
    expect(upload.status).toBe(400);
    await expect(upload.json()).resolves.toMatchObject({ error: "invalid_request_body" });

    const download = await postAction("download_file", { ...identity, sourcePath: "app.json" });
    expect(download.status).toBe(400);
    await expect(download.json()).resolves.toMatchObject({ error: "invalid_request_body" });

    const settings = await postAction("file_settings_get", { ...identity, kind: "unknown" });
    expect(settings.status).toBe(400);
    await expect(settings.json()).resolves.toMatchObject({ error: "invalid_request_body" });

    const missingFile = await postAction("translate_file", {
      ...identity,
      sourcePath: "missing.json",
      locales: ["fr-FR"],
    });
    expect(missingFile.status).toBe(404);
    await expect(missingFile.json()).resolves.toMatchObject({ error: "source_file_not_found" });

    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it("hides another team's native project from developers who cannot GET it", async () => {
    const admin = await seedNativeProject();
    const developer = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(admin.identity.organization, "developer"),
    );
    await db.insert(schema.teamMemberships).values({
      teamId: admin.project.teamId!,
      userId: developer.user.id,
      role: "member",
    });
    const other = await seedOtherTeamProject(admin.organization.id, admin.user.id);

    const identity = {
      organizationId: admin.organization.id,
      userId: developer.user.id,
      projectId: other.project.id,
    };

    const download = await postAction("download_file", {
      ...identity,
      sourcePath: "app.json",
      locale: "fr-FR",
    });
    expect(download.status).toBe(404);
    await expect(download.json()).resolves.toMatchObject({ error: "project_not_found" });

    const upload = await postAction("upload_file", {
      ...identity,
      sourcePath: "app.json",
      contentBase64: Buffer.from("{}").toString("base64"),
    });
    expect(upload.status).toBe(404);
  });

  it("enqueues translation imports onto the named version branch", async () => {
    const { organization, user, project } = await seedNativeProject();
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      name: "feature-checkout",
      clone: false,
    });
    expect(created.ok).toBe(true);
    const source = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "en.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/en.json" },
    });
    await createRepositorySourceFileVersion({
      storedFile: source,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });
    // go-svc stores the uploaded translation file and passes its id.
    const translation = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "fr.json",
      contentType: "application/json",
      sourceKind: "tms_file",
    });

    const identity = {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      locale: "fr-FR",
      branch: "feature-checkout",
    };
    const missingFile = await postAction("import_translations", identity);
    expect(missingFile.status).toBe(400);

    const response = await postAction("import_translations", {
      ...identity,
      storedFileId: translation.id,
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      result: { import: { id: translation.id, status: "queued", locale: "fr-FR" } },
    });
    expect(enqueuedImports).toHaveLength(1);
    expect(enqueuedImports[0]).toMatchObject({
      organizationId: organization.id,
      projectId: project.id,
      storedFileId: translation.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      branchName: "feature-checkout",
      translationFilename: "fr.json",
      importStatus: "needs_review",
      protections: { allowEqualToSource: false, overwriteApproved: false },
    });
    // Sent without a status: the import reads back the default it ran with.
    const [stored] = await db
      .select({ metadata: schema.storedFiles.metadata })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, translation.id));
    expect(stored?.metadata).toMatchObject({ importStatus: "needs_review" });
  });

  it("lets only approvers import as approved, and records the status the import runs with", async () => {
    const { organization, user, project, identity: admin } = await seedNativeProject();
    const translator = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(admin.organization, "translator"),
    );
    await db.insert(schema.teamMemberships).values({
      teamId: project.teamId!,
      userId: translator.user.id,
      role: "member",
    });
    const source = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "en.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/en.json" },
    });
    await createRepositorySourceFileVersion({ storedFile: source, sourcePath: "locales/en.json" });

    const importAs = async (userId: string) => {
      const translation = await insertStoredSourceFile({
        organizationId: organization.id,
        projectId: project.id,
        filename: "fr.json",
        contentType: "application/json",
        sourceKind: "tms_file",
        metadata: { sourcePath: "locales/en.json", importStatus: "approved" },
      });
      const response = await postAction("import_translations", {
        organizationId: organization.id,
        userId,
        projectId: project.id,
        sourcePath: "locales/en.json",
        locale: "fr-FR",
        storedFileId: translation.id,
        status: "approved",
        overwriteApproved: true,
      });
      expect(response.status).toBe(201);
      const [row] = await db
        .select({ metadata: schema.storedFiles.metadata })
        .from(schema.storedFiles)
        .where(eq(schema.storedFiles.id, translation.id));
      return row?.metadata;
    };

    expect(await importAs(user.id)).toMatchObject({ importStatus: "approved" });
    expect(await importAs(translator.user.id)).toMatchObject({
      sourcePath: "locales/en.json",
      importStatus: "needs_review",
    });
    expect(enqueuedImports.map((queued) => queued.importStatus)).toEqual([
      "approved",
      "needs_review",
    ]);
    expect(enqueuedImports[0]?.protections).toEqual({
      allowEqualToSource: false,
      overwriteApproved: true,
    });
  });

  it("translates the named version branch instead of the newest upload of the same path", async () => {
    const { organization, user, project } = await seedNativeProject();
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      name: "feature-checkout",
      clone: false,
    });
    expect(created.ok).toBe(true);

    const cloneStored = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "en.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/en.json" },
    });
    await createRepositorySourceFileVersion({
      storedFile: cloneStored,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const identity = {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      locales: ["fr-FR"],
    };

    const onMain = await postAction("translate_file", identity);
    expect(onMain.status).toBe(404);
    await expect(onMain.json()).resolves.toMatchObject({ error: "source_file_not_found" });

    const onClone = await postAction("translate_file", {
      ...identity,
      branch: "feature-checkout",
    });
    expect(onClone.status).toBe(201);
    const body = (await onClone.json()) as { result: { jobId?: string } };
    expect(body.result.jobId).toEqual(expect.stringMatching(/^job_/));
    const jobs = await db
      .select({ id: schema.jobs.id, inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, project.id));
    expect(jobs).toEqual([
      expect.objectContaining({
        id: body.result.jobId,
        inputPayload: expect.objectContaining({
          sourceFileId: cloneStored.id,
          branch: "feature-checkout",
        }),
      }),
    ]);
  });

  it("patches file settings onto the named version branch and leaves main alone", async () => {
    const { organization, user, project } = await seedNativeProject();
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const response = await postAction("file_settings_patch", {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branch: "feature-checkout",
      kind: "placeholder",
      settings: { messageFormat: "icu" },
    });
    expect(response.status).toBe(200);

    const rows = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        messageFormat: schema.repositorySourceFiles.messageFormat,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const byBranch = Object.fromEntries(rows.map((row) => [row.branchName, row.messageFormat]));
    expect(byBranch.main).toBe("auto");
    expect(byBranch["feature-checkout"]).toBe("icu");
  });

  it("patches segmentation onto the named version branch and leaves main alone", async () => {
    const { organization, user, project } = await seedNativeProject();
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const response = await postAction("file_settings_patch", {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branch: "feature-checkout",
      kind: "segmentation",
      settings: { enabled: true, template: "markdown", customSrxXml: null },
    });
    expect(response.status).toBe(200);

    const rows = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        segmentationSettings: schema.repositorySourceFiles.segmentationSettings,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const byBranch = Object.fromEntries(
      rows.map((row) => [row.branchName, row.segmentationSettings]),
    );
    expect(byBranch.main?.enabled ?? false).toBe(false);
    expect(byBranch["feature-checkout"]).toMatchObject({ enabled: true, template: "markdown" });
  });
});
