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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { defaultApiKeyPermissions } from "@/api/routes/api-key/api-key.schema";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion, createStoredFile } from "@/lib/file-storage/records";
import { loadProjectOfficeSourceEntries } from "@/lib/projects/files/office-source-entries";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";
import { DOCX_CONTENT_TYPE, readDocxEntries } from "@/lib/translation/ooxml/docx-document";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import {
  cleanupPublicApiFixture,
  createPublicApiFixture,
  hashApiKey,
} from "../public-jobs/public-jobs.fixture";

const { renderTranslationFileMock, forwardMock } = vi.hoisted(() => ({
  renderTranslationFileMock: vi.fn(),
  forwardMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { render: renderTranslationFileMock } }),
}));

vi.mock("@/api/go-svc-public-forward", () => ({ forwardPublicRequestToGoSvc: forwardMock }));

const app = createApp();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  // go-svc has no file saved for the language.
  forwardMock.mockImplementation(async () =>
    Response.json({ error: "file_variant_not_found" }, { status: 404 }),
  );
  // The writer answers with the values it was given, so a test sees which ones were used.
  renderTranslationFileMock.mockImplementation(async (input) => ({
    blob: new Blob([JSON.stringify(input.request.values)]),
    contentType: "text/markdown",
    filename: null,
    extension: null,
    warningCount: 0,
  }));
});

afterEach(async () => {
  vi.resetAllMocks();
  await cleanupPublicApiFixture();
});

type Fixture = Awaited<ReturnType<typeof createPublicApiFixture>>;
type Project = Fixture["project"];

const GUIDE = "docs/guide.md";
const REPORT = "docs/report.docx";

async function setup(role?: "developer") {
  const fixture = await createPublicApiFixture(role ? { role } : undefined);
  await db
    .update(schema.organizationApiKeys)
    .set({ permissions: [...defaultApiKeyPermissions] })
    .where(eq(schema.organizationApiKeys.keyHash, hashApiKey(fixture.apiKey)));
  await db
    .update(schema.projects)
    .set({ sourceLocale: "en", targetLocales: ["fr", "de"] })
    .where(eq(schema.projects.id, fixture.project.id));
  return fixture;
}

async function storeSource(
  project: Project,
  sourcePath: string,
  contentType: string,
  content: Buffer,
) {
  const storedFile = await createStoredFile({
    organizationId: project.organizationId,
    projectId: project.id,
    role: "source",
    sourceKind: "repository_file",
    filename: sourcePath.split("/").at(-1)!,
    contentType,
    content,
    metadata: { sourcePath },
  });
  const version = await createRepositorySourceFileVersion({ storedFile, sourcePath });
  return { storedFile, repositorySourceFileId: version.repositorySourceFileId };
}

async function seedGuide(project: Project) {
  const { repositorySourceFileId } = await storeSource(
    project,
    GUIDE,
    "text/markdown",
    Buffer.from("# Hello\n"),
  );
  await upsertProjectTranslationKeysFromEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    repositorySourceFileId,
    entries: [{ key: "md.title", text: "Hello", context: null }],
  });
  return repositorySourceFileId;
}

async function seedReport(project: Project) {
  const { storedFile, repositorySourceFileId } = await storeSource(
    project,
    REPORT,
    DOCX_CONTENT_TYPE,
    Buffer.from(await ooxmlFixture("docx-basic")),
  );
  const entries = await loadProjectOfficeSourceEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    storedFileId: storedFile.id,
    sourcePath: REPORT,
  });
  if (!entries.ok) throw new Error(entries.error.code);
  await upsertProjectTranslationKeysFromEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    repositorySourceFileId,
    entries: entries.value,
  });
  return repositorySourceFileId;
}

/** The file a job, or an upload in the editor, saved as the French translation. */
async function saveFrenchFile(
  project: Project,
  repositorySourceFileId: string,
  sourcePath: string,
  content: string,
) {
  const stored = await createStoredFile({
    organizationId: project.organizationId,
    projectId: project.id,
    role: "output",
    sourceKind: "job_output",
    filename: sourcePath.split("/").at(-1)!,
    contentType: "text/markdown",
    content: Buffer.from(content),
  });
  await db
    .update(schema.storedFiles)
    .set({ createdAt: new Date(Date.now() - 60_000) })
    .where(eq(schema.storedFiles.id, stored.id));
  await db.insert(schema.projectImageVariants).values({
    organizationId: project.organizationId,
    projectId: project.id,
    repositorySourceFileId,
    sourcePath,
    targetLocale: "fr",
    storedFileId: stored.id,
    status: "needs_review",
  });
}

async function translate(
  project: Project,
  key: string,
  text: string,
  options: { status?: "approved" | "draft"; updatedAt?: Date } = {},
) {
  const [translationKey] = await db
    .select({ id: schema.projectTranslationKeys.id })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, project.id),
        eq(schema.projectTranslationKeys.key, key),
      ),
    );
  await db.insert(schema.projectTranslations).values({
    organizationId: project.organizationId,
    projectId: project.id,
    translationKeyId: translationKey!.id,
    targetLocale: "fr",
    text,
    status: options.status ?? "approved",
    provenance: "import",
    updatedAt: options.updatedAt,
  });
}

function download(
  { apiKey, project }: Fixture,
  query: Record<string, string>,
  kind: "files" | "images" = "files",
) {
  const search = new URLSearchParams({ locale: "fr", ...query });
  return app.request(
    `/api/v1/projects/${encodeURIComponent(project.id)}/${kind}/download?${search}`,
    { headers: { "x-api-key": apiKey } },
  );
}

