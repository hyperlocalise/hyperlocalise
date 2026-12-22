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
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import * as XLSX from "xlsx";

import {
  createRepositorySourceFileVersion,
  createStoredFile,
  ensureRepositorySourceFile,
} from "@/lib/file-storage/records";
import { loadProjectOfficeSourceEntries } from "@/lib/projects/files/office-source-entries";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { HTML_CONTENT_TYPE } from "@/lib/projects/files/html-translation-download";
import { multilingualXlsxFixture } from "@/lib/translation/xlsx/xlsx-workbook.fixture";
import { XLSX_CONTENT_TYPE } from "@/lib/translation/xlsx/xlsx-workbook";
import { DOCX_CONTENT_TYPE, readDocxEntries } from "@/lib/translation/ooxml/docx-document";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";
import { PPTX_CONTENT_TYPE, readPptxEntries } from "@/lib/translation/ooxml/pptx-deck";
import { defaultApiKeyPermissions } from "@/api/routes/api-key/api-key.schema";

import {
  cleanupPublicApiFixture,
  createPublicApiFixture,
  hashApiKey,
} from "../public-jobs/public-jobs.fixture";

const { renderTranslationFileMock } = vi.hoisted(() => ({
  renderTranslationFileMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { render: renderTranslationFileMock } }),
}));

const client = testClient<AppType>(createApp());

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  renderTranslationFileMock.mockReset();
  await cleanupPublicApiFixture();
});

type Project = Awaited<ReturnType<typeof createPublicApiFixture>>["project"];

async function allowAllPermissions(apiKey: string) {
  await db
    .update(schema.organizationApiKeys)
    .set({ permissions: [...defaultApiKeyPermissions] })
    .where(eq(schema.organizationApiKeys.keyHash, hashApiKey(apiKey)));
}

async function seedOfficeSource(input: {
  project: Project;
  sourcePath: string;
  contentType: string;
  content: Uint8Array;
}) {
  const { project } = input;
  await db
    .update(schema.projects)
    .set({ sourceLocale: "en" })
    .where(eq(schema.projects.id, project.id));
  const storedFile = await createStoredFile({
    organizationId: project.organizationId,
    projectId: project.id,
    role: "source",
    sourceKind: "repository_file",
    filename: input.sourcePath.split("/").at(-1)!,
    contentType: input.contentType,
    content: Buffer.from(input.content),
    metadata: { sourcePath: input.sourcePath },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath: input.sourcePath,
  });
  const entries = await loadProjectOfficeSourceEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    storedFileId: storedFile.id,
    sourcePath: input.sourcePath,
  });
  if (!entries.ok) {
    throw new Error(`could not read fixture entries: ${entries.error.code}`);
  }
  await upsertProjectTranslationKeysFromEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    repositorySourceFileId: version.repositorySourceFileId,
    entries: entries.value,
  });
}

async function approveTranslation(project: Project, key: string, text: string) {
  const [translationKey] = await db
    .select({ id: schema.projectTranslationKeys.id })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, project.id),
        eq(schema.projectTranslationKeys.key, key),
      ),
    )
    .limit(1);
  await db.insert(schema.projectTranslations).values({
    organizationId: project.organizationId,
    projectId: project.id,
    translationKeyId: translationKey!.id,
    targetLocale: "fr",
    text,
    status: "approved",
    provenance: "import",
  });
}

/** Stores a source file as the file's version and registers its keys. */
async function seedStoredSource(
  project: Project,
  sourcePath: string,
  source: string,
  entries: { key: string; text: string; context: null }[],
  contentType = "application/json",
) {
  const storedFile = await createStoredFile({
    organizationId: project.organizationId,
    projectId: project.id,
    role: "source",
    sourceKind: "repository_file",
    filename: sourcePath.split("/").at(-1)!,
    contentType,
    content: Buffer.from(source),
    metadata: { sourcePath },
  });
  const version = await createRepositorySourceFileVersion({ storedFile, sourcePath });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    repositorySourceFileId: version.repositorySourceFileId,
    entries,
  });
}

/** A nested JSON source stored as the file's version, with one approved translation. */
async function seedNestedJsonSource(project: Project, sourcePath: string, source: string) {
  await seedStoredSource(project, sourcePath, source, [
    { key: "order.title", text: "Orders", context: null },
    { key: "advertise.about", text: "About", context: null },
  ]);
  await approveTranslation(project, "advertise.about", "À propos");
}

function renderedFile(content: string) {
  return {
    blob: new Blob([content]),
    contentType: "application/octet-stream",
    filename: null,
    extension: null,
    warningCount: 0,
  };
}

const NESTED_SOURCE =
  '{\n  "order": {\n    "title": "Orders"\n  },\n  "advertise": {\n    "about": "About"\n  }\n}\n';
