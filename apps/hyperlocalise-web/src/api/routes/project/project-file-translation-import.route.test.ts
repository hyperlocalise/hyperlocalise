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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { db, schema } from "@/lib/database/client";
import type { TranslationFileImportEventData } from "@/lib/workflow/types";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

import { projectBranchService } from "@/lib/projects/branches/project-branch-service";

import { createProjectTestFixture } from "./project.fixture";
import { createMemoryFileStorageAdapter } from "../public-files/public-files.fixture";

const { enqueueFileTranslationsImportedActivityMock, resolveApiAuthContextFromSessionMock } =
  vi.hoisted(() => ({
    enqueueFileTranslationsImportedActivityMock: vi.fn(),
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
  }));

vi.mock("@/lib/activity-log/file-segment-events", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/activity-log/file-segment-events")>();
  return {
    ...actual,
    enqueueFileTranslationsImportedActivity: enqueueFileTranslationsImportedActivityMock,
  };
});

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

const enqueuedImports: TranslationFileImportEventData[] = [];
const translationFileImportQueue = {
  async enqueue(event: TranslationFileImportEventData) {
    enqueuedImports.push(event);
    return { ids: [`run_${enqueuedImports.length}`] };
  },
};
const fileStorageAdapter = createMemoryFileStorageAdapter();
const app = createApp({ fileStorageAdapter, translationFileImportQueue });
const projectFixture = createProjectTestFixture();

async function createNativeProject(targetLocales: string[]) {
  const admin = projectFixture.createWorkosIdentityWithRole("admin");
  const headers = await projectFixture.authHeadersFor(admin);
  const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
  const userId = globalThis.__testApiAuthContext!.user.localUserId;
  const projectId = `project_${randomUUID()}`;

  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId,
    teamId: null,
    createdByUserId: userId,
    name: "Native Project",
    description: "",
    translationContext: "",
    source: "native",
    sourceLocale: "en",
    targetLocales,
  });

  return { admin, headers, organizationId, projectId, userId };
}

async function postImport(input: {
  slug: string;
  projectId: string;
  sourcePath: string;
  locale: string;
  file: File;
  headers: Record<string, string>;
  branch?: string;
  status?: string;
  overwriteApproved?: boolean;
}) {
  const form = new FormData();
  form.set("sourcePath", input.sourcePath);
  form.set("locale", input.locale);
  form.set("file", input.file);
  if (input.branch) {
    form.set("branch", input.branch);
  }
  if (input.status) {
    form.set("status", input.status);
  }
  if (input.overwriteApproved) {
    form.set("overwriteApproved", "true");
  }

  return app.request(
    `/api/orgs/${encodeURIComponent(input.slug)}/projects/${encodeURIComponent(input.projectId)}/files/translations/import`,
    { method: "POST", body: form, headers: input.headers },
  );
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  enqueuedImports.length = 0;
  await projectFixture.cleanup();
});

