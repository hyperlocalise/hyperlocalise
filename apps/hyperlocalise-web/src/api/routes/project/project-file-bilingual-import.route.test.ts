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
import { getFileStorageAdapter } from "@/lib/file-storage/get-file-storage-adapter";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

import { createProjectTestFixture } from "./project.fixture";

const { parseFilteredMock, importCatBilingualRowsMock, resolveApiAuthContextFromSessionMock } =
  vi.hoisted(() => ({
    parseFilteredMock: vi.fn(),
    importCatBilingualRowsMock: vi.fn(),
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
  }));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    editorExport: { parseFiltered: parseFilteredMock },
  }),
}));

vi.mock("@/lib/projects/content-editor/content-editor-bilingual-import-apply", () => ({
  importCatBilingualRows: (...args: unknown[]) => importCatBilingualRowsMock(...args),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

const app = createApp();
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

async function postBilingualImport(input: {
  slug: string;
  projectId: string;
  sourcePath: string;
  locale: string;
  file: File;
  headers: Record<string, string>;
  branch?: string;
  status?: string;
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
  return app.request(
    `/api/orgs/${encodeURIComponent(input.slug)}/projects/${encodeURIComponent(input.projectId)}/files/bilingual/import`,
    { method: "POST", body: form, headers: input.headers },
  );
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await projectFixture.cleanup();
});

describe("project file bilingual import route", () => {
  it("parses a bilingual export and imports matching strings", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    parseFilteredMock.mockResolvedValue({
      rows: [
        {
          key: "greeting",
          sourceText: "Hello",
          targetText: "Bonjour",
          sourceLocale: "en",
          targetLocale: "fr",
          sourcePath: "locales/en.json",
        },
      ],
    });
    importCatBilingualRowsMock.mockResolvedValue({
      matched: 1,
      imported: 1,
      skipped: 0,
      files: 1,
    });

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
      headers,
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      import: { matched: 1, imported: 1, skipped: 0, files: 1 },
    });
    expect(parseFilteredMock).toHaveBeenCalledWith(
      expect.objectContaining({ format: "xliff", filename: "queue-fr.xliff" }),
    );
    expect(importCatBilingualRowsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        sourcePath: "locales/en.json",
        targetLocale: "fr",
        branchName: undefined,
        status: "needs_review",
        protections: { allowEqualToSource: false, overwriteApproved: false },
      }),
    );
  });

  it("passes the chosen approval through and refuses an unknown one", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    parseFilteredMock.mockResolvedValue({
      rows: [
        {
          key: "greeting",
          sourceText: "Hello",
          targetText: "Bonjour",
          sourceLocale: "en",
          targetLocale: "fr",
          sourcePath: "locales/en.json",
        },
      ],
    });
    importCatBilingualRowsMock.mockResolvedValue({
      matched: 1,
      imported: 1,
      unchanged: 0,
      skipped: 0,
      files: 1,
    });
    const request = (status: string) =>
      postBilingualImport({
        slug: admin.organization.slug ?? "missing-slug",
        projectId,
        sourcePath: "locales/en.json",
        locale: "fr",
        file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
        headers,
        status,
      });

    expect((await request("needs_review")).status).toBe(200);
    expect(importCatBilingualRowsMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: "needs_review" }),
    );

    expect((await request("approve_everything")).status).toBe(400);
    expect(importCatBilingualRowsMock).toHaveBeenCalledTimes(1);
  });

  it("parses a bilingual export the browser staged in blob storage", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    parseFilteredMock.mockResolvedValue({
      rows: [
        {
          key: "greeting",
          sourceText: "Hello",
          targetText: "Bonjour",
          sourceLocale: "en",
          targetLocale: "fr",
          sourcePath: "locales/en.json",
        },
      ],
    });
    importCatBilingualRowsMock.mockResolvedValue({ matched: 0, imported: 0, skipped: 0, files: 0 });
    const adapter = getFileStorageAdapter();
    const stagedPathname = `staged-uploads/projects/${projectId}/${randomUUID()}/queue-fr.xliff`;
    await adapter.put({
      key: stagedPathname,
      body: Buffer.from("<xliff/>"),
      contentType: "application/xliff+xml",
    });

    const form = new FormData();
    form.set("sourcePath", "locales/en.json");
    form.set("locale", "fr");
    form.set("uploadPathname", stagedPathname);
    form.set("filename", "queue-fr.xliff");
    const response = await app.request(
      `/api/orgs/${encodeURIComponent(admin.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(projectId)}/files/bilingual/import`,
      { method: "POST", body: form, headers },
    );

    expect(response.status).toBe(200);
    expect(parseFilteredMock).toHaveBeenCalledWith(
      expect.objectContaining({
        format: "xliff",
        filename: "queue-fr.xliff",
        body: new Uint8Array(Buffer.from("<xliff/>")),
      }),
    );
    expect(await adapter.get({ keyOrUrl: stagedPathname })).toBeNull();
  });

  it("imports onto the named version branch instead of main", async () => {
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
    parseFilteredMock.mockResolvedValue({
      rows: [
        {
          key: "greeting",
          sourceText: "Hello",
          targetText: "Bonjour",
          sourceLocale: "en",
          targetLocale: "fr",
          sourcePath: "locales/en.json",
        },
      ],
    });
    importCatBilingualRowsMock.mockResolvedValue({
      matched: 1,
      imported: 1,
      skipped: 0,
      files: 1,
    });

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
      headers,
      branch: "feature-checkout",
    });

    expect(response.status).toBe(200);
    expect(importCatBilingualRowsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        sourcePath: "locales/en.json",
        targetLocale: "fr",
        branchName: "feature-checkout",
      }),
    );
  });

  it("does not import a version-branch file by looking up main", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
      headers,
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "source_file_not_found" });
    expect(importCatBilingualRowsMock).not.toHaveBeenCalled();
  });

  it("rejects an unsupported bilingual format", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["nope"], "notes.txt", { type: "text/plain" }),
      headers,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "unsupported_bilingual_format",
    });
    expect(parseFilteredMock).not.toHaveBeenCalled();
  });

  it("rejects an empty bilingual file", async () => {
    const { admin, headers, organizationId, projectId } = await createNativeProject(["fr"]);
    await db.insert(schema.repositorySourceFiles).values({
      organizationId,
      projectId,
      sourcePath: "locales/en.json",
    });
    parseFilteredMock.mockResolvedValue({ rows: [] });

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["key,source_locale\n"], "queue-fr.csv", { type: "text/csv" }),
      headers,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "empty_bilingual_file" });
    expect(importCatBilingualRowsMock).not.toHaveBeenCalled();
  });

  it("rejects a translator's import onto a protected branch", async () => {
    const { admin, organizationId, projectId, userId } = await createNativeProject(["fr"]);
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
    const translator = projectFixture.createWorkosIdentityForOrganization(
      admin.organization,
      "translator",
    );
    const headers = await projectFixture.authHeadersFor(translator);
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

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
      headers,
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "protected_branch" });
    expect(parseFilteredMock).not.toHaveBeenCalled();
    expect(importCatBilingualRowsMock).not.toHaveBeenCalled();
  });

  it("rejects a bilingual import onto a branch that is not there", async () => {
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

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
      headers,
      branch: "feature-checkout",
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "branch_not_found" });
    expect(parseFilteredMock).not.toHaveBeenCalled();
    expect(importCatBilingualRowsMock).not.toHaveBeenCalled();
  });

  it("rejects bilingual import without write-back permission", async () => {
    const { admin, projectId } = await createNativeProject(["fr"]);
    const member = projectFixture.createWorkosIdentityForOrganization(admin.organization, "member");
    const headers = await projectFixture.authHeadersFor(member);

    const response = await postBilingualImport({
      slug: admin.organization.slug ?? "missing-slug",
      projectId,
      sourcePath: "locales/en.json",
      locale: "fr",
      file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
      headers,
    });

    expect(response.status).toBe(403);
    expect(parseFilteredMock).not.toHaveBeenCalled();
  });
});