describe("GET /projects/:projectId/files/download", () => {
  it("writes a correction made after the job's file into a Markdown download", async () => {
    const fixture = await setup();
    const fileId = await seedGuide(fixture.project);
    await saveFrenchFile(fixture.project, fileId, GUIDE, "# Salut\n");
    await translate(fixture.project, "md.title", "Bonjour");

    const response = await download(fixture, { sourcePath: GUIDE });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ "md.title": "Bonjour" });
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''guide-fr.md",
    );
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox;");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(forwardMock).not.toHaveBeenCalled();
  });

  it("returns the job's file while no string changed after it", async () => {
    const fixture = await setup();
    const fileId = await seedGuide(fixture.project);
    await saveFrenchFile(fixture.project, fileId, GUIDE, "# Salut\n");
    await translate(fixture.project, "md.title", "Salut", {
      updatedAt: new Date(Date.now() - 120_000),
    });

    const response = await download(fixture, { sourcePath: GUIDE });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("# Salut\n");
  });

  it("returns a Markdown file translated by hand, without a job", async () => {
    const fixture = await setup();
    await seedGuide(fixture.project);
    await translate(fixture.project, "md.title", "Bonjour");

    const response = await download(fixture, { sourcePath: GUIDE });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ "md.title": "Bonjour" });
  });

  it("returns a translated Word file", async () => {
    const fixture = await setup();
    await seedReport(fixture.project);
    await translate(fixture.project, "word/document.xml#0", "Rapport trimestriel");

    const response = await download(fixture, { sourcePath: REPORT });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(DOCX_CONTENT_TYPE);
    const entries = await readDocxEntries(new Uint8Array(await response.arrayBuffer()));
    if (!entries.ok) throw new Error(entries.error.code);
    expect(entries.value.find((entry) => entry.key === "word/document.xml#0")?.text).toBe(
      "Rapport trimestriel",
    );
  });

  it("returns the Word file saved for the language while no string is translated", async () => {
    const fixture = await setup();
    const fileId = await seedReport(fixture.project);
    await saveFrenchFile(fixture.project, fileId, REPORT, "uploaded French file");

    const response = await download(fixture, { sourcePath: REPORT });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("uploaded French file");
  });

  it("never answers with the source text for a document without translations", async () => {
    const fixture = await setup();
    await seedGuide(fixture.project);
    await seedReport(fixture.project);

    for (const sourcePath of [GUIDE, REPORT]) {
      const response = await download(fixture, { sourcePath });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "file_variant_not_found" });

      const skipped = await download(fixture, { sourcePath, skipUntranslatedFiles: "true" });
      expect(skipped.status).toBe(404);
      expect(await skipped.json()).toMatchObject({ error: "file_untranslated" });
    }
    expect(renderTranslationFileMock).not.toHaveBeenCalled();
  });

  it("leaves unapproved translations out with approvedOnly", async () => {
    const fixture = await setup();
    const fileId = await seedGuide(fixture.project);
    await saveFrenchFile(fixture.project, fileId, GUIDE, "# Salut\n");
    await translate(fixture.project, "md.title", "Bonjour", { status: "draft" });

    const response = await download(fixture, { sourcePath: GUIDE, approvedOnly: "true" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});

    const skipped = await download(fixture, {
      sourcePath: GUIDE,
      approvedOnly: "true",
      skipUntranslatedFiles: "true",
    });
    expect(skipped.status).toBe(404);
    expect(await skipped.json()).toMatchObject({ error: "file_untranslated" });
  });

  it("refuses an unknown branch", async () => {
    const fixture = await setup();
    await seedGuide(fixture.project);
    await translate(fixture.project, "md.title", "Bonjour");

    const response = await download(fixture, { sourcePath: GUIDE, branch: "nope" });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: "branch_not_found" });
    expect(forwardMock).not.toHaveBeenCalled();
  });

  it("refuses a language the project is not shared for", async () => {
    const fixture = await setup("developer");
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: fixture.project.organizationId,
      userId: fixture.user.id,
    });
    await seedGuide(fixture.project);
    await db
      .update(schema.projects)
      .set({ owningTeamLocales: ["de"] })
      .where(eq(schema.projects.id, fixture.project.id));

    const response = await download(fixture, { sourcePath: GUIDE });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "locale_forbidden" });
  });

  it.each([
    ["an image", { sourcePath: "docs/hero.png" }],
    ["a video", { sourcePath: "docs/intro.mp4" }],
    ["a document the project does not have", { sourcePath: "docs/other.md" }],
    ["a language the project does not have", { sourcePath: GUIDE, locale: "it" }],
    ["a request without a source path", {}],
  ])("leaves %s to go-svc", async (_name, query) => {
    const fixture = await setup();
    await seedGuide(fixture.project);

    const response = await download(fixture, query as Record<string, string>);

    expect(response.status).toBe(404);
    expect(forwardMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      `/v1/projects/${encodeURIComponent(fixture.project.id)}/files/download`,
    );
  });
});

describe("GET /projects/:projectId/images/download", () => {
  it("is served by go-svc", async () => {
    const fixture = await setup();

    await download(fixture, { sourcePath: "docs/hero.png" }, "images");

    expect(forwardMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      `/v1/projects/${encodeURIComponent(fixture.project.id)}/images/download`,
    );
  });
});