describe("project file translation import route", () => {
  it("stores the file and enqueues an import for a native source file", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr", "de"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Bonjour"}'], "en.json", { type: "application/json" }),
      headers,
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { import: { id: string } };
    expect(body).toEqual({
      import: {
        id: expect.any(String),
        status: "queued",
        sourcePath: "locales/en.json",
        locale: "fr",
        importStatus: "needs_review",
      },
    });

    expect(enqueuedImports).toHaveLength(1);
    expect(enqueuedImports[0]).toMatchObject({
      organizationId,
      projectId,
      storedFileId: body.import.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      branchName: "main",
      importStatus: "needs_review",
      protections: { allowEqualToSource: false, overwriteApproved: false },
    });
    expect(enqueueFileTranslationsImportedActivityMock).not.toHaveBeenCalled();

    const storedFiles = await db
      .select({ role: schema.storedFiles.role })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.projectId, projectId));
    expect(storedFiles).toHaveLength(1);
    expect(storedFiles[0]?.role).toBe("reference");
  });

  it("imports a file the browser staged in blob storage and removes the staged copy", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    const stagedPathname = `staged-uploads/projects/${projectId}/${randomUUID()}/fr.json`;
    await fileStorageAdapter.put({
      key: stagedPathname,
      body: Buffer.from('{"greeting":"Bonjour"}'),
      contentType: "application/json",
    });

    const form = new FormData();
    form.set("sourcePath", "locales/en.json");
    form.set("locale", "fr");
    form.set("uploadPathname", stagedPathname);
    form.set("filename", "fr.json");
    const response = await app.request(
      `/api/orgs/${encodeURIComponent(admin.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(projectId)}/files/translations/import`,
      { method: "POST", body: form, headers },
    );

    expect(response.status).toBe(200);
    expect(enqueuedImports).toHaveLength(1);
    expect(enqueuedImports[0]).toMatchObject({
      translationFilename: "fr.json",
      targetLocale: "fr",
    });
    expect(await fileStorageAdapter.get({ keyOrUrl: stagedPathname })).toBeNull();
  });

  it("rejects a staged pathname from another project", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    const stagedPathname = `staged-uploads/projects/project_other/${randomUUID()}/fr.json`;
    await fileStorageAdapter.put({
      key: stagedPathname,
      body: Buffer.from("{}"),
      contentType: "application/json",
    });

    const form = new FormData();
    form.set("sourcePath", "locales/en.json");
    form.set("locale", "fr");
    form.set("uploadPathname", stagedPathname);
    form.set("filename", "fr.json");
    const response = await app.request(
      `/api/orgs/${encodeURIComponent(admin.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(projectId)}/files/translations/import`,
      { method: "POST", body: form, headers },
    );

    expect(response.status).toBe(400);
    expect(enqueuedImports).toHaveLength(0);
    expect(await fileStorageAdapter.get({ keyOrUrl: stagedPathname })).not.toBeNull();
  });

  it("lets only approvers import as approved, and passes the overwrite choice", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    const slug = admin.organization.slug ?? "missing-slug";
    const file = () =>
      new File(['{"greeting":"Bonjour"}'], "fr.json", { type: "application/json" });

    const asAdmin = await postImport({
      slug,
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: file(),
      headers,
      status: "approved",
      overwriteApproved: true,
    });
    expect(asAdmin.status).toBe(200);
    expect(enqueuedImports[0]).toMatchObject({
      importStatus: "approved",
      protections: { allowEqualToSource: false, overwriteApproved: true },
    });

    const translator = projectFixture.createWorkosIdentityForOrganization(
      admin.organization,
      "translator",
    );
    const translatorHeaders = await projectFixture.authHeadersFor(translator);
    const translatorUserId = globalThis.__testApiAuthContext!.user.localUserId;
    const [team] = await db
      .insert(schema.teams)
      .values({ organizationId, name: "Translators", slug: `translators-${randomUUID()}` })
      .returning();
    await db.insert(schema.teamMemberships).values({
      teamId: team.id,
      userId: translatorUserId,
      role: "member",
    });
    await db
      .update(schema.projects)
      .set({ teamId: team.id })
      .where(eq(schema.projects.id, projectId));

    const asTranslator = await postImport({
      slug,
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: file(),
      headers: translatorHeaders,
      status: "approved",
    });
    expect(asTranslator.status).toBe(200);
    await expect(asTranslator.json()).resolves.toMatchObject({
      import: { importStatus: "needs_review" },
    });
    expect(enqueuedImports[1]?.importStatus).toBe("needs_review");
  });

  it("queues an import as translated and reads its state back", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    const slug = admin.organization.slug ?? "missing-slug";

    const response = await postImport({
      slug,
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Bonjour"}'], "fr.json", { type: "application/json" }),
      headers,
      status: "needs_review",
    });
    expect(response.status).toBe(200);
    const { import: started } = (await response.json()) as { import: { id: string } };
    expect(enqueuedImports[0]?.importStatus).toBe("needs_review");

    const importPath = `/api/orgs/${encodeURIComponent(slug)}/projects/${encodeURIComponent(projectId)}/files/translations/import/${started.id}`;
    const queued = await app.request(importPath, { headers });
    expect(queued.status).toBe(200);
    await expect(queued.json()).resolves.toEqual({
      import: {
        id: started.id,
        filename: "fr.json",
        sourcePath: "locales/en.json",
        locale: "fr",
        importStatus: "needs_review",
        state: { status: "queued" },
      },
    });

    const { recordTranslationFileImportState } =
      await import("@/lib/projects/files/translation-file-import-state");
    await recordTranslationFileImportState({
      organizationId,
      storedFileId: started.id,
      state: { status: "imported", imported: 4, empty: 1, unmatched: 0 },
    });
    const finished = await app.request(importPath, { headers });
    await expect(finished.json()).resolves.toMatchObject({
      import: { state: { status: "imported", imported: 4, empty: 1, unmatched: 0 } },
    });
  });

  it("accepts an XLIFF file for a JSON source and rejects other formats", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    const slug = admin.organization.slug ?? "missing-slug";

    const mismatch = await postImport({
      slug,
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['msgid "a"'], "fr.po", { type: "text/plain" }),
      headers,
    });
    expect(mismatch.status).toBe(400);
    await expect(mismatch.json()).resolves.toMatchObject({
      error: "translation_file_format_mismatch",
    });
    expect(enqueuedImports).toHaveLength(0);

    const xliff = await postImport({
      slug,
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "client-fr.xliff", { type: "application/xliff+xml" }),
      headers,
    });
    expect(xliff.status).toBe(200);
    expect(enqueuedImports[0]).toMatchObject({
      sourcePath: "locales/en.json",
      translationFilename: "client-fr.xliff",
    });
  });

  it("returns not found for an import from another project", async () => {
    const { admin, headers, projectId } = await createNativeProject(["fr"]);
    const response = await app.request(
      `/api/orgs/${encodeURIComponent(admin.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(projectId)}/files/translations/import/${randomUUID()}`,
      { headers },
    );
    expect(response.status).toBe(404);
  });

  it("rejects an unsupported translation file format", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "Dockerfile",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "Dockerfile",
      locale: "fr",
      file: new File(["FROM node"], "Dockerfile", { type: "text/plain" }),
      headers,
    });

    expect(response.status).toBe(400);
    expect(enqueuedImports).toHaveLength(0);
  });

  it("returns not found when the source file does not exist", async () => {
    const { admin, headers, projectId } = await createNativeProject(["fr"]);

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Bonjour"}'], "en.json", { type: "application/json" }),
      headers,
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "source_file_not_found" });
    expect(enqueuedImports).toHaveLength(0);
  });

  it("rejects a locale that is not a project target locale", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "es",
      file: new File(['{"greeting":"Hola"}'], "en.json", { type: "application/json" }),
      headers,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "invalid_target_locale" });
    expect(enqueuedImports).toHaveLength(0);
  });

  it("enqueues an import onto the named version branch instead of main", async () => {
    const { admin, headers, organizationId, projectId, userId } = await createNativeProject(["fr"]);
    await projectBranchService.ensureDefaultBranch({
      organizationId,
      projectId,
      createdByUserId: userId,
    });
    const created = await projectBranchService.create({
      organizationId,
      projectId,
      createdByUserId: userId,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Salut"}'], "en.json", { type: "application/json" }),
      headers,
      branch: "feature-checkout",
    });

    expect(response.status).toBe(200);
    expect(enqueuedImports).toHaveLength(1);
    expect(enqueuedImports[0]).toMatchObject({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      branchName: "feature-checkout",
    });
  });

  it("does not import a version-branch file by looking up main", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Salut"}'], "en.json", { type: "application/json" }),
      headers,
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "source_file_not_found" });
    expect(enqueuedImports).toHaveLength(0);
  });

  it("rejects imports onto a protected branch", async () => {
    const { admin, headers, organizationId, projectId, userId } = await createNativeProject(["fr"]);
    await projectBranchService.ensureDefaultBranch({
      organizationId,
      projectId,
      createdByUserId: userId,
    });
    const protectedBranch = await projectBranchService.update({
      projectId,
      name: "main",
      isProtected: true,
    });
    expect(protectedBranch.ok).toBe(true);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Bonjour"}'], "en.json", { type: "application/json" }),
      headers,
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "protected_branch" });
    expect(enqueuedImports).toHaveLength(0);
  });

  it("rejects an import onto a branch that is not there", async () => {
    const { admin, headers, organizationId, projectId, userId } = await createNativeProject(["fr"]);
    await projectBranchService.ensureDefaultBranch({
      organizationId,
      projectId,
      createdByUserId: userId,
    });
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });

    const response = await postImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(['{"greeting":"Salut"}'], "en.json", { type: "application/json" }),
      headers,
      branch: "feature-checkout",
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "branch_not_found" });
    expect(enqueuedImports).toHaveLength(0);
  });
});