const NESTED_RENDERED =
  '{\n  "order": {\n    "title": "Orders"\n  },\n  "advertise": {\n    "about": "À propos"\n  }\n}\n';

describe("publicTranslationRoutes", () => {
  // A download is the source file in its own format, as translation management tools return
  // it, never flat key/value JSON: same extension, same structure, the writer's bytes as-is.
  it.each([
    {
      sourcePath: "lang/en.yaml",
      contentType: "application/yaml",
      source: "home:\n  title: Hello\n",
      key: "home.title",
      rendered: "home:\n  title: Bonjour\n",
      filename: "en-fr.yaml",
    },
    {
      sourcePath: "lib/l10n/app_en.arb",
      contentType: "application/json",
      source: '{\n  "@@locale": "en",\n  "title": "Hello"\n}\n',
      key: "title",
      rendered: '{\n  "@@locale": "fr",\n  "title": "Bonjour"\n}\n',
      filename: "app_en-fr.arb",
    },
    {
      sourcePath: "locale/messages.po",
      contentType: "text/x-gettext-translation",
      source: 'msgid "Hello"\nmsgstr ""\n',
      key: "Hello",
      rendered: 'msgid "Hello"\nmsgstr "Bonjour"\n',
      filename: "messages-fr.po",
    },
    {
      sourcePath: "res/messages.properties",
      contentType: "text/plain",
      source: "greeting=Hello\n",
      key: "greeting",
      rendered: "greeting=Bonjour\n",
      filename: "messages-fr.properties",
    },
    {
      sourcePath: "i18n/messages.xlf",
      contentType: "application/xliff+xml",
      source:
        '<xliff version="1.2"><file source-language="en"><body><trans-unit id="greeting"><source>Hello</source></trans-unit></body></file></xliff>',
      key: "greeting",
      rendered:
        '<xliff version="1.2"><file source-language="en" target-language="fr"><body><trans-unit id="greeting"><source>Hello</source><target>Bonjour</target></trans-unit></body></file></xliff>',
      filename: "messages-fr.xlf",
    },
  ])(
    "downloads $sourcePath in its own format",
    async ({ sourcePath, contentType, source, key, rendered, filename }) => {
      const { apiKey, project } = await createPublicApiFixture();
      await allowAllPermissions(apiKey);
      await seedStoredSource(
        project,
        sourcePath,
        source,
        [{ key, text: "Hello", context: null }],
        contentType,
      );
      await approveTranslation(project, key, "Bonjour");
      renderTranslationFileMock.mockResolvedValue(renderedFile(rendered));

      const response = await client.api.v1.projects[":projectId"].translations.download.$get(
        { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
        { headers: { "x-api-key": apiKey } },
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("content-disposition")).toBe(
        `attachment; filename*=UTF-8''${filename}`,
      );
      expect(await response.text()).toBe(rendered);
      expect(renderTranslationFileMock).toHaveBeenCalledWith(
        expect.objectContaining({
          source: Buffer.from(source),
          request: expect.objectContaining({ values: { [key]: "Bonjour" } }),
        }),
        expect.anything(),
      );
    },
  );

  it("writes JSON into its source file, keeping nesting and key order", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "lang/nested.json";
    await seedNestedJsonSource(project, sourcePath, NESTED_SOURCE);
    renderTranslationFileMock.mockResolvedValue(renderedFile(NESTED_RENDERED));

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      {
        param: { projectId: project.id },
        query: { sourcePath, locale: "fr" },
      },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''nested-fr.json",
    );
    expect(await response.text()).toBe(NESTED_RENDERED);
    // Untranslated keys are left out so the writer keeps what the source has for them.
    expect(renderTranslationFileMock).toHaveBeenCalledWith(
      {
        source: Buffer.from(NESTED_SOURCE),
        request: expect.objectContaining({
          sourcePath: "nested.json",
          targetLocale: "fr",
          values: { "advertise.about": "À propos" },
        }),
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("downloads the file when a string was added that the file does not have", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "lang/nested.json";
    await seedNestedJsonSource(project, sourcePath, NESTED_SOURCE);
    // A string added through the API, after the upload, has no key in the stored file.
    const [sourceFile] = await db
      .select({ id: schema.repositorySourceFiles.id })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    await upsertProjectTranslationKeysFromEntries({
      organizationId: project.organizationId,
      projectId: project.id,
      repositorySourceFileId: sourceFile!.id,
      entries: [{ key: "added.later", text: "Added", context: null }],
    });
    await approveTranslation(project, "added.later", "Ajouté");
    // The writer leaves the extra translation out and reports it.
    renderTranslationFileMock.mockResolvedValue({
      ...renderedFile(NESTED_RENDERED),
      warningCount: 1,
    });

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(NESTED_RENDERED);
  });

  it("returns 422 when the source file was not stored", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "lang/unstored.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: project.organizationId,
      projectId: project.id,
      sourcePath,
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId: project.organizationId,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });
    await approveTranslation(project, "greeting", "Bonjour");

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      {
        param: { projectId: project.id },
        query: { sourcePath, locale: "fr" },
      },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: "translation_file_unavailable" });
    expect(renderTranslationFileMock).not.toHaveBeenCalled();
  });

  it("writes ready translations into the target column of an Excel source", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "copy/strings.xlsx";
    await seedOfficeSource({
      project,
      sourcePath,
      contentType: XLSX_CONTENT_TYPE,
      content: multilingualXlsxFixture(),
    });
    await approveTranslation(project, "home.cta", "Essai gratuit");

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(XLSX_CONTENT_TYPE);
    expect(response.headers.get("content-disposition")).toContain("strings-fr.xlsx");
    const sheet = XLSX.read(new Uint8Array(await response.arrayBuffer()), { type: "array" }).Sheets
      .Strings!;
    // The fixture's French "Accueil" has no ready translation, so it is cleared.
    expect(sheet.B2?.v).toBeUndefined();
    expect(sheet.B3?.v).toBe("Essai gratuit");
    expect(sheet.B4).toBeUndefined();
    expect(sheet.D3?.v).toBe("Start free trial");
  });

  it("generates legacy .xls sources as .xlsx workbooks", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "copy/legacy.xls";
    const workbook = XLSX.read(multilingualXlsxFixture(), { type: "array" });
    await seedOfficeSource({
      project,
      sourcePath,
      contentType: "application/vnd.ms-excel",
      content: Buffer.from(
        XLSX.write(workbook, { type: "array", bookType: "biff8" }) as ArrayBuffer,
      ),
    });
    await approveTranslation(project, "home.cta", "Essai gratuit");

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(XLSX_CONTENT_TYPE);
    expect(response.headers.get("content-disposition")).toContain("legacy-fr.xlsx");
    const sheet = XLSX.read(new Uint8Array(await response.arrayBuffer()), { type: "array" }).Sheets
      .Strings!;
    expect(sheet.B3?.v).toBe("Essai gratuit");
  });

  it("writes ready translations into the paragraphs of a Word source", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "docs/report.docx";
    await seedOfficeSource({
      project,
      sourcePath,
      contentType: DOCX_CONTENT_TYPE,
      content: Buffer.from(await ooxmlFixture("docx-basic")),
    });
    await approveTranslation(project, "word/document.xml#0", "Rapport trimestriel");

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(DOCX_CONTENT_TYPE);
    expect(response.headers.get("content-disposition")).toContain("report-fr.docx");
    const entries = await readDocxEntries(new Uint8Array(await response.arrayBuffer()));
    if (!entries.ok) throw new Error(entries.error.code);
    expect(entries.value.find((entry) => entry.key === "word/document.xml#0")?.text).toBe(
      "Rapport trimestriel",
    );
    expect(entries.value.find((entry) => entry.key === "word/document.xml#5")?.text).toBe(
      "Cell text",
    );
  });

  it("writes ready translations into the paragraphs of a PowerPoint source", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "slides/deck.pptx";
    await seedOfficeSource({
      project,
      sourcePath,
      contentType: PPTX_CONTENT_TYPE,
      content: Buffer.from(await ooxmlFixture("pptx-basic")),
    });
    await approveTranslation(project, "ppt/slides/slide2.xml#0", "Bienvenue");

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(PPTX_CONTENT_TYPE);
    expect(response.headers.get("content-disposition")).toContain("deck-fr.pptx");
    const entries = await readPptxEntries(new Uint8Array(await response.arrayBuffer()));
    if (!entries.ok) throw new Error(entries.error.code);
    expect(entries.value.find((entry) => entry.key === "ppt/slides/slide2.xml#0")?.text).toBe(
      "Bienvenue",
    );
    expect(entries.value.find((entry) => entry.key === "ppt/slides/slide1.xml#0")?.text).toBe(
      "Price & plan",
    );
  });

  it("writes ready translations into an HTML source", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "emails/welcome.html";
    await db
      .update(schema.projects)
      .set({ sourceLocale: "en" })
      .where(eq(schema.projects.id, project.id));
    const storedFile = await createStoredFile({
      organizationId: project.organizationId,
      projectId: project.id,
      role: "source",
      sourceKind: "repository_file",
      filename: "welcome.html",
      contentType: HTML_CONTENT_TYPE,
      content: Buffer.from("<td>&nbsp;</td><p>Welcome</p>", "utf-8"),
      metadata: { sourcePath },
    });
    const version = await createRepositorySourceFileVersion({
      storedFile,
      sourcePath,
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId: project.organizationId,
      projectId: project.id,
      repositorySourceFileId: version.repositorySourceFileId,
      entries: [{ key: "html.p", text: "Welcome", context: null }],
    });
    await approveTranslation(project, "html.p", "Bienvenue");

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "fr" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(HTML_CONTENT_TYPE);
    expect(response.headers.get("content-disposition")).toContain("welcome-fr.html");
    expect(await response.text()).toBe("<td>&nbsp;</td><p>Bienvenue</p>");
  });

  it("writes translations from every page of a large source file's keys", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "lang/en-large.json";
    const entries = Array.from({ length: 5_001 }, (_, index) => ({
      key: `entry_${index}`,
      text: `Hello ${index}`,
      context: null,
    }));
    const source = JSON.stringify(
      Object.fromEntries(entries.map((entry) => [entry.key, entry.text])),
      null,
      2,
    );
    await seedStoredSource(project, sourcePath, source, entries);
    // The last key sits on the second page of the key fetch.
    await approveTranslation(project, "entry_5000", "Bonjour 5000");
    renderTranslationFileMock.mockResolvedValue(renderedFile("{}"));

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      {
        param: { projectId: project.id },
        query: { sourcePath, locale: "fr" },
      },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(renderTranslationFileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({ values: { entry_5000: "Bonjour 5000" } }),
      }),
      expect.anything(),
    );
  });
  it("returns 404 when the source path is not registered in the project", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await db
      .update(schema.organizationApiKeys)
      .set({ permissions: [...defaultApiKeyPermissions] })
      .where(eq(schema.organizationApiKeys.keyHash, hashApiKey(apiKey)));

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      {
        param: { projectId: project.id },
        query: { sourcePath: "lang/missing.json", locale: "fr" },
      },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("source_file_not_found");
  });

  it("downloads the source text when no translations are ready", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    const sourcePath = "lang/en-pending.json";
    await seedStoredSource(project, sourcePath, NESTED_SOURCE, [
      { key: "order.title", text: "Orders", context: null },
      { key: "advertise.about", text: "About", context: null },
    ]);
    renderTranslationFileMock.mockResolvedValue(renderedFile(NESTED_SOURCE));

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      {
        param: { projectId: project.id },
        query: { sourcePath, locale: "fr" },
      },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(NESTED_SOURCE);
    // With no values the writer keeps every string as the source has it.
    expect(renderTranslationFileMock).toHaveBeenCalledWith(
      expect.objectContaining({ request: expect.objectContaining({ values: {} }) }),
      expect.anything(),
    );
  });
  it("refuses a locale that is not one of the project's targets", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr", "pt-BR"] })
      .where(eq(schema.projects.id, project.id));
    const sourcePath = "lang/en-locale.json";
    await seedStoredSource(project, sourcePath, NESTED_SOURCE, [
      { key: "order.title", text: "Orders", context: null },
    ]);

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "de" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("locale_not_in_project");
    expect(renderTranslationFileMock).not.toHaveBeenCalled();
  });

  it("matches the project's target locale case-insensitively", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr"] })
      .where(eq(schema.projects.id, project.id));
    const sourcePath = "lang/en-case.json";
    await seedStoredSource(project, sourcePath, NESTED_SOURCE, [
      { key: "order.title", text: "Orders", context: null },
    ]);
    await approveTranslation(project, "order.title", "Commandes");
    renderTranslationFileMock.mockResolvedValue(renderedFile(NESTED_SOURCE));

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      { param: { projectId: project.id }, query: { sourcePath, locale: "FR" } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''en-case-fr.json",
    );
    expect(renderTranslationFileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          targetLocale: "fr",
          values: { "order.title": "Commandes" },
        }),
      }),
      expect.anything(),
    );
  });

  it("rejects translation downloads without files:read", async () => {
    const { apiKey, project } = await createPublicApiFixture();
    await db
      .update(schema.organizationApiKeys)
      .set({ permissions: ["jobs:read", "jobs:write"] })
      .where(eq(schema.organizationApiKeys.keyHash, hashApiKey(apiKey)));

    const response = await client.api.v1.projects[":projectId"].translations.download.$get(
      {
        param: { projectId: project.id },
        query: { sourcePath: "lang/en.json", locale: "fr" },
      },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "forbidden" });
  });

  it.each([
    { role: "translator" as const, status: 403, error: "forbidden" },
    // Past the role check, the project is looked up: this developer is not on its team.
    { role: "developer" as const, status: 404, error: "project_not_found" },
  ])("answers a translation import by a $role with $status", async ({ role, status, error }) => {
    const { apiKey, project, user } = await createPublicApiFixture();
    await allowAllPermissions(apiKey);
    await db
      .update(schema.organizationMemberships)
      .set({ role })
      .where(eq(schema.organizationMemberships.userId, user.id));

    const response = await client.api.v1.projects[":projectId"].translations.imports.$post(
      { param: { projectId: project.id } },
      { headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ error });
  });
});
